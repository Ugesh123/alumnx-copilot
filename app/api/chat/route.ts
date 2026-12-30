import { GoogleGenAI } from "@google/genai";
import { admin, getUser } from "@/lib/server";

const MODEL = "gemini-3.1-flash-lite";
const EMBED_MODEL = "gemini-embedding-2";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_FDE_TALENT_HUNT_KEY,
  httpOptions: { baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com" },
});

const NOT_FOUND = "I don't have that in the Alumnx Knowledge Base.";

const SYSTEM = `You are Alumnx CoPilot, an assistant for Alumnx AI Labs. Keep replies short and clear.
- Answer questions about Alumnx only from the SOURCES below, and name the section like [Source: heading].
- If the answer is not in the SOURCES, reply exactly: "${NOT_FOUND} You can reach the team at support@alumnx.com."
- Never guess fees, dates or outcomes. If sources disagree, show both and say they differ.
- Do not start a reply with a greeting unless the user only greets you.`;

export async function POST(req: Request) {
  try {
    const user = await getUser(req);
    if (!user) return Response.json({ error: "Please sign in" }, { status: 401 });

    const body = (await req.json()) as { conversationId?: string; text?: string };
    const question = String(body.text ?? "").trim().slice(0, 2000);
    if (!question) return Response.json({ error: "No message" }, { status: 400 });

    const db = admin();
    let conversationId = body.conversationId;
    let history: { role: string; content: string }[] = [];

    if (conversationId) {
      const own = await db.from("conversations").select("id")
        .eq("id", conversationId).eq("user_id", user.id).maybeSingle();
      if (!own.data) return Response.json({ error: "Chat not found" }, { status: 404 });

      // only the recent chat goes to the model, to save tokens
      const recent = await db.from("messages").select("role, content")
        .eq("conversation_id", conversationId).order("id", { ascending: false }).limit(6);
      if (recent.error) throw new Error(recent.error.message);
      history = recent.data.reverse();
    }

    const contents = [...history, { role: "user", content: question }].map((m) => ({
      role: m.role,
      parts: [{ text: m.content.slice(0, 2000) }],
    }));

    // search with the last two questions, so follow-ups work
    const query = [...history.filter((m) => m.role === "user").slice(-1).map((m) => m.content), question]
      .join("\n").slice(0, 1000);
    const emb = await ai.models.embedContent({
      model: EMBED_MODEL,
      contents: query,
      config: { outputDimensionality: 768 },
    });
    const found = await db.rpc("hybrid_search", {
      query_text: question,
      query_embedding: JSON.stringify(emb.embeddings![0].values),
    });
    if (found.error) throw new Error(found.error.message);
    const sources = (found.data as { heading: string; content: string }[])
      .map((c) => `## ${c.heading}\n${c.content}`).join("\n\n");

    const res = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: { systemInstruction: `${SYSTEM}\n\nSOURCES:\n${sources}` },
    });
    const text = res.text || "Sorry, I couldn't write an answer. Please ask again.";

    // prices are USD per 1M tokens
    const usage = res.usageMetadata;
    const input = usage?.promptTokenCount ?? 0;
    const output = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
    const embTokens = Math.ceil(query.length / 4); // estimate: the embedding reply has no token count
    const stages = [
      { stage: "search", model: EMBED_MODEL, input_tokens: embTokens, output_tokens: 0,
        cost_usd: (embTokens * 0.2) / 1_000_000 },
      { stage: "answer", model: MODEL, input_tokens: input, output_tokens: output,
        cost_usd: (input * 0.25 + output * 1.5) / 1_000_000 },
    ];

    // save only after the answer worked
    if (!conversationId) {
      const created = await db.from("conversations")
        .insert({ user_id: user.id, title: question.slice(0, 60) }).select("id").single();
      if (created.error) throw new Error(created.error.message);
      conversationId = created.data.id as string;
    }
    const asked = await db.from("messages")
      .insert({ conversation_id: conversationId, role: "user", content: question });
    if (asked.error) throw new Error(asked.error.message);
    const answered = await db.from("messages")
      .insert({ conversation_id: conversationId, role: "model", content: text }).select("id").single();
    if (answered.error) throw new Error(answered.error.message);
    const logged = await db.from("usage_logs")
      .insert(stages.map((s) => ({ ...s, message_id: answered.data.id })));
    if (logged.error) console.error(logged.error.message);

    if (text.includes(NOT_FOUND)) {
      await db.from("kb_gaps").insert({ question: question.slice(0, 500) });
    }

    return Response.json({
      conversationId,
      text,
      input: embTokens + input,
      output,
      cost: stages[0].cost_usd + stages[1].cost_usd,
    });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

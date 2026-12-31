import { ai, answerStage, totals, EMBED_MODEL, MODEL, type Stage } from "@/lib/ai";
import { admin, getUser, overDailyLimit, ownsChat, saveTurn } from "@/lib/server";

const NOT_FOUND = "I don't have that in the Alumnx Knowledge Base.";

const SYSTEM = `You are Alumnx CoPilot, an assistant for Alumnx AI Labs. Keep replies short and clear.
- Answer questions about Alumnx only from the SOURCES below, and name the section like [Source: heading].
- If the answer is not in the SOURCES, reply exactly: "${NOT_FOUND} You can reach the team at support@alumnx.com."
- Never guess fees, dates or outcomes. If sources disagree, show both and say they differ.
- You may also answer follow-up questions about the resume results and jobs already shown in this chat. Never invent a job or a link. To match a resume, ask the user to attach it with the paperclip button.
- Do not start a reply with a greeting unless the user only greets you.`;

export async function POST(req: Request) {
  try {
    const user = await getUser(req);
    if (!user) return Response.json({ error: "Please sign in" }, { status: 401 });

    if (await overDailyLimit(user.id)) {
      return Response.json({ error: "Daily limit reached. Please try again tomorrow." }, { status: 429 });
    }

    const body = (await req.json()) as { conversationId?: string; text?: string };
    const question = String(body.text ?? "").trim().slice(0, 2000);
    if (!question) return Response.json({ error: "No message" }, { status: 400 });

    const db = admin();
    const conversationId = body.conversationId;
    let history: { role: string; content: string }[] = [];

    if (conversationId) {
      if (!(await ownsChat(user.id, conversationId))) {
        return Response.json({ error: "Chat not found" }, { status: 404 });
      }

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

    const embTokens = Math.ceil(query.length / 4); // estimate: the embedding reply has no token count
    const stages: Stage[] = [
      { stage: "search", model: EMBED_MODEL, input_tokens: embTokens, output_tokens: 0,
        cost_usd: (embTokens * 0.2) / 1_000_000 },
      answerStage("answer", res.usageMetadata),
    ];

    // save only after the answer worked
    const saved = await saveTurn({ userId: user.id, conversationId, question, answer: text, stages });

    if (text.includes(NOT_FOUND)) {
      await db.from("kb_gaps").insert({ question: question.slice(0, 500) });
    }

    return Response.json({ ...saved, text, ...totals(stages) });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

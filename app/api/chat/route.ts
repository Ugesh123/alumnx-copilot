import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";

const MODEL = "gemini-3.1-flash-lite";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_FDE_TALENT_HUNT_KEY,
  httpOptions: { baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com" },
});

const NOT_FOUND = "I don't have that in the Alumnx Knowledge Base.";

const SYSTEM = `You are Alumnx CoPilot, an assistant for Alumnx AI Labs. Keep replies short and clear.
- Answer questions about Alumnx only from the SOURCES below, and name the section like [Source: heading].
- If the answer is not in the SOURCES, reply exactly: "${NOT_FOUND} You can reach the team at support@alumnx.com."
- Never guess fees, dates or outcomes. If sources disagree, show both and say they differ.
- Greet normally without citing a source.`;

type Message = { role: "user" | "model"; text: string };

export async function POST(req: Request) {
  try {
    const { messages } = (await req.json()) as { messages: Message[] };
    if (!Array.isArray(messages) || messages.length === 0) {
      return Response.json({ error: "No message" }, { status: 400 });
    }

    // send only the recent chat, to save tokens
    const contents = messages.slice(-8).map((m) => ({
      role: m.role === "model" ? "model" : "user",
      parts: [{ text: String(m.text).slice(0, 2000) }],
    }));

    // search the Knowledge Base with the last two user messages, so follow-ups work
    const query = messages.filter((m) => m.role === "user").slice(-2)
      .map((m) => String(m.text)).join("\n").slice(0, 1000);
    const emb = await ai.models.embedContent({
      model: "gemini-embedding-2",
      contents: query,
      config: { outputDimensionality: 768 },
    });
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const found = await db.rpc("hybrid_search", {
      query_text: String(messages.at(-1)!.text),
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

    const usage = res.usageMetadata;
    const input = usage?.promptTokenCount ?? 0;
    const output = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
    const cost = (input * 0.25 + output * 1.5) / 1_000_000; // USD

    const text = res.text ?? "";
    if (text.includes(NOT_FOUND)) {
      await db.from("kb_gaps").insert({ question: String(messages.at(-1)!.text).slice(0, 500) });
    }

    return Response.json({ text, input, output, cost });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

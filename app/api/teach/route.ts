import { ai, EMBED_MODEL } from "@/lib/ai";
import { admin, getUser, isAdmin } from "@/lib/server";

export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return Response.json({ error: "Please sign in" }, { status: 401 });
  // only admins can change what the bot knows
  if (!isAdmin(user.email)) return Response.json({ error: "Admins only" }, { status: 403 });

  try {
    const body = (await req.json()) as { question?: string; answer?: string; action?: string };
    const question = String(body.question ?? "");
    const answer = String(body.answer ?? "").trim().slice(0, 1000);
    if (!question) return Response.json({ error: "No question" }, { status: 400 });

    const db = admin();
    if (body.action === "teach") {
      if (!answer) return Response.json({ error: "Type an answer first" }, { status: 400 });
      const heading = `Team answers > ${question.slice(0, 120)}`;
      const content = `Question: ${question}\nAnswer: ${answer}`;
      const emb = await ai.models.embedContent({
        model: EMBED_MODEL,
        contents: `${heading}\n${content}`,
        config: { outputDimensionality: 768 },
      });
      const added = await db.from("kb_chunks")
        .insert({ heading, content, embedding: JSON.stringify(emb.embeddings![0].values) });
      if (added.error) throw new Error(added.error.message);
    }

    const removed = await db.from("kb_gaps").delete().eq("question", question);
    if (removed.error) throw new Error(removed.error.message);
    return Response.json({ ok: true });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Could not save. Try again." }, { status: 500 });
  }
}

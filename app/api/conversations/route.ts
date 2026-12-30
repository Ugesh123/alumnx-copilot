import { admin, getUser } from "@/lib/server";

export async function GET(req: Request) {
  const user = await getUser(req);
  if (!user) return Response.json({ error: "Please sign in" }, { status: 401 });

  const db = admin();
  const id = new URL(req.url).searchParams.get("id");

  if (!id) {
    const { data, error } = await db.from("conversations").select("id, title")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(50);
    if (error) return Response.json({ error: "Could not load chats" }, { status: 500 });
    return Response.json({ conversations: data });
  }

  // users can only open their own chats
  const own = await db.from("conversations").select("id").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!own.data) return Response.json({ error: "Chat not found" }, { status: 404 });

  const { data, error } = await db.from("messages")
    .select("id, role, content, usage_logs(input_tokens, output_tokens, cost_usd), feedback(rating, source)")
    .eq("conversation_id", id).order("id");
  if (error) return Response.json({ error: "Could not load messages" }, { status: 500 });

  const messages = data.map((m) => {
    const logs = m.usage_logs ?? [];
    const feedback = [m.feedback].flat()[0];
    return {
      messageId: m.id,
      rating: feedback?.source === "human" ? feedback.rating : undefined,
      role: m.role,
      text: m.content,
      input: logs.reduce((n, l) => n + l.input_tokens, 0),
      output: logs.reduce((n, l) => n + l.output_tokens, 0),
      cost: logs.reduce((n, l) => n + Number(l.cost_usd), 0),
    };
  });
  return Response.json({ messages });
}

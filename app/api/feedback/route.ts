import { admin, getUser, ownsChat } from "@/lib/server";

export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return Response.json({ error: "Please sign in" }, { status: 401 });

  const { messageId, rating } = (await req.json()) as { messageId?: number; rating?: string };
  if (!messageId || !["happy", "neutral", "not_happy"].includes(rating ?? "")) {
    return Response.json({ error: "Bad feedback" }, { status: 400 });
  }

  // users can only rate answers in their own chats
  const db = admin();
  const message = await db.from("messages").select("conversation_id").eq("id", messageId).eq("role", "model").maybeSingle();
  if (!message.data || !(await ownsChat(user.id, message.data.conversation_id))) {
    return Response.json({ error: "Message not found" }, { status: 404 });
  }

  // a human rating replaces any AI rating
  const { error } = await db.from("feedback").upsert({ message_id: messageId, rating, source: "human" });
  if (error) return Response.json({ error: "Could not save" }, { status: 500 });
  return Response.json({ ok: true });
}

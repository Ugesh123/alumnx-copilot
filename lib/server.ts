import { createClient } from "@supabase/supabase-js";
import type { Stage } from "@/lib/ai";

// server only: the secret key must never reach the browser
export function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

// who is calling? checks the login token sent by the browser
export async function getUser(req: Request) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) return null;
  const { data } = await admin().auth.getUser(token);
  return data.user;
}

export async function ownsChat(userId: string, chatId: string) {
  const { data } = await admin().from("conversations").select("id")
    .eq("id", chatId).eq("user_id", userId).maybeSingle();
  return !!data;
}

// save one question, its answer and the cost of each stage
export async function saveTurn(turn: {
  userId: string;
  conversationId?: string;
  question: string;
  answer: string;
  stages: Stage[];
  category?: string;
}) {
  const db = admin();
  let id = turn.conversationId;
  if (!id) {
    const created = await db.from("conversations")
      .insert({ user_id: turn.userId, title: turn.question.slice(0, 60) }).select("id").single();
    if (created.error) throw new Error(created.error.message);
    id = created.data.id as string;
  }
  const asked = await db.from("messages")
    .insert({ conversation_id: id, role: "user", content: turn.question, category: turn.category });
  if (asked.error) throw new Error(asked.error.message);
  const answered = await db.from("messages")
    .insert({ conversation_id: id, role: "model", content: turn.answer, category: turn.category })
    .select("id").single();
  if (answered.error) throw new Error(answered.error.message);
  const logged = await db.from("usage_logs")
    .insert(turn.stages.map((s) => ({ ...s, message_id: answered.data.id })));
  if (logged.error) console.error(logged.error.message);
  return { conversationId: id, messageId: answered.data.id as number };
}

// protects the monthly model budget on a public link
const PER_USER = 30;
const EVERYONE = 150;

export async function overDailyLimit(userId: string) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const count = () => admin().from("messages")
    .select("id, conversations!inner(user_id)", { count: "exact", head: true })
    .eq("role", "user").gte("created_at", since);
  const [mine, all] = await Promise.all([count().eq("conversations.user_id", userId), count()]);
  if (mine.error || all.error) throw new Error("Could not check the daily limit");
  return (mine.count ?? 0) >= PER_USER || (all.count ?? 0) >= EVERYONE;
}

export function isAdmin(email?: string) {
  const admins = (process.env.ADMIN_EMAILS ?? "").toLowerCase().split(",").map((e) => e.trim()).filter(Boolean);
  return admins.includes((email ?? "").toLowerCase());
}

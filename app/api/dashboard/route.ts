import { evaluate } from "@/lib/evaluate";
import { admin, getUser } from "@/lib/server";
import { summarise, type Chat } from "@/lib/stats";

export const maxDuration = 60;

export async function GET(req: Request) {
  // outside try, so Next.js can see that this route needs the request
  const user = await getUser(req);
  if (!user) return Response.json({ error: "Please sign in" }, { status: 401 });

  try {
    // admins see everyone; other users see only their own chats
    const admins = (process.env.ADMIN_EMAILS ?? "").toLowerCase().split(",").map((e) => e.trim()).filter(Boolean);
    const isAdmin = admins.includes((user.email ?? "").toLowerCase());

    const db = admin();
    const load = async () => {
      let query = db.from("conversations")
        .select("id, title, messages(id, role, content, category, usage_logs(stage, input_tokens, output_tokens, cost_usd), feedback(rating, source))")
        .order("created_at", { ascending: false }).limit(100);
      if (!isAdmin) query = query.eq("user_id", user.id);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data as unknown as Chat[];
    };

    let chats = await load();
    // the dashboard still opens if the AI check fails
    const changed = await evaluate(chats).catch((e) => (console.error(e), false));
    if (changed) chats = await load();

    let gaps: string[] = [];
    if (isAdmin) {
      const found = await db.from("kb_gaps").select("question").order("id", { ascending: false }).limit(10);
      gaps = [...new Set((found.data ?? []).map((g) => g.question as string))];
    }

    return Response.json({ isAdmin, gaps, ...summarise(chats) });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Could not load the dashboard." }, { status: 500 });
  }
}

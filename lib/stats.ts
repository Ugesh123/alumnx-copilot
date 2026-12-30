type Log = { stage: string; input_tokens: number; output_tokens: number; cost_usd: number | string };
type Rating = { rating: string; source: string };

export type Chat = {
  id: string;
  title: string | null;
  messages: {
    id: number;
    role: string;
    content: string;
    category: string | null;
    usage_logs: Log[];
    feedback: Rating | Rating[] | null;
  }[];
};

export type Spend = { input: number; output: number; cost: number };
export type Mood = Record<"happy" | "neutral" | "not_happy", number>;

const spend = (): Spend => ({ input: 0, output: 0, cost: 0 });
const mood = (): Mood => ({ happy: 0, neutral: 0, not_happy: 0 });

function add(to: Spend, log: Log) {
  to.input += log.input_tokens;
  to.output += log.output_tokens;
  to.cost += Number(log.cost_usd);
}

export function summarise(chats: Chat[]) {
  const total = spend();
  const stages: Record<string, Spend> = {};
  const categories: Record<string, number> = {};
  const human = mood();
  const aiRated = mood();
  let questions = 0;

  const conversations = chats.map((c) => {
    const row = { id: c.id, title: c.title ?? "Chat", questions: 0, ...spend(), human: mood(), ai: mood() };
    for (const m of c.messages) {
      if (m.role === "user") {
        questions++;
        row.questions++;
        continue;
      }
      const category = m.category ?? "not checked";
      categories[category] = (categories[category] ?? 0) + 1;
      for (const log of m.usage_logs ?? []) {
        add(total, log);
        add(row, log);
        add((stages[log.stage] ??= spend()), log);
      }
      const f = [m.feedback].flat()[0];
      if (f) {
        const key = f.rating as keyof Mood;
        (f.source === "human" ? human : aiRated)[key]++;
        (f.source === "human" ? row.human : row.ai)[key]++;
      }
    }
    return row;
  });

  return { questions, total, stages, categories, human, ai: aiRated, conversations };
}

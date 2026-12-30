import { GoogleGenAI } from "@google/genai";

export const MODEL = "gemini-3.1-flash-lite";
export const EMBED_MODEL = "gemini-embedding-2";

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_FDE_TALENT_HUNT_KEY,
  httpOptions: { baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com" },
});

export type Stage = { stage: string; model: string; input_tokens: number; output_tokens: number; cost_usd: number };

// prices are USD per 1M tokens
export function answerStage(
  stage: string,
  usage?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number },
): Stage {
  const input = usage?.promptTokenCount ?? 0;
  const output = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
  return { stage, model: MODEL, input_tokens: input, output_tokens: output,
    cost_usd: (input * 0.25 + output * 1.5) / 1_000_000 };
}

export function totals(stages: Stage[]) {
  return {
    input: stages.reduce((n, s) => n + s.input_tokens, 0),
    output: stages.reduce((n, s) => n + s.output_tokens, 0),
    cost: stages.reduce((n, s) => n + s.cost_usd, 0),
  };
}

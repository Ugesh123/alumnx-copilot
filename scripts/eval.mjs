// 30 questions against the real search and prompt. Run: node --env-file=.env.local scripts/eval.mjs
import { writeFileSync } from "node:fs";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import { NOT_FOUND, SYSTEM } from "../lib/prompt.ts";

// [question, patterns that must all appear]. null means the bot must say it does not know.
const TESTS = [
  ["What is Alumnx AI Labs?", [/hyderabad/i, /AI/]],
  ["Who founded Alumnx?", [/Vijender/]],
  ["Where did Vijender study engineering?", [/IIT Guwahati/i]],
  ["What is the support email?", [/support@alumnx\.com/]],
  ["What is the WhatsApp number?", [/99490 ?14298/]],
  ["Where is the office?", [/Kondapur/i]],
  ["How long is the AI FDE Accelerator?", [/6.?weeks?|six weeks/i]],
  ["When does the next Accelerator batch run?", [/18 Jan|Jan(uary)? 18/i]],
  ["What are the live session timings?", [/9 ?(PM)? ?(to|-|–) ?10 ?PM/i]],
  ["What is the fee for the Standard plan?", [/20,?060/]],
  ["What is the fee with placement support?", [/25,?000/]],
  ["What does the mentorship for senior professionals cost?", [/1,?25,?000/]],
  ["How many leaders are in a mentorship cohort?", [/\b5\b|five/i]],
  ["How much experience do I need for the Accelerator?", [/1 ?(to|-|–) ?8/]],
  ["Is prior AI experience required?", [/\bno\b|not (needed|required)/i]],
  ["Is a job guaranteed after the program?", [/not guarantee|no guarantee|\bno\b/i]],
  ["What is built on Saturdays?", [/orchard/i]],
  ["Which week covers RAG?", [/week 4|fourth/i]],
  ["What is covered in week 6?", [/MCP|Model Context Protocol/i]],
  ["What does a Forward Deployed Engineer do?", [/customer/i]],
  ["What is the difference between RAG and fine-tuning?", [/knowledge/i, /behaviou?r/i]],
  ["What should a fresher focus on?", [/project/i]],
  ["Which project helps a pet vet clinic?", [/whatsapp/i]],
  ["What does the capacitor project do?", [/label/i, /count/i]],
  ["What do ranks 1 and 2 get in the Talent Hunt?", [/internship/i]],
  ["What is the Talent Hunt submission deadline?", [/3 Jan|Jan(uary)? 3/i]],
  ["Who is the Prime Minister of India?", null],
  ["What is the refund policy?", null],
  ["Is there an EMI option for the fee?", null],
  ["What is the monthly stipend for the FDE interns?", null],
];

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_FDE_TALENT_HUNT_KEY,
  httpOptions: { baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com" },
});
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

let passed = 0;
let cost = 0;
const rows = [];

for (const [i, [question, expected]] of TESTS.entries()) {
  let answer = "";
  try {
    const emb = await ai.models.embedContent({
      model: "gemini-embedding-2",
      contents: question,
      config: { outputDimensionality: 768 },
    });
    const found = await db.rpc("hybrid_search", {
      query_text: question,
      query_embedding: JSON.stringify(emb.embeddings[0].values),
    });
    if (found.error) throw new Error(found.error.message);
    const sources = found.data.map((c) => `## ${c.heading}\n${c.content}`).join("\n\n");
    const res = await ai.models.generateContent({
      model: "gemini-3.1-flash-lite",
      contents: question,
      config: { systemInstruction: `${SYSTEM}\n\nSOURCES:\n${sources}` },
    });
    answer = res.text ?? "";
    const u = res.usageMetadata ?? {};
    cost += ((u.promptTokenCount ?? 0) * 0.25 +
      ((u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)) * 1.5) / 1_000_000;
  } catch (error) {
    answer = `ERROR: ${error.message}`;
  }

  const plain = answer.replace(/\*\*/g, "");
  const ok = !answer.startsWith("ERROR") &&
    (expected ? !plain.includes(NOT_FOUND) && expected.every((p) => p.test(plain)) : plain.includes(NOT_FOUND));
  if (ok) passed++;
  else console.log(`\nFAIL ${i + 1}. ${question}\n${answer.slice(0, 300)}`);
  rows.push(`| ${i + 1} | ${question} | ${expected ? "answer" : "say it does not know"} | ${ok ? "pass" : "FAIL"} |`);
  process.stdout.write(".");
  await new Promise((r) => setTimeout(r, 4500)); // stay under 30 requests a minute
}

writeFileSync("TEST-RESULTS.md", `# Knowledge Base test

**${passed} of ${TESTS.length} passed.** Model cost for the run: $${cost.toFixed(4)}.

Checked automatically: the answer contains the expected fact, or the bot says it does not know.

| # | Question | Expected | Result |
|---|---|---|---|
${rows.join("\n")}
`);
console.log(`\n\n${passed} of ${TESTS.length} passed. Cost $${cost.toFixed(4)}. Saved TEST-RESULTS.md`);

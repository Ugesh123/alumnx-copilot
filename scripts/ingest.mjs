import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import { chunk } from "./chunk.mjs";

const DOC = "https://docs.google.com/document/d/12lz4L7rbOod86ouZ_ir5pd_uwySbnuw6uUKwNaZcd84/export?format=md";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_FDE_TALENT_HUNT_KEY,
  httpOptions: { baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com" },
});
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const res = await fetch(DOC);
if (!res.ok) throw new Error(`Could not download the document (${res.status})`);
const chunks = chunk(await res.text());
console.log(`${chunks.length} chunks:`);
chunks.forEach((c) => console.log(` - ${c.heading} (${c.content.length})`));

const rows = [];
for (const c of chunks) {
  const out = await ai.models.embedContent({
    model: "gemini-embedding-2",
    contents: `${c.heading}\n${c.content}`,
    config: { outputDimensionality: 768 },
  });
  const v = out.embeddings[0].values;
  if (v.length !== 768) throw new Error(`Expected 768 numbers, got ${v.length}`);
  rows.push({ heading: c.heading, content: c.content, embedding: JSON.stringify(v) });
  process.stdout.write(".");
  await new Promise((r) => setTimeout(r, 2100)); // stay under 30 requests a minute
}

// replace the old chunks only after every embedding worked
// answers taught from the dashboard are kept
const del = await db.from("kb_chunks").delete().not("heading", "like", "Team answers%");
if (del.error) throw new Error(del.error.message);
const ins = await db.from("kb_chunks").insert(rows);
if (ins.error) throw new Error(ins.error.message);
console.log(`\nSaved ${rows.length} chunks.`);

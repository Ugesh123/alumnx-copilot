"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/supabase";
import type { Mood, summarise } from "@/lib/stats";

type Data = ReturnType<typeof summarise> & { isAdmin: boolean; gaps: string[] };

const money = (n: number) => `$${n.toFixed(5)}`;
const moods = (m: Mood) => `😊 ${m.happy}  😐 ${m.neutral}  🙁 ${m.not_happy}`;

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg bg-white p-4 shadow">
      <h2 className="mb-2 text-sm font-semibold text-[#075e54]">{title}</h2>
      {children}
    </section>
  );
}

function Bars({ items }: { items: [string, number][] }) {
  const max = Math.max(1, ...items.map(([, n]) => n));
  return items.map(([name, n]) => (
    <div key={name} className="mb-1 flex items-center gap-2 text-sm">
      <span className="w-28 shrink-0">{name.replace("_", " ")}</span>
      <div className="flex-1">
        <div className="h-3 rounded bg-[#008069]" style={{ width: `${(n / max) * 100}%` }} />
      </div>
      <span className="w-8 text-right">{n}</span>
    </div>
  ));
}

export default function Dashboard() {
  const [data, setData] = useState<Data>();
  const [note, setNote] = useState("Loading...");

  useEffect(() => {
    api("/api/dashboard").then(setData).catch((e) => setNote(e.message));
  }, []);

  return (
    <main className="min-h-dvh bg-[#efeae2] p-4 text-gray-900">
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">Dashboard {data && (data.isAdmin ? "· all users" : "· your chats")}</h1>
          <Link href="/" className="underline">Back to chat</Link>
        </header>

        {!data ? <p>{note}</p> : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Card title="Conversations"><p className="text-2xl">{data.conversations.length}</p></Card>
              <Card title="Questions"><p className="text-2xl">{data.questions}</p></Card>
              <Card title="Tokens in / out"><p className="text-lg">{data.total.input} / {data.total.output}</p></Card>
              <Card title="Total cost"><p className="text-lg">{money(data.total.cost)}</p></Card>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Card title="Question types">
                <Bars items={Object.entries(data.categories).sort((a, b) => b[1] - a[1])} />
              </Card>
              <Card title="Satisfaction">
                <p className="text-xs font-semibold">👤 Human Provided</p>
                <Bars items={Object.entries(data.human)} />
                <p className="mt-2 text-xs font-semibold">🤖 AI Evaluated</p>
                <Bars items={Object.entries(data.ai)} />
              </Card>
            </div>

            <Card title="Tokens and cost by stage">
              <table className="w-full text-sm">
                <thead><tr className="text-left"><th>Stage</th><th>In</th><th>Out</th><th>Cost</th></tr></thead>
                <tbody>
                  {Object.entries(data.stages).map(([name, s]) => (
                    <tr key={name} className="border-t">
                      <td>{name.replace("_", " ")}</td><td>{s.input}</td><td>{s.output}</td><td>{money(s.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            <Card title="Conversations">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left">
                      <th>Chat</th><th>Questions</th><th>Tokens</th><th>Cost</th><th>👤 Human</th><th>🤖 AI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.conversations.map((c) => (
                      <tr key={c.id} className="border-t">
                        <td className="max-w-48 truncate pr-2">{c.title}</td>
                        <td>{c.questions}</td>
                        <td>{c.input + c.output}</td>
                        <td>{money(c.cost)}</td>
                        <td className="whitespace-pre">{moods(c.human)}</td>
                        <td className="whitespace-pre">{moods(c.ai)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {data.isAdmin && (
              <Card title="Questions the Knowledge Base could not answer">
                <ul className="list-disc pl-5 text-sm">
                  {data.gaps.map((g) => <li key={g}>{g}</li>)}
                </ul>
              </Card>
            )}
          </>
        )}
      </div>
    </main>
  );
}

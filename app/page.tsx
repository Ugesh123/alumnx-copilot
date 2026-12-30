"use client";

import { useEffect, useRef, useState } from "react";

type Message = { role: "user" | "model"; text: string; info?: string };

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;

    const next: Message[] = [...messages, { role: "user", text: text.trim() }];
    setMessages(next);
    setText("");
    setBusy(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const info = `${data.input} in · ${data.output} out · $${data.cost.toFixed(5)}`;
      setMessages([...next, { role: "model", text: data.text, info }]);
    } catch {
      setMessages([...next, { role: "model", text: "Sorry, that didn't work. Try again." }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex h-dvh max-w-2xl flex-col bg-[#efeae2] text-gray-900">
      <header className="bg-[#075e54] px-4 py-3 text-white">
        <h1 className="font-semibold">Alumnx CoPilot</h1>
        <p className="text-xs opacity-80">{busy ? "typing..." : "online"}</p>
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className={`max-w-[80%] rounded-lg px-3 py-2 shadow ${m.role === "user" ? "bg-[#d9fdd3]" : "bg-white"}`}>
              <p className="whitespace-pre-wrap">{m.text}</p>
              {m.info && <p className="mt-1 text-[10px] text-gray-500">{m.info}</p>}
            </div>
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <form onSubmit={send} className="flex gap-2 bg-[#f0f2f5] p-3">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message"
          maxLength={2000}
          className="flex-1 rounded-full bg-white px-4 py-2 outline-none"
        />
        <button disabled={busy} className="rounded-full bg-[#008069] px-5 text-white disabled:opacity-50">
          Send
        </button>
      </form>
    </main>
  );
}

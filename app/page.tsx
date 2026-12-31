"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { api, supabase } from "@/lib/supabase";

type Message = { role: "user" | "model"; text: string; input?: number; output?: number; cost?: number; messageId?: number; rating?: string };
type Chat = { id: string; title: string | null };

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!ready) return null;
  return session ? <ChatScreen key={session.user.id} /> : <Login />;
}

function Login() {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote("");
    const { data, error } = creating
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });
    if (error) setNote(error.message);
    else if (!data.session) setNote("Check your email to confirm, then sign in.");
    setBusy(false);
  }

  return (
    <main className="flex h-dvh items-center justify-center bg-[#efeae2] p-4 text-gray-900">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-lg bg-white p-6 shadow">
        <h1 className="text-lg font-semibold text-[#075e54]">Alumnx CoPilot</h1>
        <p className="text-sm text-gray-600">{creating ? "Create a new account" : "Sign in to your account"}</p>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="Email" aria-label="Email" className="w-full rounded border px-3 py-2" />
        <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)}
          placeholder={creating ? "New password (6+ characters)" : "Password"} aria-label="Password"
          className="w-full rounded border px-3 py-2" />
        {note && <p role="alert" className="text-sm text-red-600">{note}</p>}
        <button disabled={busy} className="w-full rounded bg-[#008069] py-2 text-white disabled:opacity-50">
          {creating ? "Create account" : "Sign in"}
        </button>
        <p className="text-center text-sm">
          {creating ? "Already have an account? " : "New here? "}
          <button type="button" onClick={() => { setCreating(!creating); setNote(""); }}
            className="font-semibold text-[#008069] underline">
            {creating ? "Sign in" : "Create account"}
          </button>
        </p>
      </form>
    </main>
  );
}

const RATINGS = [
  ["happy", "😊", "Happy"],
  ["neutral", "😐", "Neutral"],
  ["not_happy", "🙁", "Not happy"],
];

// show **bold**, bullet points and clickable links
function format(text: string) {
  return text.replace(/^\s*\*\s+/gm, "• ").split(/(\*\*[^*\n]+\*\*|https?:\/\/[^\s)]+)/g).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">{part}</a>
    );
  });
}

const QUICK = ["What programs do you offer?", "What are the fees?", "How do I become an FDE?"];

// shown in every new chat; no model call, so it costs nothing
const WELCOME = `Hi! 👋 This is Alumnx CoPilot.
I can help you with:
• Questions about Alumnx programs, fees and career advice
• Job matches: tap 📎 and upload your resume (PDF or Word)

What would you like to know?`;

function ChatScreen() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [chatId, setChatId] = useState<string>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api("/api/conversations").then((d) => setChats(d.conversations)).catch(console.error);
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function open(id?: string) {
    if (busy) return;
    setMenu(false);
    setChatId(id);
    setMessages([]);
    if (!id) return;
    setBusy(true);
    try {
      setMessages((await api(`/api/conversations?id=${id}`)).messages);
    } catch {
      setMessages([{ role: "model", text: "Could not load this chat." }]);
    } finally {
      setBusy(false);
    }
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    ask(text.trim());
  }

  async function ask(question: string) {
    if (!question || busy) return;

    const next: Message[] = [...messages, { role: "user", text: question }];
    setMessages(next);
    setText("");
    setBusy(true);

    try {
      const data = await api("/api/chat", {
        method: "POST",
        body: JSON.stringify({ conversationId: chatId, text: question }),
      });
      setMessages([...next, { role: "model", text: data.text, input: data.input, output: data.output, cost: data.cost, messageId: data.messageId }]);
      if (!chatId) {
        setChatId(data.conversationId);
        setChats((c) => [{ id: data.conversationId, title: question.slice(0, 60) }, ...c]);
      }
    } catch (error) {
      const why = error instanceof Error ? error.message : "Sorry, that didn't work. Try again.";
      setMessages([...next, { role: "model", text: why }]);
    } finally {
      setBusy(false);
    }
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;

    const label = `📎 Resume: ${file.name}`;
    const next: Message[] = [...messages, { role: "user", text: label }];
    setMessages(next);
    setBusy(true);

    try {
      const form = new FormData();
      form.append("file", file);
      if (chatId) form.append("conversationId", chatId);
      const data = await api("/api/resume", { method: "POST", body: form });
      setMessages([...next, { role: "model", text: data.text, input: data.input, output: data.output, cost: data.cost, messageId: data.messageId }]);
      if (!chatId) {
        setChatId(data.conversationId);
        setChats((c) => [{ id: data.conversationId, title: label.slice(0, 60) }, ...c]);
      }
    } catch (error) {
      const why = error instanceof Error ? error.message : "Sorry, that didn't work. Try again.";
      setMessages([...next, { role: "model", text: why }]);
    } finally {
      setBusy(false);
    }
  }

  async function rate(messageId: number, rating: string) {
    try {
      await api("/api/feedback", { method: "POST", body: JSON.stringify({ messageId, rating }) });
      setMessages((list) => list.map((m) => (m.messageId === messageId ? { ...m, rating } : m)));
    } catch {
      alert("Could not save your feedback. Try again.");
    }
  }

  const tokens = messages.reduce((n, m) => n + (m.input ?? 0) + (m.output ?? 0), 0);
  const spent = messages.reduce((n, m) => n + (m.cost ?? 0), 0);

  return (
    <main className="mx-auto flex h-dvh max-w-2xl flex-col bg-[#efeae2] text-gray-900">
      <header className="flex items-center gap-3 bg-[#075e54] px-4 py-3 text-white">
        <button onClick={() => setMenu(!menu)} className="rounded border border-white/40 px-2 py-1 text-sm">
          Chats
        </button>
        <div className="flex-1">
          <h1 className="font-semibold">Alumnx CoPilot</h1>
          <p className="text-xs opacity-80">
            {busy ? "typing..." : "online"} · this chat: {tokens} tokens, ${spent.toFixed(5)}
          </p>
        </div>
        <Link href="/dashboard" className="text-sm underline">Dashboard</Link>
        <button onClick={() => supabase.auth.signOut()} className="text-sm underline">Sign out</button>
      </header>

      {menu && (
        <nav className="max-h-64 overflow-y-auto border-b bg-white">
          <button onClick={() => open()} className="block w-full px-4 py-2 text-left font-semibold text-[#008069]">
            + New chat
          </button>
          {chats.map((c) => (
            <button key={c.id} onClick={() => open(c.id)}
              className={`block w-full truncate px-4 py-2 text-left ${c.id === chatId ? "bg-gray-100" : ""}`}>
              {c.title || "Chat"}
            </button>
          ))}
        </nav>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {!chatId && messages.length === 0 && (
          <div className="flex justify-start">
            <div className="max-w-[80%] rounded-lg bg-white px-3 py-2 shadow">
              <p className="whitespace-pre-wrap">{format(WELCOME)}</p>
            </div>
          </div>
        )}
        {!chatId && messages.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {QUICK.map((q) => (
              <button key={q} onClick={() => ask(q)}
                className="rounded-full border border-[#008069] bg-white px-3 py-1 text-sm text-[#008069]">
                {q}
              </button>
            ))}
            <label className="cursor-pointer rounded-full border border-[#008069] bg-white px-3 py-1 text-sm text-[#008069]">
              📎 Upload resume
              <input type="file" accept=".pdf,.docx" onChange={upload} className="sr-only" />
            </label>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className={`max-w-[80%] rounded-lg px-3 py-2 shadow ${m.role === "user" ? "bg-[#d9fdd3]" : "bg-white"}`}>
              <p className="whitespace-pre-wrap break-words">{format(m.text)}</p>
              {!!m.cost && (
                <p className="mt-1 text-[10px] text-gray-500">
                  {m.input} in · {m.output} out · ${m.cost.toFixed(5)}
                </p>
              )}
              {m.role === "model" && m.messageId && (
                <div className="mt-1 flex gap-1">
                  {RATINGS.map(([value, icon, label]) => (
                    <button key={value} onClick={() => rate(m.messageId!, value)} title={label} aria-label={label}
                      aria-pressed={m.rating === value}
                      className={`rounded px-1 ${m.rating === value ? "bg-[#d9fdd3] ring-1 ring-[#008069]" : "opacity-50"}`}>
                      {icon}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start" role="status" aria-label="Assistant is typing">
            <div className="flex gap-1 rounded-lg bg-white px-3 py-3 shadow">
              {[0, 150, 300].map((delay) => (
                <span key={delay} style={{ animationDelay: `${delay}ms` }}
                  className="h-2 w-2 rounded-full bg-gray-400 motion-safe:animate-bounce" />
              ))}
            </div>
          </div>
        )}
        <div ref={bottom} />
      </div>

      <form onSubmit={send} className="flex gap-2 bg-[#f0f2f5] p-3">
        <label className="cursor-pointer self-center text-xl" title="Attach your resume (PDF or Word)">
          📎
          <input type="file" accept=".pdf,.docx" onChange={upload} disabled={busy} className="sr-only"
            aria-label="Attach your resume (PDF or Word)" />
        </label>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message"
          aria-label="Message" maxLength={2000} className="flex-1 rounded-full bg-white px-4 py-2 outline-none" />
        <button disabled={busy} className="rounded-full bg-[#008069] px-5 text-white disabled:opacity-50">
          Send
        </button>
      </form>
    </main>
  );
}

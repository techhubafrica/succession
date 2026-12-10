"use client";

import { useState } from "react";
import { Send, Sparkles, X } from "lucide-react";

export function AssistantPanel({
  title,
  kicker,
  hint,
  prompts,
  reply,
  onClose,
  kick,
}: {
  title: string;
  kicker: string;
  hint: string;
  prompts: string[];
  reply: (question: string) => string;
  onClose?: () => void;
  kick?: string;
}) {
  const [q, setQ] = useState("");
  const [thread, setThread] = useState<{ role: "you" | "ai"; text: string }[]>([]);
  const [seenKick, setSeenKick] = useState<string | undefined>();
  if (kick && kick !== seenKick) {
    setSeenKick(kick);
    const question = kick.includes(":") ? kick.slice(kick.lastIndexOf(":") + 1) : kick;
    setThread([{ role: "you", text: question }, { role: "ai", text: reply(question) }]);
  }

  function ask(text: string) {
    const question = text.trim();
    if (!question) return;
    setQ("");
    const next: { role: "you" | "ai"; text: string }[] = [
      { role: "you", text: question },
      { role: "ai", text: reply(question) },
    ];
    setThread((current) => [...current, ...next].slice(-8));
  }

  return (
    <div className="assistant">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-full text-white" style={{ background: "var(--primary)" }}>
            <Sparkles size={16} />
          </span>
          <div>
            <p className="kicker">{kicker}</p>
            <p className="font-semibold">{title}</p>
          </div>
        </div>
        {onClose && (
          <button type="button" className="icon-btn grid" aria-label="Close assistant" onClick={onClose}>
            <X size={16} />
          </button>
        )}
      </div>
      <div className="assistant-thread px-4 py-3">
        {thread.length === 0 && <p className="text-sm leading-relaxed text-[var(--muted)]">{hint}</p>}
        {thread.map((line, index) => (
          <p key={`${line.role}-${index}`} className={line.role === "you" ? "bubble you" : "bubble ai"}>{line.text}</p>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 px-4">
        {prompts.map((prompt) => (
          <button key={prompt} type="button" className="chip cursor-pointer text-xs" onClick={() => ask(prompt)}>{prompt}</button>
        ))}
      </div>
      <form
        className="flex gap-2 px-4 py-3"
        onSubmit={(event) => {
          event.preventDefault();
          ask(q);
        }}
      >
        <input className="field" value={q} placeholder="Ask a question" aria-label={title} onChange={(event) => setQ(event.target.value)} />
        <button className="btn slim" type="submit" aria-label="Send"><Send size={15} /></button>
      </form>
    </div>
  );
}

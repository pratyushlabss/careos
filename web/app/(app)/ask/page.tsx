"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Notice, PageHeader } from "@/components/ui";
import { UrgentLink } from "@/components/ui/Panels";
import { api, errorText } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import type { AskAnswer } from "@/lib/types";

const SUGGESTED = ["How has my HbA1c changed?", "Which results are out of range?", "What does haemoglobin do?", "Is my cholesterol going up?"];

interface Turn {
  id: number;
  q: string;
  a: AskAnswer | null;
  error: string | null;
}

let seq = 0;

export default function AskPage() {
  const { profile } = useProfile();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const last = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    last.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [turns.length]);

  async function ask(q: string) {
    const question = q.trim();
    if (!profile || !question || busy) return;
    const id = ++seq;
    setTurns((t) => [...t, { id, q: question, a: null, error: null }]);
    setText("");
    setBusy(true);
    try {
      const a = await api.ask(profile.id, question);
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, a } : x)));
    } catch (e) {
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, error: errorText(e) } : x)));
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  const asked = new Set(turns.map((t) => t.q));
  const suggestions = SUGGESTED.filter((s) => !asked.has(s));

  return (
    <div className="grid gap-x-12 wide:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-w-0 max-w-read flex-col">
        <PageHeader title="Ask about your results" actions={<UrgentLink />} />

        {!turns.length ? <p className="pb-6 text-body text-muted">Ask in your own words. Answers use only your confirmed results and link to the reports they come from.</p> : null}

        <div className="flex flex-col gap-8" aria-live="polite">
          {turns.map((t, i) => (
            <div key={t.id} ref={i === turns.length - 1 ? last : undefined} className="flex scroll-mt-6 flex-col gap-4">
              <p className="animate-rise rounded-card bg-primary px-4 py-3 text-body font-semibold text-ground">{t.q}</p>
              {t.a ? (
                <div className="flex animate-rise flex-col gap-3">
                  {t.a.mode === "emergency" || t.a.mode === "medicine" ? (
                    <div className={`flex gap-3 rounded-card p-4 ${t.a.mode === "emergency" ? "bg-bad-tint" : "bg-warn-tint"}`}>
                      <Icon name={t.a.mode === "emergency" ? "out-of-range" : "alert"} className={t.a.mode === "emergency" ? "text-bad" : "text-warn"} />
                      <p className="text-body">{t.a.answer}</p>
                    </div>
                  ) : (
                    t.a.answer
                      .split(/(?<=\.)\s+(?=This (?:explains|is not))/)
                      .map((para, j) => (
                        <p key={j} className="text-body">
                          {para}
                        </p>
                      ))
                  )}
                  {t.a.sources.length ? (
                    <div className="flex flex-col gap-2">
                      <p className="text-small text-muted">From your reports</p>
                      {t.a.sources.map((s) => (
                        <Link
                          key={s.report_id}
                          href={`/report/?id=${s.report_id}`}
                          className="group flex min-h-12 items-center gap-3 rounded-card bg-tint px-4 text-small text-primary transition-colors hover:bg-lavender"
                        >
                          <Icon name="file" size={20} />
                          <span className="flex-1">
                            {s.lab_name ?? "Lab report"}, {fmtDate(s.taken_on)}
                          </span>
                          <Icon name="next" size={20} className="transition-transform group-hover:translate-x-0.5" />
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : t.error ? (
                <Notice>
                  {t.error}{" "}
                  <button type="button" className="font-semibold underline" onClick={() => ask(t.q)}>
                    Try again
                  </button>
                </Notice>
              ) : (
                <p className="flex items-center gap-2 text-body text-muted" role="status">
                  <Spinner /> Looking at your reports
                </p>
              )}
            </div>
          ))}
        </div>

        {suggestions.length ? (
          <div className={`flex flex-col gap-2 wide:hidden ${turns.length ? "pt-8" : ""}`}>
            <h2 className="text-body font-semibold">{turns.length ? "You could also ask" : "Try asking"}</h2>
            <Suggestions items={suggestions} onPick={ask} disabled={busy} />
          </div>
        ) : null}

        <form
          className="sticky bottom-[88px] z-10 mt-8 flex flex-col gap-1 bg-ground pb-2 pt-2 wide:bottom-0"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(text);
          }}
        >
          <label htmlFor="q" className="text-small">
            Your question
          </label>
          <div className="flex gap-2">
            <input
              id="q"
              ref={input}
              value={text}
              maxLength={500}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type a question"
              autoComplete="off"
              className="min-h-12 w-full min-w-0 rounded-card border border-muted bg-ground px-3 text-body placeholder:text-muted hover:border-ink focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-lavender"
              aria-describedby="q-help"
            />
            <button
              type="submit"
              disabled={!text.trim() || busy}
              className="grid size-12 shrink-0 place-items-center rounded-card bg-primary text-ground transition-colors hover:bg-primary-deep active:bg-primary-deep active:inset-shadow-pressed disabled:bg-line disabled:text-muted"
              aria-label="Send question"
            >
              {busy ? <Spinner /> : <Icon name="send" />}
            </button>
          </div>
          <p id="q-help" className="flex justify-between gap-3 text-small text-muted">
            <span>In an emergency call 112 (India) or 000 (Australia)</span>
            {text.length > 400 ? <span aria-live="polite">{500 - text.length} left</span> : null}
          </p>
        </form>
      </div>

      <aside className="hidden flex-col gap-3 pt-[76px] wide:flex">
        {suggestions.length ? (
          <>
            <h2 className="text-body font-semibold">{turns.length ? "You could also ask" : "Try asking"}</h2>
            <Suggestions items={suggestions} onPick={ask} disabled={busy} />
          </>
        ) : null}
        <div className="mt-4 rounded-card bg-tint p-4 text-small">
          MyCareOS answers from your confirmed results only. It will not suggest starting, stopping or changing a medicine. Ask your doctor or pharmacist about that.
        </div>
      </aside>
    </div>
  );
}

function Suggestions({ items, onPick, disabled }: { items: string[]; onPick: (q: string) => void; disabled: boolean }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((s) => (
        <li key={s}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(s)}
            className="min-h-12 w-full rounded-card border border-muted bg-ground px-3 py-2.5 text-left text-body transition-colors hover:border-primary hover:bg-tint active:bg-lavender disabled:bg-line disabled:text-muted"
          >
            {s}
          </button>
        </li>
      ))}
    </ul>
  );
}

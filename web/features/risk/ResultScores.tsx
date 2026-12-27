"use client";

import { StatusLabel } from "@/components/health/StatusLabel";
import { Section } from "@/components/ui";
import { ButtonLink } from "@/components/ui/Button";
import { ErrorState, Loading } from "@/components/ui/States";
import { api } from "@/lib/api";
import type { ResultScore } from "@/lib/types";
import { useLoad } from "@/lib/useApi";

/** The trained models' scores, from confirmed results only. Each one is shown beside what is usual, never alone. */
export function ResultScores({ pid }: { pid: string }) {
  const load = useLoad(`scores:${pid}`, () => api.resultScores(pid));
  const d = load.data;
  return (
    <Section title="What the blood results look like" id="results-h" className="pt-10">
      {load.error && !d ? (
        <ErrorState title="We could not work out these scores" message={load.error} onRetry={load.reload} />
      ) : !d ? (
        <Loading rows={2} />
      ) : d.reason ? (
        <div className="flex max-w-read flex-col gap-4">
          <p>{d.reason.text}</p>
          {d.reason.code === "few" ? <ButtonLink href="/upload/" kind="secondary" className="self-start">Add a report</ButtonLink> : null}
        </div>
      ) : (
        <>
          <p className="max-w-read">
            Each score compares {d.used} confirmed results{d.pressure_used ? " and the latest blood pressure" : ""} with people in a health survey. If a doctor has already found one of these conditions, follow their advice instead.
          </p>
          <ul className="grid gap-4 pt-5 wide:grid-cols-2">
            {d.scores.map((s) => (
              <Card key={s.code} s={s} />
            ))}
          </ul>
          {d.scores.some((s) => s.ask_doctor) ? (
            <ButtonLink href="/visit/" kind="secondary" className="mt-5 self-start">Get ready for a visit</ButtonLink>
          ) : null}
          <p className="max-w-[80ch] pt-5 text-small text-muted">{d.note}</p>
        </>
      )}
    </Section>
  );
}

function Card({ s }: { s: ResultScore }) {
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-card border border-line p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-h2">{s.title}</h3>
        <StatusLabel status={s.ask_doctor ? "borderline" : "in_range"} label={s.ask_doctor ? "Ask a doctor about it" : "Not raised"} />
      </div>
      <p className="text-figure tabular-nums">
        {s.score}
        <span className="text-h2 tracking-normal"> in 100</span>
      </p>
      <div className="relative h-3 rounded-chip bg-tint" aria-hidden>
        <div className="h-full rounded-chip bg-primary" style={{ width: `${Math.max(s.score, 1)}%` }} />
        <div className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${s.typical}%` }} />
      </div>
      <p>
        About {s.score} in 100 people with results like these {s.said}. In the whole survey it was {s.typical} in 100, shown by the line.
      </p>
      {s.why.length ? <p className="text-small">Moved it most: {s.why.map((w) => `${w.name} (${w.raises ? "up" : "down"})`).join(", ")}.</p> : null}
      <p className="text-small text-muted">
        {s.mostly_age_sex ? "Mostly based on age and sex. " : ""}In testing it found {s.finds} of 100 people who had it, and cleared {s.clears} of 100 who did not.{s.ask_doctor ? "" : " A low score does not rule it out."}
      </p>
    </li>
  );
}

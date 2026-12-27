"use client";

import Link from "next/link";
import { useState } from "react";
import { api, errorText } from "@/lib/api";
import type { Medicine } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { DoneLabel } from "@/components/health/StatusLabel";
import { Icon } from "@/components/ui/Icon";
import { Notice, Rows } from "@/components/ui";

/**
 * One mark for each day a dose was expected in the last 7 days. The API sends how many days were logged,
 * not which ones, so the ticks come first and the words say the count.
 */
function Week({ taken, expected }: { taken: number; expected: number }) {
  const text = expected === 7 ? `Taken on ${taken} of the last 7 days` : `Logged ${taken} of ${expected} expected in the last 7 days`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-1.5" aria-hidden>
        {Array.from({ length: expected }, (_, i) =>
          i < taken ? (
            <span key={i} className="grid size-7 place-items-center rounded-full bg-primary text-ground">
              <Icon name="check" size={16} />
            </span>
          ) : (
            <span key={i} className="grid size-7 place-items-center rounded-full border-2 border-muted">
              <span className="h-0.5 w-2 rounded-full bg-muted" />
            </span>
          ),
        )}
      </div>
      <p className="text-small tabular-nums">{text}</p>
    </div>
  );
}

/** Today lists a medicine on the days it is due: every day, or once a week on the day it was started. */
function onToday(m: Medicine): boolean {
  if (!/week/i.test(m.schedule ?? "")) return true;
  return new Date(`${m.started_on}T00:00:00`).getDay() === new Date().getDay();
}

/**
 * Medicines (v2 Alerts): the last seven days as marks. Doses are ticked on Today, so the only button here is
 * for a weekly medicine taken on another day, which Today does not list.
 */
export function MedicinesToday({ pid, medicines, onChange }: { pid: string; medicines: Medicine[]; onChange: (m: Medicine) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const active = medicines.filter((m) => m.active);
  if (!active.length) return <p className="py-3 text-body text-muted">No medicines added.</p>;
  return (
    <>
      {err ? <Notice className="mb-2">{err}</Notice> : null}
      <Rows>
        {active.map((m) => (
          <li key={m.id} className="flex flex-col gap-3 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col">
                <span className="text-body font-semibold wrap-anywhere">
                  {m.name}
                  {m.dose ? `, ${m.dose}` : ""}
                </span>
                <span className="text-small text-muted wrap-anywhere">{m.schedule ?? "As prescribed"}</span>
              </div>
              {m.taken_today ? (
                <DoneLabel>Taken today</DoneLabel>
              ) : onToday(m) ? null : (
                <Button
                  kind="secondary"
                  className="shrink-0"
                  busy={busy === m.id}
                  onClick={async () => {
                    setBusy(m.id);
                    setErr(null);
                    try {
                      onChange(await api.logDose(pid, m.id));
                    } catch (e) {
                      setErr(errorText(e));
                    } finally {
                      setBusy(null);
                    }
                  }}
                  aria-label={`Mark as taken today: ${m.name}`}
                >
                  Taken today
                </Button>
              )}
            </div>
            {m.adherence_7d.expected ? <Week taken={m.adherence_7d.taken} expected={m.adherence_7d.expected} /> : null}
          </li>
        ))}
      </Rows>
      <p className="pt-3 text-small text-muted">
        Tick each dose on{" "}
        <Link href="/home/" className="text-primary underline underline-offset-4">
          Today
        </Link>
        .
      </p>
    </>
  );
}

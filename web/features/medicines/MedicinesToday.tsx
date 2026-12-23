"use client";

import { useState } from "react";
import { api, errorText } from "@/lib/api";
import type { Medicine } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { DoneLabel } from "@/components/health/StatusLabel";
import { Notice, Rows } from "@/components/ui";

/** Figma "Medicines today" list (4:401, 5:339): "Mark taken" or a "Taken" label, with 7-day adherence. */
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
          <li key={m.id} className="flex min-h-[80px] items-center gap-4 py-4">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-body font-semibold">
                {m.name}
                {m.dose ? `, ${m.dose}` : ""}
              </span>
              <span className="text-small text-muted">
                {m.schedule ?? "As prescribed"}
                {m.adherence_7d.expected ? ` · ${m.adherence_7d.taken} of ${m.adherence_7d.expected} days this week` : ""}
              </span>
            </div>
            {m.taken_today ? (
              <DoneLabel>Taken today</DoneLabel>
            ) : (
              <Button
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
                aria-label={`Mark ${m.name} taken today`}
              >
                Mark taken
              </Button>
            )}
          </li>
        ))}
      </Rows>
    </>
  );
}

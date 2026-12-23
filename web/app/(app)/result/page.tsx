"use client";

import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { RangeBar } from "@/components/health/RangeBar";
import { ErrorState, Loading } from "@/components/ui/States";
import { StatusLabel } from "@/components/health/StatusLabel";
import { TrendChart } from "@/components/health/TrendChart";
import { Notice, PageHeader } from "@/components/ui";
import { api, errorText, openBlob } from "@/lib/api";
import { fmtDate, fmtMonthYear, rangeText, STATUS_WORDS } from "@/lib/format";
import { fmtValue } from "@/lib/markers";
import { useProfile } from "@/lib/profile";
import type { MarkerSummary } from "@/lib/types";
import { useLoad, useSearchParam } from "@/lib/useApi";

/** Questions to take to a doctor. Plain prompts only: no advice about treatment. */
function questions(m: MarkerSummary): string {
  const s = m.latest.status;
  if (s === "in_range") return m.trend.direction === "rising" || m.trend.direction === "falling" ? "It is in range but moving. Is that worth watching? When should I test again?" : "Is there anything I should keep doing? When should I test again?";
  if (s === "borderline") return "What could be raising it? When should I test again?";
  return "What could explain this result? Do I need any more tests, and when should I test again?";
}

export default function ResultPage() {
  const code = useSearchParam("code");
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const [err, setErr] = useState<string | null>(null);

  if (code === null) return <ErrorState title="No test chosen" message="Choose a test from your results." />;
  if (dash.error) return <ErrorState message={dash.error} onRetry={dash.reload} />;
  if (!dash.data || !pid) return <Loading rows={2} />;
  const m = dash.data.markers.find((x) => x.code === code);
  if (!m) return <ErrorState title="No results for this test" message="This person has no confirmed results for this test yet." />;

  const l = m.latest;
  const prev = m.history.length > 1 ? m.history[m.history.length - 2] : null;
  const unit = l.unit === "%" ? "%" : ` ${l.unit}`;
  const diff = prev ? l.value - prev.value : 0;

  return (
    <div className="flex flex-col">
      <PageHeader title={m.name} back="/home/" />
      <div className="grid gap-x-12 gap-y-8 wide:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="flex flex-col gap-6">
          <div className="flex animate-rise flex-col gap-4 rounded-card bg-tint p-4 wide:p-6">
            <p className="text-value-lg tabular-nums">
              {fmtValue(m.code, l.value)}
              <span className="text-h2">{unit}</span>
            </p>
            <RangeBar code={m.code} name={m.name} value={l.value} unit={l.unit} low={l.ref_low} high={l.ref_high} status={l.status} />
            <div className="flex flex-wrap items-center gap-2">
              <StatusLabel status={l.status} />
              <span className="text-small text-muted">
                Usual {rangeText(m.code, l.ref_low, l.ref_high, l.unit)} · {fmtDate(l.taken_on)}
              </span>
            </div>
          </div>

          <dl className="flex flex-col gap-5">
            <div>
              <dt className="text-h2">What it measures</dt>
              <dd className="pt-1 text-body">{m.about}</dd>
            </div>
            <div>
              <dt className="text-h2">Why it is {STATUS_WORDS[l.status].toLowerCase()}</dt>
              <dd className="pt-1 text-body">{l.rule}</dd>
            </div>
            <div>
              <dt className="text-h2">Since last time</dt>
              <dd className="pt-1 text-body">
                {prev
                  ? Math.abs(diff) < 1e-9
                    ? `No change from ${fmtValue(m.code, prev.value)}${unit} in ${fmtMonthYear(prev.taken_on)}.`
                    : `${diff > 0 ? "Up" : "Down"} ${fmtValue(m.code, Math.abs(diff))} from ${fmtValue(m.code, prev.value)}${unit} in ${fmtMonthYear(prev.taken_on)}.`
                  : "This is the first result for this test."}
              </dd>
            </div>
            <div>
              <dt className="text-h2">What to ask your doctor</dt>
              <dd className="pt-1 text-body">{questions(m)}</dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-col gap-6">
          {m.history.length >= 2 ? (
            <section aria-labelledby="hist-h" className="flex flex-col gap-2">
              <h2 id="hist-h" className="text-h2">
                All {m.name} results
              </h2>
              <TrendChart code={m.code} name={m.name} unit={l.unit} history={m.history} low={l.ref_low} high={l.ref_high} changePoints={m.trend.change_points} height={220} />
            </section>
          ) : null}
          {err ? <Notice>{err}</Notice> : null}
          <div className="flex flex-col gap-3">
            <ButtonLink href={`/trends/?code=${m.code}`} full>
              See the trend
            </ButtonLink>
            <Button kind="secondary" full onClick={() => openBlob(() => api.reportFile(pid, l.report_id)).catch((e) => setErr(errorText(e)))}>
              Open the original report
            </Button>
            <ButtonLink kind="quiet" href={`/report/?id=${l.report_id}`} full>
              See the whole report
            </ButtonLink>
          </div>
        </div>
      </div>
    </div>
  );
}

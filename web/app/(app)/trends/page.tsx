"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { StatusLabel } from "@/components/health/StatusLabel";
import { TrendChart } from "@/components/health/TrendChart";
import { LayersScene } from "@/components/three/Scenes";
import { Chips, PageHeader, Section, Sheet } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import { CompareReports } from "@/features/compare/CompareReports";
import { api } from "@/lib/api";
import { changeNote, fmtDate } from "@/lib/format";
import { featured, inText, layerTests, listWords, ruleText, summaryLine, trendTitle } from "@/lib/insight";
import { fmtValue } from "@/lib/markers";
import { useProfile } from "@/lib/profile";
import type { MarkerSummary } from "@/lib/types";
import { useLoad, useSearchParam } from "@/lib/useApi";

const SHORT: Record<string, string> = { ldl: "LDL", hdl: "HDL", glucose_fasting: "Glucose", total_cholesterol: "Cholesterol" };

export default function TrendsPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const router = useRouter();
  const param = useSearchParam("code");
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const [picked, setPicked] = useState<string | null>(null);
  const [more, setMore] = useState(false);

  if (dash.error) return (<><PageHeader title="Trends" /><ErrorState message={dash.error} onRetry={dash.reload} /></>);
  if (!dash.data) return (<><PageHeader title="Trends" /><Loading rows={3} /></>);
  const markers = dash.data.markers;
  if (!markers.length) return (<><PageHeader title="Trends" /><NoResults /></>);

  const code = picked ?? param ?? featured(markers)?.code ?? markers[0].code;
  const m = markers.find((x) => x.code === code) ?? markers[0];
  const choose = (c: string) => {
    setPicked(c);
    router.replace(`/trends/?code=${c}`, { scroll: false });
  };

  // Chips: the featured few plus the current one, then "More" for the rest (Figma: HbA1c, LDL, Vitamin D, More).
  const order = [...markers].sort((a, b) => Number(a.latest.status === "in_range") - Number(b.latest.status === "in_range"));
  const chipCodes = Array.from(new Set([...order.slice(0, 3).map((x) => x.code), m.code]));
  const options = chipCodes.map((c) => {
    const x = markers.find((y) => y.code === c)!;
    return { value: c, label: SHORT[c] ?? x.name };
  });
  const rows = [...m.history].reverse();

  return (
    <>
      <PageHeader title="Trends" />
      <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-6 [scrollbar-width:none] wide:mx-0 wide:flex-wrap wide:px-0">
        <Chips label="Choose a test" options={options} value={m.code} onChange={choose} className="flex-nowrap wide:flex-wrap" />
        {markers.length > chipCodes.length ? (
          <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" className="min-h-11 shrink-0 rounded-card bg-tint px-3.5 text-small text-primary transition-colors hover:bg-lavender">
            More
          </button>
        ) : null}
      </div>

      <div key={`now-${m.code}`} className="flex animate-rise flex-wrap items-center gap-x-4 gap-y-2 pb-8">
        <p className="text-display font-bold tabular-nums wide:text-display-lg">
          {fmtValue(m.code, m.latest.value)}
          <span className="text-value">{m.latest.unit === "%" ? "%" : ` ${m.latest.unit}`}</span>
        </p>
        <StatusLabel status={m.latest.status} />
        <span className="text-body text-muted">{changeNote(m.code, m.history)}</span>
      </div>

      <div key={m.code} className="flex animate-rise flex-col gap-8">
        <Section title={trendTitle(m)} id="trend-h">
          <p className="pb-4 text-body">{summaryLine(m)}</p>
          <TrendChart code={m.code} name={m.name} unit={m.latest.unit} history={m.history} low={m.latest.ref_low} high={m.latest.ref_high} changePoints={m.trend.change_points} height={280} />
        </Section>

        <Section title="All results" id="all-h">
          <table className="w-full border-b border-line text-left">
            <caption className="sr-only">All {m.name} results, newest first</caption>
            <thead className="border-b border-ink text-small text-muted">
              <tr>
                <th scope="col" className="py-2 font-medium">Report</th>
                <th scope="col" className="py-2 text-right font-medium wide:text-left">Result</th>
                <th scope="col" className="py-2 pl-3 text-right font-medium wide:pl-0 wide:text-left">Status</th>
                <th scope="col" className="hidden py-2 font-medium wide:table-cell">Rule used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((h) => (
                <tr key={h.taken_on}>
                  <td className="py-3.5 pr-3 text-body">
                    {h.report_id ? (
                      <Link href={`/report/?id=${h.report_id}`} className="rounded-chip underline-offset-4 hover:underline">
                        {fmtDate(h.taken_on)}
                      </Link>
                    ) : (
                      fmtDate(h.taken_on)
                    )}
                    <span className="block text-small text-muted wide:hidden">{ruleText(m.code, h.value, m.latest.ref_low, m.latest.ref_high, m.latest.unit)}</span>
                  </td>
                  <td className="py-3.5 text-right text-body font-semibold tabular-nums whitespace-nowrap wide:pr-4 wide:text-left">
                    {fmtValue(m.code, h.value)}
                    {m.latest.unit === "%" ? "%" : ` ${m.latest.unit}`}
                  </td>
                  <td className="py-3.5 pl-3 text-right wide:pl-0 wide:pr-4 wide:text-left">
                    <StatusLabel status={h.status} />
                  </td>
                  <td className="hidden py-3.5 text-small wide:table-cell">{ruleText(m.code, h.value, m.latest.ref_low, m.latest.ref_high, m.latest.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link href={`/result/?code=${m.code}`} className="mt-3 self-start rounded-chip py-1 text-small text-primary underline-offset-4 hover:underline">
            What {m.name} measures
          </Link>
        </Section>
      </div>

      <Layers markers={markers} sel={m.code} onPick={choose} />

      <CompareReports key={pid} pid={pid!} />

      <Sheet open={more} onClose={() => setMore(false)} title="Choose a test">
        <ul className="flex flex-col divide-y divide-line">
          {markers.map((x) => (
            <li key={x.code}>
              <button
                type="button"
                onClick={() => {
                  choose(x.code);
                  setMore(false);
                }}
                className="flex min-h-14 w-full items-center gap-3 rounded-card px-2 text-left hover:bg-tint"
                aria-current={x.code === m.code || undefined}
              >
                <span className="flex flex-1 flex-col">
                  <span className="text-body font-semibold">{x.name}</span>
                  <span className="text-small text-muted">{x.area}</span>
                </span>
                <StatusLabel status={x.latest.status} />
                {x.code === m.code ? <Icon name="check" className="text-primary" /> : null}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}

/** MyCareOS v2: every test as a glass layer against one shared limit. Needs two tests with three shared dates. */
function Layers({ markers, sel, onPick }: { markers: MarkerSummary[]; sel: string; onPick: (code: string) => void }) {
  const { tests, dates } = useMemo(() => layerTests(markers), [markers]);
  const labels = useMemo(() => dates.map((d) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" })), [dates]);
  const [off, setOff] = useState<string[]>([]);
  const on = useMemo(() => tests.map((t) => t.key).filter((k) => !off.includes(k)), [tests, off]);
  if (tests.length < 2) return null;
  const past = tests.filter((t) => t.rel[t.rel.length - 1] > 1).map((t) => inText(t.name));
  return (
    <section aria-labelledby="layers-h" className="mt-10 flex flex-col gap-4 border-t border-ink pt-8">
      <div className="flex flex-col gap-1">
        <h2 id="layers-h" className="text-h1">Tests against their limits</h2>
        <p className="text-body">Each layer is one test. Above the green sheet means outside normal, whether the result is too high or too low.</p>
      </div>
      <LayersScene tests={tests} dates={labels} on={on} sel={sel} onPick={onPick} text={`${tests.length} layers from ${labels[0]} to ${labels[labels.length - 1]}. ${past.length ? `Past the limit now: ${listWords(past)}.` : "Every one is inside its limit now."}`} />
      <div role="group" aria-label="Layers to show" className="flex flex-wrap gap-2">
        {tests.map((t) => {
          const shown = !off.includes(t.key);
          return (
            <button
              key={t.key}
              type="button"
              aria-pressed={shown}
              onClick={() => setOff((o) => (shown ? [...o, t.key] : o.filter((k) => k !== t.key)))}
              className={`flex min-h-11 items-center gap-2 rounded-card border px-3.5 text-small font-semibold hover:bg-tint ${shown ? "border-primary" : "border-line text-muted line-through"}`}
            >
              <span className={`size-3.5 rounded-label ${shown ? "" : "opacity-30"}`} style={{ background: t.color }} aria-hidden />
              {t.name}
            </button>
          );
        })}
      </div>
      <p className="text-small text-muted">Shows up to four tests that were done on the same dates, starting with any that need attention.</p>
    </section>
  );
}

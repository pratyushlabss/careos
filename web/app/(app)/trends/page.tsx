"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { StatusLabel } from "@/components/health/StatusLabel";
import { TrendChart } from "@/components/health/TrendChart";
import { Chips, PageHeader, Section, Sheet } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import { api } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { featured, summaryLine, trendTitle } from "@/lib/insight";
import { fmtValue } from "@/lib/markers";
import { useProfile } from "@/lib/profile";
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

      <div key={m.code} className="grid animate-rise gap-x-12 gap-y-8 wide:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Section title={trendTitle(m)} id="trend-h">
          <p className="pb-4 text-body">{summaryLine(m)}</p>
          <TrendChart code={m.code} name={m.name} unit={m.latest.unit} history={m.history} low={m.latest.ref_low} high={m.latest.ref_high} changePoints={m.trend.change_points} height={280} />
          {m.trend.change_points.length ? (
            <p className="flex items-center gap-2 pt-2 text-small text-muted">
              <span className="inline-block h-0 w-5 border-t-2 border-dashed border-warn" aria-hidden />
              Dashed lines mark where the status changed.
            </p>
          ) : null}
        </Section>

        <Section title="All results" id="all-h">
          <table className="w-full border-b border-line text-left">
            <caption className="sr-only">All {m.name} results, newest first</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Value</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((h) => (
                <tr key={h.taken_on}>
                  <td className="py-3.5 text-body">
                    {h.report_id ? (
                      <Link href={`/report/?id=${h.report_id}`} className="rounded-chip underline-offset-4 hover:underline">
                        {fmtDate(h.taken_on)}
                      </Link>
                    ) : (
                      fmtDate(h.taken_on)
                    )}
                  </td>
                  <td className="py-3.5 text-right text-body font-semibold tabular-nums whitespace-nowrap">
                    {fmtValue(m.code, h.value)}
                    {m.latest.unit === "%" ? "%" : ` ${m.latest.unit}`}
                  </td>
                  <td className="py-3.5 pl-3 text-right">
                    <StatusLabel status={h.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link href={`/result/?code=${m.code}`} className="mt-3 self-start rounded-chip py-1 text-small text-primary underline-offset-4 hover:underline">
            What {m.name} measures
          </Link>
        </Section>
      </div>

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

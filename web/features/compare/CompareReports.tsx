"use client";

import { useEffect, useRef, useState } from "react";
import { scaleFor } from "@/components/health/RangeBar";
import { StatusLabel } from "@/components/health/StatusLabel";
import { ButtonLink } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/Field";
import { ErrorState, Loading } from "@/components/ui/States";
import { api } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { listWords, withUnit } from "@/lib/insight";
import { bandsFor, fmtValue } from "@/lib/markers";
import type { Report, ResultRow, Status } from "@/lib/types";
import { useHash, useLoad } from "@/lib/useApi";

const DOT: Record<Status, string> = { in_range: "bg-good", borderline: "bg-warn", out_of_range: "bg-bad" };
const WORST: Record<Status, number> = { out_of_range: 0, borderline: 1, in_range: 2 };

type Read = ResultRow & { marker_code: string; value: number; status: Status };
const usable = (r: ResultRow): r is Read => r.confirmed && r.marker_code !== null && r.value !== null && r.status !== null;
/** One result per test: if a report has a test twice, the last row counts. */
const byTest = (r: Report) => new Map((r.rows ?? []).filter(usable).map((x) => [x.marker_code, x]));

/** MyCareOS v2 "Compare two reports" (Trends): any two reports side by side, worst first. /trends/#compare lands here. */
export function CompareReports({ pid }: { pid: string }) {
  const reports = useLoad(`reports:${pid}`, () => api.listReports(pid));
  const [pair, setPair] = useState<{ from: string; to: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // Newest first, so index 0 is the latest report. "From" is always the older of the two.
  const list = (reports.data ?? []).filter((r) => r.status === "confirmed" && r.taken_on).sort((a, b) => b.taken_on!.localeCompare(a.taken_on!) || b.created_at.localeCompare(a.created_at));
  const at = (id: string | undefined, or: number) => {
    const i = list.findIndex((r) => r.id === id);
    return i < 0 ? or : i;
  };
  const to = list[Math.min(at(pair?.to, 0), Math.max(0, list.length - 2))];
  const from = list[Math.max(at(pair?.from, 1), list.indexOf(to) + 1)];
  const first = useLoad(from && to ? `report:${pid}:${from.id}` : null, () => api.getReport(pid, from.id));
  const second = useLoad(from && to ? `report:${pid}:${to.id}` : null, () => api.getReport(pid, to.id));

  const error = reports.error ?? first.error ?? second.error;
  const both = first.data && second.data;
  const settled = Boolean(error || both || (reports.data && list.length < 2));

  const hash = useHash();
  const landed = useRef(false);
  useEffect(() => {
    if (hash !== "compare") landed.current = false;
    else if (settled && !landed.current) {
      landed.current = true;
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "start" });
    }
  }, [hash, settled]);

  const twice = new Set(list.map((r) => r.taken_on).filter((d, i, all) => all.indexOf(d) !== i));
  const option = (r: Report) => (
    <option key={r.id} value={r.id}>
      {fmtDate(r.taken_on)}
      {twice.has(r.taken_on) ? `, ${r.lab_name ?? r.filename}` : ""}
    </option>
  );

  return (
    // The section can take focus so that a link to #compare from this same page also reaches the heading.
    <section
      id="compare"
      aria-labelledby="compare-h"
      tabIndex={-1}
      onFocus={(e) => e.target === e.currentTarget && heading.current?.focus({ preventScroll: true })}
      className="@container mt-10 flex flex-col gap-4 border-t border-ink pt-8 outline-none"
    >
      <h2 id="compare-h" ref={heading} tabIndex={-1} className="scroll-mt-6 self-start text-h1">
        Compare two reports
      </h2>
      {error && !both ? (
        <ErrorState message={error} onRetry={() => [reports, first, second].forEach((l) => l.error && l.reload())} />
      ) : !reports.data ? (
        <Loading rows={3} />
      ) : list.length < 2 ? (
        <div className="flex flex-col items-start gap-4">
          <p className="text-body">You need two confirmed reports to compare. You have {list.length === 1 ? "one" : "none"} so far.</p>
          <ButtonLink kind="secondary" href="/upload/">Add a report</ButtonLink>
        </div>
      ) : (
        <>
          <div className="grid max-w-[480px] gap-3 min-[340px]:grid-cols-2">
            <SelectField
              label="From"
              value={from.id}
              onChange={(e) => {
                const i = at(e.target.value, 1);
                setPair({ from: list[i].id, to: list[Math.min(list.indexOf(to), i - 1)].id });
              }}
            >
              {list.slice(1).map(option)}
            </SelectField>
            <SelectField
              label="To"
              value={to.id}
              onChange={(e) => {
                const i = at(e.target.value, 0);
                setPair({ to: list[i].id, from: list[Math.max(list.indexOf(from), i + 1)].id });
              }}
            >
              {list.slice(0, -1).map(option)}
            </SelectField>
          </div>
          {both ? <Rows first={first.data!} second={second.data!} /> : <Loading rows={3} />}
        </>
      )}
    </section>
  );
}

function Rows({ first, second }: { first: Report; second: Report }) {
  const a = byTest(first);
  const b = byTest(second);
  const shared = [...b.values()].filter((y) => a.has(y.marker_code)).sort((x, y) => WORST[x.status] - WORST[y.status]);
  const names = (rows: Iterable<Read>, other: Map<string, Read>) => [...rows].filter((r) => !other.has(r.marker_code)).map((r) => r.name ?? r.raw_name);
  const onlyFirst = names(a.values(), b);
  const onlySecond = names(b.values(), a);
  const moved = shared.filter((y) => { const x = a.get(y.marker_code)!; return x.ref_low !== y.ref_low || x.ref_high !== y.ref_high; });
  const labs = [first.lab_name, second.lab_name];
  const otherLab = labs[0] && labs[1] && labs[0].trim().toLowerCase() !== labs[1].trim().toLowerCase();

  return (
    <>
      {otherLab ? (
        <p className="text-small">
          These reports are from different labs: {labs[0]}, then {labs[1]}. Labs test in different ways, so part of a change may come from the lab.
        </p>
      ) : null}
      {shared.length ? (
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {shared.map((y) => (
            <CompareRow key={y.marker_code} x={a.get(y.marker_code)!} y={y} />
          ))}
        </ul>
      ) : (
        <p className="text-body">No test is in both of these reports. Choose another pair.</p>
      )}
      <div className="flex flex-col gap-1 text-small text-muted">
        {shared.length ? <p>The hollow dot is the first report, the solid dot the second. Green is the normal range, amber is borderline.</p> : null}
        {moved.length ? <p>The normal range on the report changed for {listWords(moved.map((y) => y.name ?? y.raw_name))}. The bar uses the second report&apos;s range.</p> : null}
        {onlyFirst.length ? <p>Only in the {fmtDate(first.taken_on)} report: {listWords(onlyFirst)}.</p> : null}
        {onlySecond.length ? <p>Only in the {fmtDate(second.taken_on)} report: {listWords(onlySecond)}.</p> : null}
      </div>
    </>
  );
}

function CompareRow({ x, y }: { x: Read; y: Read }) {
  const code = y.marker_code;
  // Take the change from the values as shown, so "12.1 to 11.4" always reads "Down 0.7".
  const change = Number(fmtValue(code, y.value)) - Number(fmtValue(code, x.value));
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3.5 @min-[760px]:grid-cols-[150px_minmax(0,1fr)_190px_84px_128px] @min-[760px]:gap-x-5">
      <span className="col-start-1 row-start-1 text-body font-semibold">{y.name ?? y.raw_name}</span>
      <TwoDotBar x={x} y={y} className="col-span-2 col-start-1 row-start-2 @min-[760px]:col-span-1 @min-[760px]:col-start-2 @min-[760px]:row-start-1" />
      <span className="text-body @min-[760px]:col-start-3">
        {withUnit(code, x.value, x.unit ?? "")} to <b className="font-semibold">{withUnit(code, y.value, y.unit ?? "")}</b>
      </span>
      <span className="text-right text-body text-muted @min-[760px]:col-start-4 @min-[760px]:text-left">{change ? `${change > 0 ? "Up" : "Down"} ${fmtValue(code, Math.abs(change))}` : "No change"}</span>
      <StatusLabel status={y.status} className="col-start-2 row-start-1 justify-self-end @min-[760px]:col-start-5 @min-[760px]:justify-self-stretch" />
    </li>
  );
}

/** The range bar (components/health/RangeBar.tsx) with both results on it. The words beside it say the same. */
function TwoDotBar({ x, y, className }: { x: Read; y: Read; className: string }) {
  const { low, high, borderlineLow, borderlineHigh } = bandsFor(y.marker_code, y.ref_low, y.ref_high);
  const s = scaleFor([x.value, y.value], low, high, borderlineLow, borderlineHigh);
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - s.min) / (s.max - s.min)) * 100));
  const span = (from: number, to: number) => ({ left: `${from}%`, width: `${to - from}%` });
  const p = pct(x.value);
  const q = pct(y.value);
  const goodFrom = low === null ? 0 : pct(low);
  const goodTo = high === null ? 100 : pct(high);
  return (
    <span className={`relative block h-5 ${className}`} aria-hidden>
      <span className="absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 overflow-hidden rounded-track bg-line">
        {borderlineLow !== null ? <span className="absolute inset-y-0 bg-warn-zone" style={span(pct(borderlineLow), goodFrom)} /> : null}
        {low !== null || high !== null ? <span className="absolute inset-y-0 bg-good-zone" style={span(goodFrom, goodTo)} /> : null}
        {borderlineHigh !== null ? <span className="absolute inset-y-0 bg-warn-zone" style={span(goodTo, pct(borderlineHigh))} /> : null}
      </span>
      <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-ink" style={span(Math.min(p, q), Math.max(p, q))} />
      <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-ink bg-ground" style={{ left: `${p}%` }} />
      <span className={`absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-ground ring-1 ring-line ${DOT[y.status]}`} style={{ left: `${q}%` }} />
    </span>
  );
}

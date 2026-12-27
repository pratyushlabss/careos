"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { fmtDate, rangeText, STATUS_WORDS } from "@/lib/format";
import { withUnit } from "@/lib/insight";
import { bandsFor, fmtValue } from "@/lib/markers";
import type { HistoryPoint, Status } from "@/lib/types";

const DOT: Record<Status, string> = { in_range: "fill-good", borderline: "fill-warn", out_of_range: "fill-bad" };

/** Up to this many results, every point has its value written on it and the scale at the side is not needed. */
const FEW = 8;
const TOP = 28;
const BOTTOM = 30;

const time = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
const monthYear = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

/** The box's width in pixels, kept up to date. Its height is fixed, so nothing below it moves. */
function useWidth() {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [box, width] as const;
}

/** Round numbers inside the scale, about three or four of them. */
function scaleMarks(min: number, max: number): number[] {
  const rough = (max - min) / 4;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = unit * ([1, 2, 5].find((k) => k * unit >= rough) ?? 10);
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v);
  return out;
}

/** Which of these places can carry a label without touching the next one. The newest always does. */
function withRoom(xs: number[], gap: number): boolean[] {
  let next = Infinity;
  return xs.reduceRight<boolean[]>((out, x) => {
    const ok = next - x >= gap;
    if (ok) next = x;
    return [ok, ...out];
  }, []);
}

/**
 * MyCareOS v2 trend chart, drawn as plain SVG: a green normal zone, amber borderline zones, the line in
 * primary, dots by status, values on the points when there are few, change points marked, and a legend in
 * words. The tooltip follows the mouse, a tap, or the arrow keys when the chart has focus, and the same
 * values are always in a table for screen readers.
 */
export function TrendChart({
  code,
  name,
  unit,
  history,
  low,
  high,
  changePoints = [],
  height = 240,
}: {
  code: string;
  name: string;
  unit: string;
  history: HistoryPoint[];
  low: number | null;
  high: number | null;
  changePoints?: string[];
  height?: number;
}) {
  const id = useId();
  const data = useMemo(() => [...history].sort((a, b) => time(a.taken_on) - time(b.taken_on)), [history]);
  const [box, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);

  const values = data.map((d) => d.value);
  // The nearer limit is always in view. The other one only if it leaves the results room to be read.
  const top = Math.max(...values);
  const bottom = Math.min(...values);
  const reach = (l: number) => Math.max(top, l) - Math.min(bottom, l);
  const limits = [low, high].filter((x): x is number => x !== null).sort((a, b) => reach(a) - reach(b));
  const near = limits.slice(0, 1);
  const pts = [...values, ...near, ...limits.slice(1).filter((l) => Math.max(top, l, ...near) - Math.min(bottom, l, ...near) <= 2.5 * (reach(near[0]) || 1))];
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const pad = (hi - lo || Math.abs(hi) * 0.1 || 1) * 0.25;
  const yMin = Math.max(0, lo - pad);
  const yMax = hi + pad;
  const few = data.length <= FEW;
  // The same limits the results are graded with. A zone is drawn, and named below, only where it is in view.
  const { borderlineLow, borderlineHigh } = bandsFor(code, low, high);
  const amber = [
    borderlineLow !== null && low !== null && low > yMin ? { from: Math.max(yMin, borderlineLow), to: low } : null,
    borderlineHigh !== null && high !== null && high < yMax ? { from: high, to: Math.min(yMax, borderlineHigh) } : null,
  ];
  const amberText = [amber[0] ? `down to ${withUnit(code, borderlineLow!, unit)}` : null, amber[1] ? `up to ${withUnit(code, borderlineHigh!, unit)}` : null].filter(Boolean).join(" or ");
  const green = { from: Math.max(yMin, low ?? yMin), to: Math.min(yMax, high ?? yMax) };

  // Places in pixels. The points keep clear of both edges, so the end values and dates are not cut off.
  const left = few ? 0 : 44;
  const floor = height - BOTTOM;
  const inset = few ? 34 : 28;
  const t0 = data.length ? time(data[0].taken_on) : 0;
  const t1 = data.length ? time(data[data.length - 1].taken_on) : 0;
  const px = (iso: string) => (t1 === t0 ? (left + width) / 2 : left + inset + ((time(iso) - t0) / (t1 - t0)) * (width - left - 2 * inset));
  const py = (v: number) => floor - ((v - yMin) / (yMax - yMin)) * (floor - TOP);
  const xs = data.map((d) => px(d.taken_on));
  const widest = Math.max(0, ...values.map((v) => fmtValue(code, v).length));
  const valueShown = withRoom(xs, widest * 9 + 8);
  const dateShown = withRoom(xs, 66);
  const nearest = (e: React.MouseEvent) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setActive(xs.reduce((best, p, i) => (Math.abs(p - x) < Math.abs(xs[best] - x) ? i : best), 0));
  };
  const shown = active !== null ? data[active] : null;

  const onKey = (e: React.KeyboardEvent) => {
    if (!data.length) return;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a === null ? data.length - 1 : Math.min(data.length - 1, a + 1)));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a === null ? data.length - 1 : Math.max(0, a - 1)));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(data.length - 1);
    } else if (e.key === "Escape") {
      setActive(null);
    }
  };

  return (
    <figure className="flex flex-col gap-2">
      <div
        ref={box}
        tabIndex={0}
        role="group"
        aria-roledescription="chart"
        aria-label={`${name} over time. Use the left and right arrow keys to read each result.`}
        aria-describedby={`${id}-table`}
        onKeyDown={onKey}
        onFocus={() => setActive((a) => a ?? data.length - 1)}
        onBlur={() => setActive(null)}
        onPointerMove={nearest}
        onPointerLeave={() => setActive(null)}
        onClick={nearest}
        className="relative w-full rounded-card focus-visible:outline-offset-4"
        style={{ height }}
      >
        {width && data.length ? (
          <svg width={width} height={height} className="block" aria-hidden>
            {amber.map((z, i) => (z ? <rect key={i} x={left} width={width - left} y={py(z.to)} height={py(z.from) - py(z.to)} className="fill-warn-tint" /> : null))}
            {(low !== null || high !== null) && green.to > green.from ? <rect x={left} width={width - left} y={py(green.to)} height={py(green.from) - py(green.to)} className="fill-good-tint" /> : null}
            {few
              ? null
              : scaleMarks(yMin, yMax).map((v) => (
                  <g key={v}>
                    <line x1={left} x2={width} y1={py(v)} y2={py(v)} className="stroke-line" />
                    <text x={left - 8} y={py(v) + 4} textAnchor="end" className="fill-muted text-nav">{fmtValue(code, v)}</text>
                  </g>
                ))}
            <line x1={left} x2={width} y1={floor} y2={floor} className="stroke-muted" />
            {/* From the axis up to the result, so it never runs through the value above the point. */}
            {changePoints.map((d) => {
              const p = data.find((x) => x.taken_on === d);
              return p ? <line key={d} x1={px(d)} x2={px(d)} y1={floor} y2={py(p.value)} className="stroke-warn" strokeDasharray="4 4" /> : null;
            })}
            {shown ? <line x1={px(shown.taken_on)} x2={px(shown.taken_on)} y1={py(shown.value)} y2={floor} className="stroke-muted" strokeDasharray="3 3" /> : null}
            <polyline points={data.map((d, i) => `${xs[i]},${py(d.value)}`).join(" ")} fill="none" strokeWidth={2.5} strokeLinejoin="round" className="stroke-primary" />
            {data.map((d, i) => {
              const y = py(d.value);
              // A low point between two higher ones has its value below, clear of the line.
              const below = values[i - 1] > d.value && values[i + 1] > d.value && y + 30 < floor;
              return (
                <g key={`${d.taken_on}-${i}`}>
                  <circle cx={xs[i]} cy={y} r={i === active ? 8.5 : 6} strokeWidth={2} className={`stroke-ground ${DOT[d.status]}`} />
                  {(few ? valueShown[i] : i === data.length - 1) ? (
                    <text x={xs[i]} y={below ? y + 25 : y - 14} textAnchor="middle" className="fill-ink text-body" fontWeight={700}>{fmtValue(code, d.value)}</text>
                  ) : null}
                  {dateShown[i] ? <text x={xs[i]} y={height - 8} textAnchor="middle" className="fill-muted text-nav">{monthYear(d.taken_on)}</text> : null}
                </g>
              );
            })}
          </svg>
        ) : null}
        {shown ? (
          <div className={`pointer-events-none absolute top-0 animate-rise ${active! * 2 >= data.length && data.length > 1 ? "left-2" : "right-2"} rounded-chip bg-ink px-3 py-2 text-small text-ground`} aria-live="polite">
            <div className="font-semibold">
              {fmtValue(code, shown.value)} {unit}
            </div>
            <div className="opacity-80">
              {fmtDate(shown.taken_on)} · {STATUS_WORDS[shown.status]}
            </div>
          </div>
        ) : null}
      </div>
      {low !== null || high !== null ? (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-small">
          <li className="flex items-center gap-2">
            <span className="size-4 shrink-0 rounded-label border border-good bg-good-tint" aria-hidden />
            Normal: {rangeText(code, low, high, unit)}
          </li>
          {amberText ? (
            <li className="flex items-center gap-2">
              <span className="size-4 shrink-0 rounded-label border border-warn bg-warn-tint" aria-hidden />
              Borderline: {amberText}
            </li>
          ) : null}
          {changePoints.length ? (
            <li className="flex items-center gap-2 text-muted">
              <span className="inline-block h-0 w-5 shrink-0 border-t-2 border-dashed border-warn" aria-hidden />
              Dashed line: the status changed
            </li>
          ) : null}
        </ul>
      ) : null}
      {/* A table ignores a 1 px width, so the box around it does the hiding. */}
      <div className="sr-only">
        <table id={`${id}-table`}>
          <caption>
            {name} results{low !== null || high !== null ? `, normal range ${low ?? "up"} to ${high ?? "above"} ${unit}` : ""}
          </caption>
          <thead>
            <tr>
              <th>Date</th>
              <th>Value</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) => (
              <tr key={`${d.taken_on}-${i}`}>
                <td>{fmtDate(d.taken_on)}</td>
                <td>
                  {fmtValue(code, d.value)} {unit}
                </td>
                <td>{STATUS_WORDS[d.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.length === 1 ? <figcaption className="text-small text-muted">Trends start once a test has three results.</figcaption> : null}
    </figure>
  );
}

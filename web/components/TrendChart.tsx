"use client";

import { useId, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtAxisDate, fmtDate, STATUS_WORDS } from "@/lib/format";
import { fmtValue } from "@/lib/markers";
import type { HistoryPoint, Status } from "@/lib/types";

const DOT_FILL: Record<Status, string> = {
  in_range: "var(--color-primary)",
  borderline: "var(--color-warn)",
  out_of_range: "var(--color-bad)",
};

interface Point extends HistoryPoint {
  t: number;
}

/**
 * Figma trend chart (Trends 3:368, Home desktop 5:339): normal range shaded, line in primary, dots by
 * status, last value labelled, change points marked. The tooltip follows the mouse, a tap, or the
 * arrow keys when the chart has focus, and the same values are always in a table for screen readers.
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
  const data: Point[] = useMemo(() => history.map((h) => ({ ...h, t: new Date(`${h.taken_on}T00:00:00`).getTime() })), [history]);
  const [active, setActive] = useState<number | null>(null);

  const values = data.map((d) => d.value);
  const pts = [...values, low, high].filter((x): x is number => x !== null);
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const pad = (hi - lo || Math.abs(hi) * 0.1 || 1) * 0.25;
  const yMin = Math.max(0, lo - pad);
  const yMax = hi + pad;
  const last = data[data.length - 1];
  // Put the "Normal range" label in the half of the band the line is not in.
  const bandLo = low ?? yMin;
  const bandHi = high ?? yMax;
  const firstHalf = values.slice(0, Math.max(1, Math.ceil(values.length / 2)));
  const lineMid = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
  const labelPos = lineMid < (bandLo + bandHi) / 2 ? "insideTopLeft" : "insideBottomLeft";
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
        tabIndex={0}
        role="group"
        aria-roledescription="chart"
        aria-label={`${name} over time. Use the left and right arrow keys to read each result.`}
        aria-describedby={`${id}-table`}
        onKeyDown={onKey}
        onFocus={() => setActive((a) => a ?? data.length - 1)}
        onBlur={() => setActive(null)}
        className="relative -mx-1 rounded-card focus-visible:outline-offset-4"
        style={{ height }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 28, right: 20, bottom: 4, left: 0 }}
            onMouseMove={(s) => {
              const i = s?.activeTooltipIndex;
              setActive(typeof i === "number" ? i : i != null ? Number(i) : null);
            }}
            onMouseLeave={() => setActive(null)}
            onClick={(s) => {
              const i = s?.activeTooltipIndex;
              if (i != null) setActive(Number(i));
            }}
          >
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            {(low !== null || high !== null) && (
              <ReferenceArea
                y1={low ?? yMin}
                y2={high ?? yMax}
                fill="var(--color-good-tint)"
                fillOpacity={1}
                stroke="none"
                ifOverflow="hidden"
                label={{ value: "Normal range", position: labelPos, fill: "var(--color-good)", fontSize: 14, fontWeight: 500, offset: 10 }}
              />
            )}
            {changePoints.map((d) => (
              <ReferenceLine key={d} x={new Date(`${d}T00:00:00`).getTime()} stroke="var(--color-warn)" strokeDasharray="4 4" strokeOpacity={0.6} />
            ))}
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(t: number) => fmtAxisDate(new Date(t).toISOString().slice(0, 10))}
              tick={{ fill: "var(--color-ink)", fontSize: 12, fontWeight: 500 }}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={28}
            />
            <YAxis
              domain={[yMin, yMax]}
              tickFormatter={(v: number) => fmtValue(code, v)}
              tick={{ fill: "var(--color-ink)", fontSize: 12, fontWeight: 500 }}
              tickLine={false}
              axisLine={false}
              width={44}
              tickCount={4}
            />
            <Tooltip cursor={false} content={() => null} />
            {shown ? <ReferenceLine x={shown.t} stroke="var(--color-muted)" strokeDasharray="3 3" /> : null}
            <Line
              type="linear"
              dataKey="value"
              stroke="var(--color-primary)"
              strokeWidth={2.5}
              isAnimationActive={false}
              activeDot={false}
              dot={(props: { cx?: number; cy?: number; index?: number; payload?: Point }) => {
                const { cx, cy, index, payload } = props;
                if (cx == null || cy == null || !payload) return <g key={`d${index}`} />;
                const on = index === active;
                return (
                  <g key={`d${index}`}>
                    <circle cx={cx} cy={cy} r={on ? 8 : 5.5} fill={DOT_FILL[payload.status]} stroke="var(--color-ground)" strokeWidth={2} />
                    {index === data.length - 1 && active === null ? (
                      <text x={cx} y={cy - 14} textAnchor="end" fill="var(--color-ink)" fontSize={15} fontWeight={600}>
                        {fmtValue(code, payload.value)}
                        {unit === "%" ? "%" : ""}
                      </text>
                    ) : null}
                  </g>
                );
              }}
            />
          </LineChart>
        </ResponsiveContainer>
        {shown ? (
          <div className="pointer-events-none absolute right-2 top-0 animate-rise rounded-chip bg-ink px-3 py-2 text-small text-ground shadow-lg" aria-live="polite">
            <div className="font-semibold">
              {fmtValue(code, shown.value)} {unit}
            </div>
            <div className="opacity-80">
              {fmtDate(shown.taken_on)} · {STATUS_WORDS[shown.status]}
            </div>
          </div>
        ) : null}
      </div>
      <table id={`${id}-table`} className="sr-only">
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
          {data.map((d) => (
            <tr key={d.taken_on}>
              <td>{fmtDate(d.taken_on)}</td>
              <td>
                {fmtValue(code, d.value)} {unit}
              </td>
              <td>{STATUS_WORDS[d.status]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {last && data.length < 2 ? <figcaption className="text-small text-muted">Trends start once a test has three results.</figcaption> : null}
    </figure>
  );
}

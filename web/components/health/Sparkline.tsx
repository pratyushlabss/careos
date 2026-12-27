import type { Status } from "@/lib/types";

const DOT: Record<Status, string> = { in_range: "fill-good", borderline: "fill-warn", out_of_range: "fill-bad" };
const W = 90;
const H = 36;
/** More points than this are too close together to read at this size. */
const MAX = 8;

/** The limit that matters for the latest value: the one it has passed, or else the nearer one. */
function limitFor(value: number, low: number | null, high: number | null): number | null {
  if (low === null || high === null) return low ?? high;
  if (value < low) return low;
  if (value > high) return high;
  return value - low < high - value ? low : high;
}

/**
 * v2 `spark`: a small line of past values, the limit dashed, the latest value as a dot in its status
 * colour. Decorative: the row beside it always says the value, status and change in words.
 */
export function Sparkline({ values, low, high, status, className = "" }: { values: number[]; low: number | null; high: number | null; status: Status; className?: string }) {
  const v = values.slice(-MAX);
  if (v.length < 2) return null;
  const last = v[v.length - 1];
  const limit = limitFor(last, low, high);
  const all = limit === null ? v : [...v, limit];
  const min = Math.min(...all);
  const span = Math.max(...all) - min;
  const x = (i: number) => 5 + (i * (W - 10)) / (v.length - 1);
  const y = (n: number) => (span ? H - 6 - ((n - min) / span) * (H - 12) : H / 2);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`h-auto w-[90px] shrink-0 ${className}`} fill="none" aria-hidden focusable="false">
      {limit === null ? null : <line x1="0" x2={W} y1={y(limit)} y2={y(limit)} className="stroke-good" strokeWidth="1.5" strokeDasharray="4 3" />}
      <polyline points={v.map((n, i) => `${x(i)},${y(n)}`).join(" ")} className="stroke-primary" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(v.length - 1)} cy={y(last)} r="4.5" className={DOT[status]} />
    </svg>
  );
}

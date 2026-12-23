import { bandsFor, fmtValue } from "@/lib/markers";
import { rangeText, STATUS_WORDS } from "@/lib/format";
import type { Status } from "@/lib/types";

const DOT: Record<Status, string> = { in_range: "bg-good", borderline: "bg-warn", out_of_range: "bg-bad" };

export interface Scale {
  min: number;
  max: number;
}

/**
 * The domain the bar covers: every number that matters (value, limits, borderline limits) plus room
 * either side, so the normal zone sits near the middle and the dot is never on the edge.
 */
export function scaleFor(values: number[], low: number | null, high: number | null, bLow: number | null, bHigh: number | null): Scale {
  const pts = [...values, low, high, bLow, bHigh].filter((x): x is number => x !== null && Number.isFinite(x));
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const span = hi - lo || Math.abs(hi) * 0.2 || 1;
  const pad = span * 0.45;
  const allPositive = pts.every((x) => x >= 0);
  const min = allPositive ? Math.max(0, lo - pad) : lo - pad;
  return { min, max: hi + pad };
}

/**
 * Figma Range bar (2:246), the signature element. The green normal zone, amber borderline zones and
 * the dot are all placed from the real numbers: ref_low / ref_high from the result, borderline limits
 * from lib/markers.ts (the same rules the backend grades with). Announced to screen readers as one
 * sentence with value, range and status.
 */
export function RangeBar({
  code,
  name,
  value,
  unit,
  low,
  high,
  status,
  className = "",
}: {
  code: string | null;
  name: string;
  value: number;
  unit: string | null;
  low: number | null;
  high: number | null;
  status: Status;
  className?: string;
}) {
  const b = bandsFor(code, low, high);
  const s = scaleFor([value], low, high, b.borderlineLow, b.borderlineHigh);
  const pct = (x: number) => Math.max(0, Math.min(100, ((x - s.min) / (s.max - s.min)) * 100));
  const goodFrom = low === null ? 0 : pct(low);
  const goodTo = high === null ? 100 : pct(high);
  const dot = pct(value);
  const label = `${name} ${fmtValue(code, value)}${unit ? ` ${unit}` : ""}. Usual range ${rangeText(code, low, high, unit)}. ${STATUS_WORDS[status]}.`;

  return (
    <div className={`relative h-5 w-full ${className}`} role="img" aria-label={label}>
      <div className="absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 overflow-hidden rounded-track bg-line">
        {b.borderlineLow !== null && low !== null && (
          <div className="absolute inset-y-0 bg-warn-zone" style={{ left: `${pct(b.borderlineLow)}%`, width: `${goodFrom - pct(b.borderlineLow)}%` }} />
        )}
        <div className="absolute inset-y-0 bg-good-zone" style={{ left: `${goodFrom}%`, width: `${goodTo - goodFrom}%` }} />
        {b.borderlineHigh !== null && high !== null && (
          <div className="absolute inset-y-0 bg-warn-zone" style={{ left: `${goodTo}%`, width: `${pct(b.borderlineHigh) - goodTo}%` }} />
        )}
      </div>
      <span
        className={`absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-ground shadow-[0_0_0_1px_var(--color-line)] transition-[left] duration-500 ease-out ${DOT[status]}`}
        style={{ left: `${dot}%` }}
      />
    </div>
  );
}

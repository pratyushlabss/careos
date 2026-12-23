import { changeNote, fmtMonthShort, fmtMonthYear, rangeText } from "./format";
import { fmtValue } from "./markers";
import type { MarkerSummary } from "./types";

const SEVERITY = { out_of_range: 0, borderline: 1, in_range: 2 } as const;

/** Most worth showing first: out of range, then borderline, then most movement. */
export function featured(markers: MarkerSummary[]): MarkerSummary | null {
  const withHistory = markers.filter((m) => m.history.length >= 2);
  const pool = withHistory.length ? withHistory : markers;
  return (
    [...pool].sort(
      (a, b) =>
        SEVERITY[a.latest.status] - SEVERITY[b.latest.status] ||
        Number(b.trend.change_points.length > 0) - Number(a.trend.change_points.length > 0) ||
        b.history.length - a.history.length,
    )[0] ?? null
  );
}

/** "HbA1c passed the normal range in June", "Rising since December 2025", "Haemoglobin is stable" */
export function headline(m: MarkerSummary): string {
  const cps = m.trend.change_points;
  const lastCp = cps[cps.length - 1];
  if (lastCp && m.latest.status !== "in_range") {
    const above = m.latest.ref_high !== null && m.latest.value > m.latest.ref_high;
    return `${m.name} ${above ? "passed" : "dropped below"} the normal range in ${fmtMonthShort(lastCp)}`;
  }
  if (lastCp && m.latest.status === "in_range") return `${m.name} came back into range in ${fmtMonthShort(lastCp)}`;
  if (m.trend.direction === "rising") return `${m.name} is rising`;
  if (m.trend.direction === "falling") return `${m.name} is falling`;
  if (m.trend.direction === "stable") return `${m.name} is steady`;
  return `${m.name} so far`;
}

/** Short trend title for the Trends screen, e.g. "Rising since December 2025", from the latest run of results. */
export function trendTitle(m: MarkerSummary): string {
  const h = m.history;
  if (h.length < 3) return h.length === 1 ? "One result so far" : "Two results so far";
  const n = h.length - 1;
  const dir = Math.sign(h[n].value - h[n - 1].value);
  if (dir === 0 && m.trend.direction === "stable") return "Steady over time";
  // Walk back while each step keeps the same direction (flat steps allowed).
  let i = n;
  while (i > 0 && Math.sign(h[i].value - h[i - 1].value) !== -dir) i--;
  if (dir !== 0 && n - i >= 2) return `${dir > 0 ? "Rising" : "Falling"} since ${fmtMonthYear(h[i].taken_on)}`;
  if (m.trend.direction === "rising" || m.trend.direction === "falling") return `${m.trend.direction === "rising" ? "Rising" : "Falling"} over time`;
  return "Steady over time";
}

/** "HbA1c went from 5.6% to 6.2% in a year and passed the normal range in June." */
export function summaryLine(m: MarkerSummary): string {
  const h = m.history;
  const unit = m.latest.unit === "%" ? "%" : ` ${m.latest.unit}`;
  const last = h[h.length - 1];
  if (h.length < 2) return `${m.name} was ${fmtValue(m.code, last.value)}${unit}. Usual range ${rangeText(m.code, m.latest.ref_low, m.latest.ref_high, m.latest.unit)}.`;
  const yearAgo = new Date(`${last.taken_on}T00:00:00`);
  yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  const from = [...h].reverse().find((p) => new Date(`${p.taken_on}T00:00:00`) <= yearAgo) ?? h[0];
  const months = Math.round((new Date(last.taken_on).getTime() - new Date(from.taken_on).getTime()) / 2.63e9);
  const span = months >= 11 && months <= 13 ? "a year" : months >= 22 && months <= 26 ? "two years" : months >= 18 ? `${Math.round(months / 12)} years` : `${months} months`;
  const move = `${m.name} went from ${fmtValue(m.code, from.value)}${unit} to ${fmtValue(m.code, last.value)}${unit} in ${span}`;
  const cps = m.trend.change_points;
  if (cps.length && m.latest.status !== "in_range") {
    const above = m.latest.ref_high !== null && m.latest.value > m.latest.ref_high;
    return `${move} and ${above ? "passed" : "dropped below"} the normal range in ${fmtMonthShort(cps[cps.length - 1])}.`;
  }
  return `${move}.`;
}

/** The note under a marker row: lab range when out of range, otherwise the change since last time. */
export function rowNote(m: MarkerSummary): string {
  if (m.latest.status === "out_of_range") return `Lab range ${rangeText(m.code, m.latest.ref_low, m.latest.ref_high)}`;
  return changeNote(m.code, m.history);
}

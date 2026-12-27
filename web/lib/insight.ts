import { scaleFor } from "@/components/health/RangeBar";
import type { BodyRow } from "@/lib/three/v2/body";
import type { LayerTest } from "@/lib/three/v2/layers";
import type { ScanRow } from "@/lib/three/v2/scan";
import { changeNote, fmtMonthShort, fmtMonthYear, rangeText } from "./format";
import { bandsFor, capFor, fmtValue } from "./markers";
import type { MarkerSummary, Status } from "./types";

const WORST = { out_of_range: 0, borderline: 1, in_range: 2 } as const;

/** Most worth showing first: out of range, then borderline, then most movement. */
export function featured(markers: MarkerSummary[]): MarkerSummary | null {
  const withHistory = markers.filter((m) => m.history.length >= 2);
  const pool = withHistory.length ? withHistory : markers;
  return (
    [...pool].sort(
      (a, b) =>
        WORST[a.latest.status] - WORST[b.latest.status] ||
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

/** Out of range first, then borderline, then in range; the API's order is kept inside each group. */
export function worstFirst(markers: MarkerSummary[]): MarkerSummary[] {
  return [...markers].sort((a, b) => WORST[a.latest.status] - WORST[b.latest.status]);
}

/* ---------- MyCareOS v2: the three-part summary, the written rule, and the numbers the 3D scenes need ---------- */

const unitText = (unit: string) => (unit === "%" ? "%" : ` ${unit}`);
export const withUnit = (code: string, v: number, unit: string) => `${fmtValue(code, v)}${unitText(unit)}`;

/** "haemoglobin", but "HbA1c", "LDL" and "vitamin D" keep their capitals. */
export const inText = (name: string) => (/^[A-Z][a-z]/.test(name) && !/^Hb/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);

export const listWords = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

/** The written limit that gave a result its status: "Above 5.6%, up to 6.4%", "Below 12.0 g/dL". */
export function ruleText(code: string, value: number, low: number | null, high: number | null, unit: string): string {
  const b = bandsFor(code, low, high);
  const show = (v: number) => withUnit(code, v, unit);
  if (high !== null && value > high) return b.borderlineHigh !== null && value <= b.borderlineHigh ? `Above ${show(high)}, up to ${show(b.borderlineHigh)}` : `Above ${show(b.borderlineHigh ?? high)}`;
  if (low !== null && value < low) return b.borderlineLow !== null && value >= b.borderlineLow ? `Below ${show(low)}, down to ${show(b.borderlineLow)}` : `Below ${show(low)}`;
  if (low === null && high === null) return "No written limit for this test";
  return `Normal is ${rangeText(code, low, high, unit)}`;
}

const isLow = (m: MarkerSummary) => m.latest.ref_low !== null && m.latest.value < m.latest.ref_low;

export interface Summary3 {
  attention: { title: string; text: string; status: Status };
  changed: { title: string; text: string; marker: MarkerSummary | null };
  next: { title: string; text: string; share: boolean };
}

/** What needs attention, what changed, and what to do next. Built from the written limits, never from an AI model. */
export function summary3(markers: MarkerSummary[]): Summary3 {
  const flagged = worstFirst(markers).filter((m) => m.latest.status !== "in_range");
  const worst = flagged.filter((m) => m.latest.status === flagged[0]?.latest.status);
  const say = (list: MarkerSummary[], word: string) => (list.length ? `${listWords(list.map((m) => inText(m.name)))} ${list.length > 1 ? "are" : "is"} ${word}` : "");
  const line = worst.length > 3 ? `${worst.length} results need attention` : [say(worst.filter(isLow), "low"), say(worst.filter((m) => !isLow(m)), "high")].filter(Boolean).join(" and ");
  const moving = worstFirst(markers).filter((m) => m.trend.direction === "rising" || m.trend.direction === "falling");
  const mover = moving.find((m) => !worst.includes(m)) ?? moving[0] ?? null;
  const h = mover?.history ?? [];
  const prev = h[h.length - 2];
  return {
    attention: flagged.length
      ? {
          title: line.replace(/^./, (c) => c.toUpperCase()),
          text: worst.slice(0, 3).map((m) => `${m.name} is ${withUnit(m.code, m.latest.value, m.latest.unit)}. Normal is ${rangeText(m.code, m.latest.ref_low, m.latest.ref_high, m.latest.unit)}.`).join(" "),
          status: worst[0].latest.status,
        }
      : { title: "Nothing right now", text: "Every latest result is in range.", status: "in_range" },
    changed: mover && prev
      ? { title: `${mover.name} is ${mover.trend.direction}`, text: `${withUnit(mover.code, prev.value, mover.latest.unit)} in ${fmtMonthShort(prev.taken_on)}, ${withUnit(mover.code, mover.latest.value, mover.latest.unit)} now.`, marker: mover }
      : { title: "No clear change yet", text: markers.some((m) => m.history.length >= 3) ? "Your results are holding steady." : "A trend needs three results of the same test.", marker: null },
    next: flagged.length
      ? { title: `Contact your doctor about ${flagged.length === 1 ? inText(flagged[0].name) : flagged.length === 2 ? "both" : `these ${flagged.length}`}`, text: "Bring one page with every result.", share: true }
      : { title: "Keep adding new reports", text: "The next one shows what has changed.", share: false },
  };
}

const SHORT: Record<Status, "in" | "bo" | "out"> = { in_range: "in", borderline: "bo", out_of_range: "out" };
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

function place(code: string, value: number, low: number | null, high: number | null) {
  const b = bandsFor(code, low, high);
  const s = scaleFor([value], low, high, b.borderlineLow, b.borderlineHigh);
  return { b, at: (x: number) => clamp01((x - s.min) / (s.max - s.min)) };
}

/** Where a result sits on its strip in the body scene: the same scale as the range bar in the list. */
export function bodyRow(m: MarkerSummary): BodyRow {
  const { value, ref_low: low, ref_high: high, status } = m.latest;
  const { b, at } = place(m.code, value, low, high);
  return { name: m.name.replace(/ cholesterol$/, "").replace(/^Thyroid test \((.+)\)$/, "$1"), area: m.area, status: SHORT[status], at: at(value), from: low === null ? 0 : at(low), to: high === null ? 1 : at(high), edge: high !== null && b.borderlineHigh !== null ? at(b.borderlineHigh) : 0 };
}

/** How close a value is to its limit: 1 is the limit, above 1 is outside normal, for high and low limits alike. */
export function closeness(value: number, low: number | null, high: number | null): number {
  if (low !== null && high !== null) return Math.max(0.08, Math.min(1.9, Math.abs(value - (low + high) / 2) / ((high - low) / 2)));
  if (high !== null) return Math.max(0.08, Math.min(1.9, value / high));
  if (low !== null) return Math.max(0.08, Math.min(1.9, low / Math.max(value, 1e-6)));
  return 0.5;
}

export const LAYER_COLOURS = ["#7a55b8", "#c98a12", "#a8437a", "#5670b5"];

/** Up to four tests that share their last three or four dates, the ones needing attention first. */
export function layerTests(markers: MarkerSummary[]): { dates: string[]; tests: LayerTest[] } {
  const usable = worstFirst(markers).filter((m) => m.history.length >= 3 && (m.latest.ref_low !== null || m.latest.ref_high !== null));
  let best: { dates: string[]; list: MarkerSummary[] } = { dates: [], list: [] };
  for (const n of [4, 3]) {
    for (const m of usable) {
      if (m.history.length < n) continue;
      const dates = m.history.slice(-n).map((h) => h.taken_on);
      const list = usable.filter((x) => dates.every((d) => x.history.some((h) => h.taken_on === d)));
      // The newest shared dates win; between equal dates, the set with more tests.
      const newer = dates[n - 1].localeCompare(best.dates[best.dates.length - 1] ?? "");
      if (list.length >= 2 && (newer > 0 || (newer === 0 && list.length > best.list.length))) best = { dates, list };
    }
    if (best.list.length >= 2) break;
  }
  return {
    dates: best.dates,
    tests: best.list.slice(0, 4).map((m, i) => ({ key: m.code, name: m.name, color: LAYER_COLOURS[i], rel: best.dates.map((d) => closeness(m.history.find((h) => h.taken_on === d)!.value, m.latest.ref_low, m.latest.ref_high)) })),
  };
}

const CAP = { lavender: "purple", gold: "gold", grey: "grey" } as const;

/** A row of a report being read, as a tube. Without a usual range the tube is half full. */
export function scanRow(r: { name: string; text: string; code: string | null; area?: string | null; value: number | null; low: number | null; high: number | null }): ScanRow {
  const cap = CAP[capFor(r.code, r.area)];
  if (r.value === null || (r.low === null && r.high === null)) return { name: r.name, text: r.text, level: 0.5, limit: 0.75, cap };
  const { at } = place(r.code ?? "", r.value, r.low, r.high);
  return { name: r.name, text: r.text, level: at(r.value), limit: at(r.high ?? r.low!), cap };
}

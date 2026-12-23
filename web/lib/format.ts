import { fmtValue } from "./markers";
import type { Status } from "./types";

function toDate(iso: string): Date {
  return new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
}

/** 15 Dec 2026 */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "No date";
  return toDate(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** 15 December 2026 */
export function fmtDateLong(iso: string | null | undefined): string {
  if (!iso) return "No date";
  return toDate(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** 15 Dec */
export function fmtDayMonth(iso: string): string {
  return toDate(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** December 2026 */
export function fmtMonthYear(iso: string): string {
  return toDate(iso).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/** June, or June 2025 when not this year */
export function fmtMonthShort(iso: string, ref = new Date()): string {
  const d = toDate(iso);
  return d.toLocaleDateString("en-GB", d.getFullYear() === ref.getFullYear() ? { month: "long" } : { month: "long", year: "numeric" });
}

/** Dec 26 (chart axis) */
export function fmtAxisDate(iso: string): string {
  const d = toDate(iso);
  return `${d.toLocaleDateString("en-GB", { month: "short" })} ${String(d.getFullYear()).slice(2)}`;
}

export function fmtTime(iso: string): string {
  return toDate(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" });
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function rangeText(code: string | null | undefined, low: number | null, high: number | null, unit?: string | null): string {
  const u = unit ? ` ${unit}` : "";
  if (low !== null && high !== null) return `${fmtValue(code, low)} to ${fmtValue(code, high)}${u}`;
  if (high !== null) return `${fmtValue(code, high)}${u} or lower`;
  if (low !== null) return `${fmtValue(code, low)}${u} or higher`;
  return "No usual range";
}

export const STATUS_WORDS: Record<Status, string> = {
  in_range: "In range",
  borderline: "Borderline",
  out_of_range: "Out of range",
};

/** "Up 0.3 since June", "Down 9 since June", "Little change", "First result" */
export function changeNote(code: string, history: { taken_on: string; value: number }[], minChange = 0): string {
  if (history.length < 2) return "First result";
  const last = history[history.length - 1];
  const prev = history[history.length - 2];
  const diff = last.value - prev.value;
  if (Math.abs(diff) < Math.max(minChange / 2, 1e-9) || fmtValue(code, Math.abs(diff)) === fmtValue(code, 0)) return "Little change";
  return `${diff > 0 ? "Up" : "Down"} ${fmtValue(code, Math.abs(diff))} since ${fmtMonthShort(prev.taken_on)}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function firstName(name: string): string {
  return name.replace(/\s*\(sample\)\s*/i, "").split(" ")[0] || name;
}

export function cleanName(name: string): string {
  return name.replace(/\s*\(sample\)\s*/i, "").trim();
}

/** The date `days` from today, as "27 Dec 2026". */
export function daysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return fmtDate(d.toISOString());
}

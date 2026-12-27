import type { S, Today } from "@/lib/care";
import { closeness } from "@/lib/insight";
import { fmtValue } from "@/lib/markers";
import type { MarkerSummary, Medicine } from "@/lib/types";

const outside = (v: number, low: number | null, high: number | null) => (high !== null && v > high ? v - high : low !== null && v < low ? low - v : 0);

/** True when the last value is closer to a limit than the one before it, or further past it. */
function movedCloser(m: MarkerSummary, before: number, now: number): boolean {
  const { ref_low: low, ref_high: high } = m.latest;
  if ((low === null && high === null) || fmtValue(m.code, before) === fmtValue(m.code, now)) return false;
  // Outside the range, compare the distance itself: `closeness` stops counting far from the limit.
  const a = outside(before, low, high);
  const b = outside(now, low, high);
  return a || b ? b > a : closeness(now, low, high) > closeness(before, low, high);
}

export interface SincePrevious {
  /** Date of the report the newest one is compared with. */
  since: string;
  closer: number;
  total: number;
}

/** The newest report against the one before it, for the tests that are in both. Null when nothing can be compared. */
export function sincePrevious(markers: MarkerSummary[]): SincePrevious | null {
  const newest = markers.reduce((d, m) => (m.latest.taken_on > d ? m.latest.taken_on : d), "");
  const pairs = markers.filter((m) => m.history.length >= 2 && m.latest.taken_on === newest).map((m) => ({ m, before: m.history[m.history.length - 2], now: m.history[m.history.length - 1] }));
  if (!pairs.length) return null;
  const since = pairs.reduce((d, p) => (p.before.taken_on > d ? p.before.taken_on : d), "");
  const both = pairs.filter((p) => p.before.taken_on === since);
  return { since, closer: both.filter((p) => movedCloser(p.m, p.before.value, p.now.value)).length, total: both.length };
}

/** The daily medicine to show: the one missed most often over the last 7 days. Today is left out so the tile does not swap medicines when a dose is ticked. */
export function dailyMedicine(medicines: Medicine[]): Medicine | null {
  const daily = medicines.filter((m) => m.active && m.adherence_7d.expected > 0 && !/week|month|when needed|as needed/i.test(m.schedule ?? ""));
  const share = (m: Medicine) => (m.adherence_7d.taken - Number(m.taken_today)) / m.adherence_7d.expected;
  return [...daily].sort((a, b) => share(a) - share(b))[0] ?? null;
}

export interface NextStep {
  tone: "warn" | "tint" | "good";
  title: string;
  text: string;
  href?: string;
  link?: string;
  /** The "Coming up" item this repeats, so the list can leave it out. */
  id?: string | null;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const COMING: Record<Today["coming_up"][number]["kind"], { href: string; link: string }> = {
  visit: { href: "/visit/", link: "Open visit notes" },
  reminder: { href: "/check-ups/", link: "Open check-ups" },
  check_up: { href: "/check-ups/", link: "Open check-ups" },
  emergency_card: { href: "/emergency-card/", link: "Open the card" },
};

/** What the alert at the top of Today already covers: the visit its button opens, when one is booked. */
export const alertVisit = (today: Today) => (today.top_alert && today.top_alert.level !== "urgent" ? today.coming_up.find((c) => c.kind === "visit") : undefined);

/**
 * The one thing to do next, never the alert again: what is overdue, then a visit to talk about the alert,
 * then the soonest date.
 */
export function nextStep(today: Today, checkUps: S["CheckUpsOut"]): NextStep {
  const checks = { href: "/check-ups/", link: "Open check-ups" };
  const alert = today.top_alert;
  const said = (title: string) => alert?.rule === "reminder_overdue" && alert.title.startsWith(title);
  const overdue = checkUps.due_now.filter((c) => c.due_on && c.due_on < today.date && !said(c.title)).sort((a, b) => a.due_on!.localeCompare(b.due_on!))[0];
  if (overdue) {
    const n = daysBetween(overdue.due_on!, today.date);
    return { tone: "warn", title: overdue.title, text: `${n} ${n === 1 ? "day" : "days"} overdue`, id: overdue.id, ...checks };
  }
  if (alert && alert.level !== "urgent" && alert.rule !== "reminder_overdue" && !today.coming_up.some((c) => c.kind === "visit"))
    return { tone: "tint", title: "Add a doctor visit", text: "To talk about the alert above", href: "/visit/", link: "Add a visit" };

  const due = checkUps.due_now.find((c) => !said(c.title));
  if (due) return { tone: "tint", title: due.title, text: "Due now", id: due.id, ...checks };
  const soon = today.coming_up.find((c) => c !== alertVisit(today));
  if (soon) return { tone: "tint", title: soon.title, text: soon.subtitle ?? "", id: soon.id, ...COMING[soon.kind] };
  if (alert) return { tone: "tint", title: "Nothing else is due", text: "Start with the alert above" };
  return { tone: "good", title: "Nothing is due", text: "Visits and reminders you add will show here" };
}

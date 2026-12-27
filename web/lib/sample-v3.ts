/**
 * Sample-data answers for the version 3 routes (lib/care.ts). The starting data was captured from the
 * backend's own demo (backend/app/seed.py, made-up people) and its dates are moved to today. Changes
 * last until the page is reloaded. Loaded only in sample mode.
 */
import { ApiError } from "./api";
import type { EmergencyCard, Goal, Log, Recovery, S, Symptom, Today, Visit, VisitPrep, VitalV3, BpWeek } from "./care";
import raw from "./sample-v3-data.json";

interface Person {
  today: Today;
  "daily-logs": Log[];
  vitals: VitalV3[];
  "vitals/bp-week": BpWeek;
  symptoms: Symptom[];
  "workouts/week": S["ActivityOut"];
  readiness: S["ReadinessOut"];
  "workouts/plan": S["WorkoutPlanOut"];
  goals: S["GoalsOut"];
  "recovery-plans": Recovery[];
  "check-ups": S["CheckUpsOut"];
  visits: Visit[];
  "emergency-card": EmergencyCard;
  patterns: S["PatternsOut"];
  "sunday-review": S["SundayReviewOut"];
  prep: VisitPrep | null;
  explained: S["ExplainedOut"][];
}

const DAY = 864e5;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const localIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 10);
const longDate = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;

/** Moves every date in the captured text, "2026-12-31" and "Thursday 31 December" alike, by the same days. */
function shift(text: string, days: number, year: number): string {
  return text
    .replace(/\b(20\d\d-\d\d-\d\d)(?=T|"|\b)/g, (d) => iso(new Date(Date.parse(d) + days * DAY)))
    .replace(new RegExp(`(?:(\\w+day) )?\\b(\\d{1,2}) (${MONTHS.join("|")})(?: (20\\d\\d))?`, "g"), (_m, weekday, day, month, y) => {
      const d = new Date(Date.UTC(y ? +y : year, MONTHS.indexOf(month), +day) + days * DAY);
      const name = weekday ? `${d.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })} ` : "";
      return `${name}${longDate(d)}${y ? ` ${d.getUTCFullYear()}` : ""}`;
    });
}

let people: Record<string, Person> | null = null;
let seq = 0;
const id = (k: string) => `${k}-${++seq}`;

function load(): Record<string, Person> {
  if (people) return people;
  const today = localIso();
  const days = Math.round((Date.parse(today) - Date.parse(raw.captured)) / DAY);
  const data = JSON.parse(shift(JSON.stringify(raw.people), days, +raw.captured.slice(0, 4))) as Record<string, Person>;
  const now = (new Date().getDay() + 6) % 7;
  const hour = new Date().getHours();
  for (const x of Object.values(data)) {
    const t = x.today;
    t.greeting = t.greeting.replace(/^Good \w+/, hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");
    // The captured week started on a Monday; lay the same kind of days over the real week.
    const total = t.week[0].total;
    t.week = WEEK.map((weekday, i) => ({
      date: iso(new Date(Date.parse(today) + (i - now) * DAY)),
      weekday,
      total,
      is_today: i === now,
      done: i > now || !t.week_done ? 0 : i === now ? t.steps.filter((s) => s.done).length : [3, 4, 4, 3, 2, 3, 4][i],
    }));
    recount(t);
    for (const g of x.goals.goals) g.week = g.week && g.week.map((on, i) => on && i <= now);
  }
  people = data;
  return data;
}

function recount(t: Today) {
  const day = t.week.find((d) => d.is_today);
  if (day) day.done = t.steps.filter((s) => s.done).length;
  const upTo = t.week.findIndex((d) => d.is_today) + 1;
  t.week_done = t.week.reduce((n, d) => n + d.done, 0);
  t.week_total = t.week.slice(0, upTo).reduce((n, d) => n + d.total, 0);
  t.week_text = `You logged ${t.week_done} of ${t.week_total} things this week`;
}

function mark(x: Person, step: Today["steps"][number]["key"], task?: (t: Today["tasks"][number]) => boolean) {
  x.today.steps.forEach((s) => s.key === step && (s.done = true));
  if (task) x.today.tasks.forEach((t) => task(t) && (t.done = true));
  recount(x.today);
}

/** Someone added in sample mode starts with nothing logged. */
function blank(): Person {
  const x = structuredClone(load().asha);
  x.today = { ...x.today, greeting: "Hello", tasks: x.today.tasks.filter((t) => t.kind === "check_in").map((t) => ({ ...t, done: false })), coming_up: [], top_alert: null, steps: x.today.steps.map((s) => ({ ...s, done: false })), week: x.today.week.map((d) => ({ ...d, done: 0 })) };
  recount(x.today);
  Object.assign(x, { "daily-logs": [], vitals: [], symptoms: [], "recovery-plans": [], visits: [], prep: null, explained: [] });
  x["vitals/bp-week"] = { ...x["vitals/bp-week"], started: false, start: null, day: 1, days: x["vitals/bp-week"].days.map((d) => ({ ...d, morning: 0, evening: 0 })), readings: [], average: null, ready_on: null, readings_after_day1: 0, needed: 12, text: "Your first reading starts the week." };
  x.goals = { ...x.goals, goals: [], active_count: 0 };
  x["check-ups"] = { ...x["check-ups"], due_now: [], done: [], upcoming: [] };
  x.patterns = { ...x.patterns, patterns: [], logged_days: 0, locked_text: "Log 14 more days to see your first pattern." };
  x["emergency-card"] = { ...x["emergency-card"], exists: false, blood_group: null, allergies: null, conditions: null, medicines: null, medicines_suggestion: null, contacts: [], notes: null, reviewed_at: null, review: null };
  return x;
}

const notFound = () => new ApiError(404, "We could not find that in the sample data. Reload the page to start again.");
function find<T extends { id: string | null }>(list: T[], key: string): T {
  const x = list.find((i) => i.id === key);
  if (!x) throw notFound();
  return x;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- request bodies are typed where they are built, in lib/care.ts */
export async function sampleV3(method: string, path: string, body?: any): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 200));
  const [clean] = path.split("?");
  const [, , pid, ...rest] = clean.split("/").map(decodeURIComponent);
  const all = load();
  const x = (all[pid] ??= blank());
  const route = rest.join("/");
  const out = handle(x, method, route, rest, body ?? {});
  return structuredClone(out);
}

function handle(x: Person, method: string, route: string, rest: string[], b: any): unknown {
  const today = localIso();
  if (method === "GET") {
    if (rest[0] === "reports") return x.explained[Math.max(0, sampleReportIndex(rest[1]))] ?? x.explained[0] ?? fail(409, "Confirm this report first.");
    if (rest[0] === "visits" && rest[2] === "prep") return x.prep && x.prep.visit.id === rest[1] ? { ...x.prep, visit: find(x.visits, rest[1]) } : fail(404, "Add a visit first.");
    const got = x[route as keyof Person];
    if (got === undefined) throw notFound();
    return got;
  }
  const log = () => {
    let l = x["daily-logs"].find((d) => d.date === today);
    if (!l) x["daily-logs"].unshift((l = { ...blankLog, id: id("log"), date: today }));
    return l;
  };
  switch (rest[0]) {
    case "check-in":
      Object.assign(log(), { sleep_quality: b.sleep_quality ?? null, energy: b.energy ?? null, soreness: b.soreness ?? null, checked_in: true });
      mark(x, "check_in", (t) => t.kind === "check_in");
      return { saved: true, urgent: null, log: log() };
    case "daily-logs": {
      const { client_id: _c, ...fields } = b;
      void _c;
      Object.assign(log(), fields);
      if (fields.sleep_hours !== undefined) mark(x, "sleep");
      if (fields.steps !== undefined) mark(x, "movement");
      return log();
    }
    case "vitals": {
      const v = { ...blankVital, ...b, id: id("vital") } as VitalV3;
      const high = (v.systolic ?? 0) >= 180 || (v.diastolic ?? 0) >= 120;
      if (high) v.urgent = { title: "This reading is very high", text: "Rest for 5 minutes and measure again. If it is still this high, or you feel unwell, call 112 (India) or 000 (Australia).", rule: x.goals.rule };
      else if (v.spo2 !== null && v.spo2 < 90) v.urgent = { title: `Oxygen level ${v.spo2}% is low`, text: `An oxygen level of ${v.spo2}% is low. Check the reading again while resting. If you feel unwell, call 112 (India) or 000 (Australia).`, rule: x.goals.rule };
      x.vitals.unshift(v);
      const w = x["vitals/bp-week"];
      if (b.bp_session) {
        w.started = true;
        w.start ??= today;
        const d = w.days[w.day - 1];
        d[b.bp_session as "morning" | "evening"]++;
        w.readings.push(v);
        if (w.day > 1) w.readings_after_day1++;
        w.needed = Math.max(0, 12 - w.readings_after_day1);
        w.text = w.needed ? `${w.readings_after_day1} readings after day 1 so far. The average needs at least 12, so ${w.needed} more.` : "You have enough readings for a fair average.";
        if (!w.needed) {
          const later = w.readings.slice(-w.readings_after_day1);
          const mean = (k: "systolic" | "diastolic") => Math.round(later.reduce((n, r) => n + (r[k] ?? 0), 0) / later.length);
          w.average = { systolic: mean("systolic"), diastolic: mean("diastolic"), readings: later.length };
        }
      }
      return v;
    }
    case "symptoms": {
      if (method === "PATCH") return Object.assign(find(x.symptoms, rest[1]), b);
      const s = { id: id("sym"), client_id: b.client_id, description: b.description, severity: b.severity, started_label: b.started, started_on: today, ended_on: null, add_to_visit: Boolean(b.add_to_visit), created_at: new Date().toISOString(), notice: null } as Symptom;
      if (/chest pain|can.?t breathe|faint/i.test(b.description)) return { saved: false, urgent: { kind: "emergency", title: "Call 112", text: "This could be an emergency.", call_now_for: "", matched: [], calls: [], rule: x.goals.rule }, symptom: null };
      x.symptoms.unshift(s);
      return { saved: true, urgent: null, symptom: s };
    }
    case "workouts":
      mark(x, "movement", (t) => t.kind === "workout");
      if (b.intensity !== "light") x["workouts/week"].counted_minutes += b.intensity === "vigorous" ? b.minutes * 2 : b.minutes;
      if (b.kind === "strength") x["workouts/week"].strength_days++;
      x["workouts/week"].text = `${x["workouts/week"].counted_minutes} of ${x["workouts/week"].target_minutes} minutes this week`;
      return { id: id("workout"), date: today, source: "manual", effort: null, notes: null, ...b, sets: [] };
    case "goals": {
      if (method === "PATCH") Object.assign(find(x.goals.goals, rest[1]), b);
      else {
        if (x.goals.active_count >= 3) fail(409, "You have 3 active goals. Stop one before adding another.");
        x.goals.goals.push({ id: id("goal"), title: b.title, kind: b.kind, target: b.target ?? null, per_week: b.per_week ?? null, reason: b.reason ?? null, linked_marker: null, active: true, progress: b.kind === "custom" ? null : 0, progress_text: b.kind === "custom" ? null : "Nothing logged yet", week: b.kind === "custom" ? null : Array(7).fill(false) } as Goal);
      }
      x.goals.active_count = x.goals.goals.filter((g) => g.active).length;
      return x.goals.goals.at(-1);
    }
    case "recovery-plans": {
      if (rest.length === 1) {
        const p = { ...load().raman["recovery-plans"][0], ...b, id: id("plan"), day: 1, starts_on: today, pain_logs: [], status: "active" } as Recovery;
        p.steps = b.steps.map((s: any, i: number) => ({ id: id("step"), title: s.title, detail: s.detail ?? null, slot: s.slot, position: i, confirmed: false, done_today: false }));
        p.check = { ...p.check, call_clinic: false, pain_trend: null, reasons: [], title: null, text: null, clinic_phone: b.clinic_phone ?? null };
        x["recovery-plans"].unshift(p);
        return p;
      }
      const p = find(x["recovery-plans"], rest[1]);
      if (rest[2] === "pain") {
        p.pain_logs = p.pain_logs.filter((l) => l.date !== today);
        p.pain_logs.push({ id: id("pain"), client_id: b.client_id, date: today, pain: b.pain ?? null, warning_signs: b.warning_signs ?? [], steps_done: [], notes: null });
        const signs = b.warning_signs ?? [];
        if (signs.length) p.check = { ...p.check, call_clinic: true, title: "Call your clinic", text: `You ticked: ${signs.join(", ").toLowerCase()}.`, reasons: signs };
        return { saved: true, urgent: null, plan: p };
      }
      const step = find(p.steps, rest[3]);
      if (rest[4] === "confirm") step.confirmed = true;
      else step.done_today = b.done;
      return p;
    }
    case "check-ups": {
      const c = x["check-ups"];
      const words = (d: string) => `${longDate(new Date(d))} ${d.slice(0, 4)}`;
      if (method === "PATCH") {
        const item = [...c.due_now, ...c.upcoming].find((i) => i.id === rest[1]);
        if (!item) throw notFound();
        if (b.done_on) {
          c.due_now = c.due_now.filter((i) => i !== item);
          c.upcoming = c.upcoming.filter((i) => i !== item);
          c.done.unshift({ ...item, done_on: b.done_on, subtitle: words(b.done_on) });
        }
        return item;
      }
      const item = { id: id("check"), title: b.title, subtitle: b.done_on ? words(b.done_on) : b.due_on ? `Due ${words(b.due_on)}` : "No visit recorded yet", kind: b.kind, due_on: b.due_on ?? null, done_on: b.done_on ?? null, source: "user" as const, rule: null };
      if (b.done_on) c.ask_next_visit = c.ask_next_visit.filter((i) => i.title !== b.title);
      (b.done_on ? c.done : b.due_on && b.due_on > today ? c.upcoming : c.due_now).unshift(item);
      return item;
    }
    case "reminders": {
      if (method === "PATCH") {
        const c = x["check-ups"];
        const item = [...c.due_now, ...c.upcoming].find((i) => i.id === rest[1]);
        if (item) handle(x, "PATCH", "", ["check-ups", rest[1]], { done_on: b.done ? today : null });
        x.today.tasks.forEach((t) => t.id === rest[1] && (t.done = b.done));
        return {};
      }
      if (b.due_on <= today) x.today.tasks.push({ kind: "reminder", id: id("rem"), title: b.title, subtitle: "Due today", done: false });
      else x.today.coming_up.push({ kind: "reminder", id: id("rem"), title: b.title, subtitle: longDate(new Date(b.due_on)), date: b.due_on });
      return {};
    }
    case "medicines":
      mark(x, "medicines", (t) => t.id === rest[1]);
      x.today.tasks.forEach((t) => t.id === rest[1] && (t.subtitle = "Taken today"));
      return {};
    case "visits": {
      if (rest.length === 1) {
        const at = new Date(b.starts_at);
        const v: Visit = { id: id("visit"), title: b.title, clinician: null, place: b.place ?? null, starts_at: at.toISOString(), upcoming: true, after_notes: null, after_recorded_at: null, proposed_reminders: [], questions: [],
          local_text: `${at.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}, ${at.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" })}` };
        x.visits.push(v);
        x.prep = { visit: v, intro: `${v.title}. Everything below fits on one page.`, suggested_questions: [], packed: [{ key: "symptoms", title: "Symptoms", subtitle: "None saved for this visit" }], what_changed: [], bp_week: x["vitals/bp-week"], symptoms: [], medicines: [] };
        return v;
      }
      const v = find(x.visits, rest[1]);
      if (rest[2] === "questions") {
        if (method === "PATCH") return Object.assign(find(v.questions, rest[3]), b);
        const labels: Record<string, string> = { report: "From your report", symptom: "From your symptoms", workout: "From your workout plan", ask: "From Ask" };
        const q = { id: id("q"), text: b.text, source: b.source, source_label: labels[b.source] ?? "Added by you", chosen: b.chosen, position: v.questions.length };
        v.questions.push(q as Visit["questions"][number]);
        return q;
      }
      if (rest[2] === "after") {
        const months = /in (\d+) months?/i.exec(b.notes);
        const due = new Date();
        if (months) due.setMonth(due.getMonth() + +months[1]);
        return Object.assign(v, { after_notes: b.notes, after_recorded_at: new Date().toISOString(), proposed_reminders: months ? [{ title: b.notes.split(/[.\n]/).find((s: string) => /in \d+ months?/i.test(s))?.trim() ?? "Follow up", due_on: iso(due) }] : [] });
      }
      for (const r of b.reminders) handle(x, "POST", "", ["reminders"], r);
      return [];
    }
    case "emergency-card": {
      const c = x["emergency-card"];
      if (method === "PUT") Object.assign(c, b, { exists: true });
      c.reviewed_at = new Date().toISOString();
      c.review = { due_on: iso(new Date(Date.now() + 182 * DAY)), due: false, text: c.note };
      return c;
    }
    default:
      return fail(400, "This is not available with sample data. Open the live demo to try it.");
  }
}

function fail(status: number, message: string): never {
  throw new ApiError(status, message);
}

const blankLog: Log = { id: "", date: "", client_id: null, sleep_hours: null, sleep_quality: null, energy: null, soreness: null, mood: null, steps: null, active_minutes: null, resting_hr: null, checked_in: false, sources: {}, notes: null };
const blankVital = { heart_rate: null, systolic: null, diastolic: null, spo2: null, weight_kg: null, blood_sugar: null, blood_sugar_timing: null, bp_session: null, bp_week_start: null, source: "manual", client_id: null, assessment: null, unusual: {}, urgent: null };

/** The older sample client (lib/sample.ts) has its own report ids, newest first. */
let reportIds: string[] = [];
export function setSampleReports(ids: string[]) {
  reportIds = ids;
}
const sampleReportIndex = (rid: string) => reportIds.indexOf(rid);

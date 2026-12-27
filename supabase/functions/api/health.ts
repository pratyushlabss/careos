// The person's own data, gathered for the rules, and the JSON shapes (backend/app/services.py, rules.py, health.py).
import { UUID } from "./auth.ts";
import { D, L, MARKERS } from "./data.ts";
import { sql } from "./db.ts";
import * as g from "./guidance.ts";
import { addDays, dayNo, daysBetween, fmtDay, HttpError, localDate, localText, localToday, month, num, round, type Row, shortDate, weekday, WEEKDAYS, weekStart, yearOf } from "./py.ts";
import { fmt, isCritical } from "./results.ts";

/** One request for one person. Each table is read once per request, however many helpers need it. */
export class Person {
  private seen = new Map<string, Promise<Row[]>>();
  today: string;
  constructor(public p: Row, public now = new Date().toISOString()) {
    this.today = localToday(p);
  }
  get id() { return this.p.id as string; }
  get age() { return ageOf(this.p, this.today); }
  /** After a write, so the reply shows what was saved. */
  changed() { this.seen.clear(); }
  private load(key: string, run: () => PromiseLike<unknown>): Promise<Row[]> {
    let rows = this.seen.get(key);
    if (!rows) this.seen.set(key, rows = Promise.resolve(run()) as Promise<Row[]>);
    return rows;
  }
  results = () => this.load("results", () => sql`select * from results where profile_id = ${this.id} and confirmed order by taken_on, id`);
  reports = () => this.load("reports", () => sql`select * from reports where profile_id = ${this.id} order by taken_on desc nulls last, created_at desc`);
  reminders = () => this.load("reminders", () => sql`select * from reminders where profile_id = ${this.id} order by due_on`);
  medicines = () => this.load("medicines", () => sql`select * from medicines where profile_id = ${this.id} order by name`);
  doses = () => this.load("doses", () => sql`select d.* from dose_logs d join medicines m on m.id = d.medicine_id where m.profile_id = ${this.id} and d.taken_on >= ${addDays(this.today, -61)} order by d.taken_on`);
  /** 61 days covers the patterns, this week and the weeks around it. */
  logs = () => this.load("logs", () => sql`select * from daily_logs where profile_id = ${this.id} and log_date >= ${addDays(this.today, -61)} order by log_date`);
  workouts = () => this.load("workouts", () => sql`select * from workouts where profile_id = ${this.id} and done_on >= ${addDays(this.today, -61)} order by done_on, created_at`);
  symptoms = () => this.load("symptoms", () => sql`select * from symptoms where profile_id = ${this.id} order by started_on desc, created_at desc`);
  goals = () => this.load("goals", () => sql`select * from goals where profile_id = ${this.id} order by active desc, created_at`);
  checkUps = () => this.load("check_ups", () => sql`select * from check_ups where profile_id = ${this.id} order by created_at`);
  visits = () => this.load("visits", () => sql`select * from visits where profile_id = ${this.id} order by starts_at desc`);
  questions = () => this.load("questions", () => sql`select * from visit_questions where profile_id = ${this.id} order by position`);
  card = async () => (await this.load("card", () => sql`select * from emergency_cards where profile_id = ${this.id}`))[0] as Row | undefined;
  latestVital = async () => (await this.load("vital", () => sql`select * from vitals where profile_id = ${this.id} order by taken_at desc limit 1`))[0] as Row | undefined;
  latestBp = async () => (await this.load("bp", () => sql`select * from vitals where profile_id = ${this.id} and systolic is not null order by taken_at desc limit 1`))[0] as Row | undefined;
  bpWeekRows = () => this.load("bpweek", () => sql`select * from vitals where profile_id = ${this.id} and bp_week_start = (select max(bp_week_start) from vitals where profile_id = ${this.id}) order by taken_at`);
  logOn = async (day: string) => (await this.logs()).find((l) => l.log_date === day);
}

/** One row of this person's own, or a 404 with a sentence. */
export async function ownedRow(table: string, id: string, who: Person, message: string): Promise<Row> {
  const row = UUID.test(id) ? (await sql`select * from ${sql(table)} where id = ${id} and profile_id = ${who.id}`)[0] : null;
  if (!row) throw new HttpError(404, message);
  return row;
}
export const byClientId = async (table: string, who: Person, id: string | null): Promise<Row | undefined> =>
  id ? (await sql`select * from ${sql(table)} where profile_id = ${who.id} and client_id = ${id}`)[0] : undefined;

// JSON shapes --------------------------------------------------------------------------------------------
export const ageOf = (p: Row, today: string): number | null => (p.birth_year ? yearOf(today) - p.birth_year : null);
export const pick = (r: Row, ...keys: string[]): Row => Object.fromEntries(keys.map((k) => [k, r[k] ?? null]));
export const profileJson = (p: Row): Row => ({ ...pick(p, "id", "name", "relation", "sex", "birth_year", "is_demo", "created_at", "pregnant", "heart_condition", "recent_surgery"), age: ageOf(p, localToday(p)), time_zone: p.time_zone || "Asia/Kolkata" });
export function resultJson(r: Row): Row {
  const m = MARKERS[r.marker_code] ?? null;
  return { ...pick(r, "id", "report_id", "raw_name", "raw_value", "raw_unit", "raw_range", "marker_code", "confidence", "value", "unit", "ref_low", "ref_high", "status", "rule", "issue", "edited", "confirmed", "taken_on"), name: m?.name ?? null, area: m?.area ?? null, about: m?.about ?? null };
}
export function reportJson(r: Row, results: Row[], withRows = false): Row {
  const d: Row = { ...pick(r, "id", "profile_id", "filename", "mime", "lab_name", "taken_on", "status", "reader", "message", "created_at", "confirmed_at"), has_file: Boolean(r.storage_path), result_count: results.length, out_of_range_count: results.filter((x) => x.status === "out_of_range").length };
  if (withRows) {
    const key = (x: Row): [string, string] => (r.status === "needs_review" ? [x.issue === null ? "1" : "0", x.raw_name.toLowerCase()] : [x.area ?? "", x.name ?? ""]);
    d.rows = results.map(resultJson).sort((a, b) => {
      const [x, y] = [key(a), key(b)];
      return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0;
    });
  }
  return d;
}
export const vitalJson = (v: Row): Row => ({ ...pick(v, "id", "taken_at", "heart_rate", "systolic", "diastolic", "spo2", "weight_kg", "assessment", "blood_sugar", "blood_sugar_timing", "bp_session", "bp_week_start", "client_id"), unusual: v.unusual ?? {}, source: v.source || "manual" });
export const vitalOut = (v: Row): Row => ({ ...vitalJson(v), urgent: g.readingUrgent(v.systolic, v.diastolic, v.spo2) });
export const reminderJson = (r: Row, today: string): Row => ({ ...pick(r, "id", "title", "due_on", "done_at", "note", "visit_id"), done: r.done_at !== null, overdue: r.done_at === null && r.due_on < today, source: r.source || "user" });
export const eventJson = (e: Row): Row => ({ ...pick(e, "id", "kind", "title", "notes"), on: e.happened_on });
export function medicineJson(m: Row, doses: Row[], today: string): Row {
  const days = new Set(doses.filter((d) => d.medicine_id === m.id).map((d) => d.taken_on));
  const taken = [...days].filter((d) => d <= today && d > addDays(today, -7)).length;
  const active = Math.min(7, Math.max(0, daysBetween(m.started_on, today) + 1));
  const expected = (m.schedule ?? "").toLowerCase().includes("week") ? (active ? 1 : 0) : active, counted = Math.min(taken, expected);
  return { ...pick(m, "id", "name", "dose", "schedule", "started_on", "stopped_on", "time_of_day"), active: stillTaken(m, today), taken_today: days.has(today), adherence_7d: { taken: expected ? counted : taken, expected, percent: expected ? round((100 * counted) / expected) : null } };
}
export const stillTaken = (m: Row, today: string) => m.stopped_on === null || m.stopped_on >= today;
export const logJson = (l: Row): Row => ({ ...pick(l, "id", "client_id", "sleep_hours", "sleep_quality", "energy", "soreness", "mood", "steps", "active_minutes", "resting_hr", "notes"), date: l.log_date, checked_in: l.checked_in_at !== null, sources: l.sources ?? {} });
export const setJson = (s: Row): Row => pick(s, "id", "client_id", "exercise_id", "set_no", "reps", "weight_kg", "seconds", "effort", "completed");
export const workoutJson = (w: Row, sets: Row[]): Row => ({ ...pick(w, "id", "client_id", "kind", "title", "minutes", "intensity", "effort", "source", "notes"), date: w.done_on, sets: sets.filter((s) => s.workout_id === w.id).map(setJson) });
const FROM: Row = { report: "From your report", workout: "From your workout plan", symptom: "From your symptoms", ask: "From Ask", user: "Added by you" };
export const questionJson = (q: Row): Row => ({ ...pick(q, "id", "text", "source", "chosen", "position"), source_label: FROM[q.source] ?? FROM.user });
export function visitJson(v: Row, questions: Row[], who: Person): Row {
  const mine = questions.filter((q) => q.visit_id === v.id).sort((a, b) => Number(b.chosen) - Number(a.chosen) || a.position - b.position);
  return { ...pick(v, "id", "title", "clinician", "place", "starts_at", "after_notes", "after_recorded_at"), local_text: localText(v.starts_at, who.p), upcoming: Date.parse(v.starts_at) >= Date.parse(who.now), proposed_reminders: v.proposed_reminders ?? [], questions: mine.map(questionJson) };
}
export const noticeJson = (n: Row | null): Row | null => n && { title: null, labs: null, days_ago: null, ...n };
export async function symptomJson(s: Row, who: Person): Promise<Row> {
  const notice = s.ended_on === null ? g.symptomNotice(s.description, s.started_on, who.today, await relatedLow(who, s.description)) : null;
  return { ...pick(s, "id", "client_id", "description", "severity", "started_label", "started_on", "ended_on", "add_to_visit", "created_at"), notice: noticeJson(notice) };
}
export function planJson(plan: Row, steps: Row[], logs: Row[], today: string): Row {
  const mine = logs.filter((l) => l.plan_id === plan.id), done: string[] = mine.find((l) => l.log_date === today)?.steps_done ?? [];
  const ticked = [...new Set(mine.filter((l) => daysBetween(l.log_date, today) <= 1).flatMap((l) => (l.warning_signs ?? []) as string[]))];
  return {
    ...pick(plan, "id", "title", "clinic_name", "clinic_phone", "clinician_name", "starts_on", "days", "status", "original_text", "source_note"),
    day: Math.max(1, Math.min(plan.days, daysBetween(plan.starts_on, today) + 1)), warning_signs: plan.warning_signs ?? [],
    steps: steps.filter((s) => s.plan_id === plan.id).map((s) => ({ ...pick(s, "id", "title", "detail", "slot", "position", "confirmed"), done_today: done.includes(s.id) })),
    pain_logs: mine.map((l) => ({ ...pick(l, "id", "client_id", "pain", "notes"), date: l.log_date, warning_signs: l.warning_signs ?? [], steps_done: l.steps_done ?? [] })),
    check: g.recoveryCheck(mine, ticked, plan.clinic_name, plan.clinic_phone),
  };
}
export async function cardJson(who: Person): Promise<Row> {
  const [card, meds] = await Promise.all([who.card(), who.medicines()]), t = g.ruleTexts("emergency_card_review");
  const base = { profile_name: who.p.name, age: who.age, medicines_suggestion: meds.filter((m) => stillTaken(m, who.today)).map((m) => (m.dose ? `${m.name} ${m.dose}`.trim() : m.name)).join(", ") || null, note: t.note, privacy: t.privacy, calls: [...D.CALLS_EMERGENCY, ...D.CALLS_CRISIS] };
  const own = pick(card ?? {}, "blood_group", "allergies", "conditions", "medicines", "notes", "reviewed_at");
  return { ...base, ...own, exists: Boolean(card), contacts: card?.contacts ?? [], review: card ? g.cardReview(localDate(card.reviewed_at, who.p), who.today) : null };
}

// Alerts: only from confirmed results, home readings and reminders ------------------------------------------------
export function byMarker(results: Row[]): Record<string, Row[]> {
  const out: Record<string, Row[]> = {};
  for (const r of results) if (Object.hasOwn(MARKERS, r.marker_code)) (out[r.marker_code] ??= []).push(r);
  return out;
}
function alert(level: string, rule: string, title: string, body: string, extra: Row): Row {
  const text = level === "urgent" && !body.endsWith(D.URGENT_TAIL) ? `${body} ${D.URGENT_TAIL}` : body;
  return { level, rule, title, text, marker_code: null, value: null, unit: null, report_id: null, taken_on: null, guidance: g.ref(rule), ...extra };
}
function worse(code: string, prev: Row, last: Row): boolean {
  const bad = MARKERS[code].bad;
  if (bad === "high") return last.value > prev.value;
  if (bad === "low") return last.value < prev.value;
  const { ref_low: lo, ref_high: hi } = last, mid = lo != null && hi != null ? (lo + hi) / 2 : lo ?? hi;
  return Math.abs(last.value - mid) > Math.abs(prev.value - mid);
}
const n = (x: number | null) => (x == null ? "?" : num(x));
function vitalAlerts(v: Row | undefined, who: Person): Row[] {
  if (!v || Date.parse(who.now) - Date.parse(v.taken_at) > L.VITAL_DAYS * 86400000) return [];
  const out: Row[] = [], taken_on = localDate(v.taken_at, who.p);
  if (g.bpUrgent(v.systolic, v.diastolic)) {
    const bp = `${n(v.systolic)}/${n(v.diastolic)}`;
    out.push(alert("urgent", "bp_very_high", `Blood pressure ${bp} is very high`, `A blood pressure of ${bp} mmHg is very high. Sit quietly for five minutes and measure again.`, { value: v.systolic >= 180 ? v.systolic : v.diastolic, unit: "mmHg", taken_on }));
  }
  if (g.spo2Urgent(v.spo2)) out.push(alert("urgent", "spo2_low", `Oxygen level ${num(v.spo2)}% is low`, `An oxygen level of ${num(v.spo2)}% is low. Check the reading again while resting.`, { value: v.spo2, unit: "%", taken_on }));
  return out;
}
export async function alertsFor(who: Person): Promise<Row[]> {
  const [results, vital, reminders] = await Promise.all([who.results(), who.latestVital(), who.reminders()]), out: Row[] = [];
  for (const [code, rows] of Object.entries(byMarker(results))) {
    const m = MARKERS[code], last = rows.at(-1)!, prev = rows.at(-2), val = `${fmt(code, last.value)} ${last.unit}`;
    const extra = { marker_code: code, value: last.value, unit: last.unit, report_id: last.report_id, taken_on: last.taken_on };
    if (isCritical(code, last.value) && daysBetween(last.taken_on, who.today) <= L.CRITICAL_DAYS) {
      out.push(alert("urgent", "critical_recent", `${m.name} ${val} is far outside the usual range`, `Your ${m.name} result of ${val} is beyond the level labs treat as critical. Contact your doctor today.`, extra));
    } else if (last.status === "out_of_range") {
      out.push(alert("attention", "out_of_range", `${m.name} ${val} is out of range`, `${last.rule} Discuss it with your doctor.`, extra));
    } else if (last.status === "borderline" && prev && worse(code, prev, last)) {
      out.push(alert("watch", "borderline_worsening", `${m.name} ${val} is borderline and moving the wrong way`, `${last.rule} It has moved the wrong way since your last test (${fmt(code, prev.value)} ${last.unit}).`, extra));
    }
  }
  out.push(...vitalAlerts(vital, who));
  for (const r of reminders) if (r.done_at === null && r.due_on < who.today) out.push(alert("attention", "reminder_overdue", `${r.title} is overdue`, `${r.title} was due on ${shortDate(r.due_on)}.`, { taken_on: r.due_on }));
  const order: Row = { urgent: 0, attention: 1, watch: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level] || (a.taken_on < b.taken_on ? 1 : a.taken_on > b.taken_on ? -1 : 0));
}

// Facts the rules need ------------------------------------------------------------------------------------------------
const latestOf = (results: Row[], code: string) => results.findLast((r) => r.marker_code === code);
export async function limitsFor(who: Person): Promise<Row> {
  const [results, bp] = await Promise.all([who.results(), who.latestBp()]);
  const out = (code: string): string | false => {
    const r = latestOf(results, code);
    return r && g.outsideRange(r.value, r.ref_low, r.ref_high) ? (r.ref_low !== null && r.value < r.ref_low ? "low" : "high") : false;
  };
  return g.workoutLimits({ age: who.age, pregnant: who.p.pregnant, heart: who.p.heart_condition, surgery: who.p.recent_surgery, haemoglobin: out("haemoglobin"), potassium: out("potassium"), bpAlert: vitalAlerts(bp, who).some((a) => a.rule === "bp_very_high") });
}
export async function relatedLow(who: Person, description: string): Promise<string[]> {
  const out: string[] = [];
  for (const [pattern, codes] of Object.entries<string[]>(D.SYMPTOM_MARKERS)) {
    if (!new RegExp(pattern, "i").test(description)) continue;
    const results = await who.results();
    for (const c of codes) {
      const r = latestOf(results, c);
      if (r && r.ref_low !== null && r.value < r.ref_low) out.push(MARKERS[c].name.toLowerCase());
    }
  }
  return out;
}
export function medicineDue(m: Row, day: string): boolean {
  if (m.started_on > day || (m.stopped_on !== null && m.stopped_on < day)) return false;
  return !(m.schedule ?? "").toLowerCase().includes("week") || weekday(day) === weekday(m.started_on);
}
export const between = (rows: Row[], key: string, from: string, to: string) => rows.filter((r) => r[key] >= from && r[key] <= to);
/** Rows of a week. Weeks older than the usual 61 days are read on their own. */
export async function weekRows(who: Person, table: "daily_logs" | "workouts", from: string, to: string): Promise<Row[]> {
  const key = table === "workouts" ? "done_on" : "log_date";
  if (from >= addDays(who.today, -61)) return between(await (table === "workouts" ? who.workouts() : who.logs()), key, from, to);
  return await sql`select * from ${sql(table)} where profile_id = ${who.id} and ${sql(key)} between ${from} and ${to} order by ${sql(key)}`;
}
/** The day tube: check-in, movement, sleep, and medicines when one is due. It shows logging, not health. */
export function daySteps(day: string, log: Row | undefined, workouts: Row[], meds: Row[], doses: Row[]): Row[] {
  const steps = [
    { key: "check_in", label: "Check-in", done: Boolean(log?.checked_in_at) },
    { key: "movement", label: "Movement", done: workouts.some((w) => w.done_on === day) || (log?.steps ?? 0) > 0 || (log?.active_minutes ?? 0) > 0 },
    { key: "sleep", label: "Sleep", done: log?.sleep_hours != null },
  ];
  const due = meds.filter((m) => medicineDue(m, day));
  if (due.length) steps.push({ key: "medicines", label: "Medicines", done: due.some((m) => doses.some((d) => d.medicine_id === m.id && d.taken_on === day)) });
  return steps;
}
export async function activityWeek(who: Person, day: string): Promise<Row> {
  const start = weekStart(day), [ws, goals] = await Promise.all([weekRows(who, "workouts", start, addDays(start, 6)), who.goals()]);
  return { week_start: start, ...g.weeklyActivity(ws, goals.find((x) => x.active && x.kind === "activity_minutes")?.target || null) };
}
export async function bpWeek(who: Person): Promise<Row> {
  const rows = await who.bpWeekRows(), t = g.ruleTexts("bp_week_average");
  const readings = rows.filter((v) => v.systolic !== null && v.diastolic !== null).map((v) => ({ date: localDate(v.taken_at, who.p), session: v.bp_session, systolic: v.systolic, diastolic: v.diastolic }));
  return { ...g.bpWeekSummary(readings, rows[0]?.bp_week_start ?? null, who.today), intro: t.intro, how: t.how, grid: t.grid, readings: rows.map(vitalOut) };
}
export async function goalJson(goal: Row, who: Person): Promise<Row> {
  const start = weekStart(who.today), days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  let progress: number | null = null, progress_text: string | null = null, week: boolean[] | null = null;
  if (goal.kind === "activity_minutes") {
    const [act, ws] = await Promise.all([activityWeek(who, who.today), who.workouts()]);
    progress = act.counted_minutes;
    progress_text = `${progress} minutes so far`;
    week = days.map((d) => ws.some((w) => w.done_on === d && w.intensity !== "light"));
  } else if (goal.kind === "sleep_nights") {
    const logs = await who.logs();
    week = days.map((d) => (logs.find((l) => l.log_date === d)?.sleep_hours ?? -1) >= (goal.target || 7));
    progress = week.filter(Boolean).length;
    progress_text = `${progress} of ${daysBetween(start, who.today) + 1} nights so far`;
  }
  return { ...pick(goal, "id", "title", "kind", "target", "per_week", "reason", "linked_marker", "active"), progress, progress_text, week };
}
export async function comingUp(who: Person, days = 120): Promise<Row[]> {
  const [visits, reminders, checks, card] = await Promise.all([who.visits(), who.reminders(), who.checkUps(), who.card()]);
  const today = who.today, out: Row[] = [], near = (d: string) => daysBetween(today, d) <= days;
  for (const v of [...visits].reverse()) {
    const date = localDate(v.starts_at, who.p);
    if (Date.parse(v.starts_at) >= Date.parse(who.now) && near(date)) out.push({ kind: "visit", id: v.id, title: v.title, subtitle: localText(v.starts_at, who.p), date });
  }
  for (const r of reminders) {
    if (r.done_at !== null || r.due_on < today || !near(r.due_on)) continue;
    const when = daysBetween(today, r.due_on) <= 60 ? `${WEEKDAYS[weekday(r.due_on)]} ${fmtDay(r.due_on)}` : `${month(r.due_on)} ${yearOf(r.due_on)}`;
    out.push({ kind: "reminder", id: r.id, title: r.title, subtitle: r.note ? `${when}, ${r.note}` : when, date: r.due_on });
  }
  for (const c of checks) if (c.done_on === null && c.due_on > today && near(c.due_on)) out.push({ kind: "check_up", id: c.id, title: c.title, subtitle: `Due ${dayNo(c.due_on)} ${month(c.due_on)} ${yearOf(c.due_on)}`, date: c.due_on });
  if (card) {
    const review = g.cardReview(localDate(card.reviewed_at, who.p), today);
    if (near(review.due_on)) out.push({ kind: "emergency_card", id: card.id, title: "Check your emergency card", subtitle: review.text, date: review.due_on > today ? review.due_on : today });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
export function sleepText(hours: number): string {
  let h = Math.trunc(hours), m = round((hours - h) * 60);
  if (m === 60) [h, m] = [h + 1, 0];
  return m ? `${h} h ${m} min` : `${h} h`;
}

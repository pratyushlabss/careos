// Made-up data for the demo (backend/app/seed.py): Asha, 52, and her father Raman, 79. Dates are relative to today.
// The random numbers use Python's generator and seed, so both back ends make the same person.
import { D } from "./data.ts";
import { insertAll, sql, type Sql } from "./db.ts";
import { addDays, daysBetween, fmtDay, iso, localMoment, localToday, num, Random, round, type Row, yearOf } from "./py.ts";
import { anomaly, standardise, VITAL_FIELDS } from "./results.ts";
import * as storage from "./storage.ts";

const id = () => crypto.randomUUID();
const S = D.SEED;

export async function seedDemo(user: string): Promise<void> {
  const now = Date.now(), tz = { time_zone: "Asia/Kolkata" }, today = localToday(tz), rng = new Random(42), ago = (n: number) => addDays(today, -n), T: Record<string, Row[]> = {};
  let tick = 0;
  const add = (table: string, ...rows: Row[]) => (T[table] ??= []).push(...rows);
  const made = () => iso(now + tick++); // keeps the order things were added in
  const person = (name: string, relation: string, sex: string, age: number): Row => ({ id: id(), user_id: user, name, relation, sex, birth_year: yearOf(today) - age, consent_at: iso(now), is_demo: true, created_at: made(), ...tz });
  const asha = person("Asha Raman (sample)", "self", "female", 52), father = person("Raman Krishnan (sample)", "father", "male", 79);
  add("profiles", asha, father);

  const report = (p: Row, taken_on: string, lab: string, spec: [string, string, (number | null)[]][], i: number) => {
    const rid = id(), rows: Row[] = [];
    for (const [name, unit, values] of spec) {
      const v = values[i];
      if (v === null) continue;
      const other = name.startsWith("Vitamin D") && i === 2; // one lab reported vitamin D in nmol/L
      rows.push({ raw_name: name, raw_value: other ? String(round(v / 0.4006)) : num(v), raw_unit: other ? "nmol/L" : unit, raw_range: S.RANGES[name] ?? S.RANGES[unit] ?? null });
    }
    add("reports", { id: rid, profile_id: p.id, filename: "sample-report.pdf", mime: "application/pdf", sha256: `sample:${rid}`, lab_name: lab, taken_on, status: "confirmed", reader: "seed", raw_json: { lab_name: lab, taken_on, rows }, message: "Sample data, not a real report.", created_at: made(), confirmed_at: iso(Math.min(now, Date.parse(`${addDays(taken_on, 1)}T09:00:00Z`))) });
    for (const row of rows) {
      const { issue, ...std } = standardise(row, p.sex);
      if (issue) throw new Error(`sample row has an issue: ${row.raw_name}`);
      add("results", { profile_id: p.id, report_id: rid, taken_on, confirmed: true, edited: false, ...std });
    }
  };
  S.ASHA_REPORT_DAYS.forEach((n: number, i: number) => report(asha, ago(n), i % 2 === 0 || i >= 5 ? S.LAB_A : S.LAB_B, S.ASHA, i));
  [365, 180, 20].forEach((n, i) => report(father, ago(n), S.LAB_B, S.FATHER, i));

  // Vitals: 14 mornings (the last, an hour ago, is unusual), a blood pressure week on day 4, one blood sugar
  const MIN = 60000, readings: [number, Row][] = [];
  for (let d = 13; d >= 0; d--) {
    const r: Row = { heart_rate: round(rng.gauss(72, 2.5)), systolic: round(rng.gauss(124, 3.5)), diastolic: round(rng.gauss(80, 2.5)), spo2: rng.choice([97, 98, 98, 99]), weight_kg: d >= 9 ? round(rng.gauss(68.2, 0.2), 1) : null };
    if (d === 0) Object.assign(r, { heart_rate: 104, systolic: 122, diastolic: 79 });
    readings.push([now - (d * 24 + 1) * 60 * MIN, r]);
  }
  const start = ago(3), latest = now - 90 * MIN, at = (d: string, h: number, m: number, last: number) => Math.min(localMoment(d, h, m, tz), last);
  for (let n = 0; n < 4; n++) {
    for (const [session, hour] of [["morning", 7], ["evening", 19]] as const) {
      if (n === 3 && session === "evening") continue;
      for (const k of [0, 1]) readings.push([at(addDays(start, n), hour, k, latest - (1 - k) * MIN), { systolic: round(rng.gauss(123, 3)), diastolic: round(rng.gauss(79, 2)), bp_session: session, bp_week_start: start }]);
    }
  }
  readings.push([at(today, 6, 45, latest - 5 * MIN), { blood_sugar: 96, blood_sugar_timing: "fasting" }]);
  const history: Row[] = [];
  for (const [t, r] of readings.sort((a, b) => a[0] - b[0])) {
    const own = VITAL_FIELDS.some((f) => r[f] != null), res = own ? anomaly(history, r) : null;
    add("vitals", { profile_id: asha.id, taken_at: iso(t), assessment: res?.assessment ?? null, unusual: res && Object.keys(res.unusual).length ? res.unusual : null, source: "seed", ...r });
    if (own) history.push(r);
  }

  // 24 days of logs: longer sleep after walking days, and a higher resting heart rate after short nights
  const first = ago(23), walked = new Map(Array.from({ length: 24 }, (_, i) => [addDays(first, i), i % 2 === 0]));
  walked.set(ago(2), true).set(ago(1), true);
  const shortAfter = [3, 7, 11, 15, 19].map((i) => addDays(first, i));
  for (let i = 0; i < 24; i++) {
    const d = addDays(first, i), prev = addDays(d, -1), isToday = d === today;
    const sleep = isToday ? 5 + 40 / 60 : d === ago(2) ? 7.1 : shortAfter.includes(prev) ? round(rng.uniform(5.5, 5.8), 2) : round(rng.gauss(walked.get(prev) ? 6.83 : 6.25, 0.08), 2);
    const resting_hr = isToday ? 80 : round(rng.gauss(sleep < 6 ? 80 : 72, 0.7));
    const steps = isToday ? null : walked.get(d) ? rng.randint(7000, 9500) : rng.randint(2500, 4500);
    const checked = d === ago(2) || (d < ago(2) && i % 3 !== 1);
    add("daily_logs", {
      profile_id: asha.id, log_date: d, sleep_hours: sleep, resting_hr, steps, sources: { sleep_hours: "manual", resting_hr: "manual", ...(isToday ? {} : { steps: "apple_health" }) }, created_at: made(),
      ...(checked ? { checked_in_at: iso(now - (daysBetween(d, today) * 24 + 3) * 60 * MIN), sleep_quality: sleep >= 6.5 ? "well" : sleep >= 6 ? "okay" : "badly", energy: sleep >= 6 ? "okay" : "low", soreness: walked.get(prev) ? "a_little" : "no", mood: sleep >= 6.5 ? "good" : "okay" } : {}),
    });
  }

  const workout = (days: number, kind: string, title: string, minutes: number, effort: number | null = null) => {
    const w = { id: id(), profile_id: asha.id, done_on: ago(days), kind, title, minutes, intensity: "moderate", effort, source: "manual", created_at: made() };
    add("workouts", w);
    if (kind !== "strength") return;
    for (const [exercise_id, reps, weight_kg, eff] of [["chair_squat", 10, null, 5], ["wall_push_up", 8, null, 6], ["dumbbell_row", 10, 8, 5]] as const) {
      for (const set_no of [1, 2]) add("workout_sets", { profile_id: asha.id, workout_id: w.id, exercise_id, set_no, reps, weight_kg, effort: eff, completed: true, created_at: made() });
    }
  };
  workout(9, "strength", "Strength, 25 minutes", 25, 6);
  workout(8, "walk", "Brisk walk", 35);
  workout(2, "strength", "Strength, 25 minutes", 25, 6);
  workout(2, "walk", "Walk after lunch", 30);
  workout(1, "walk", "Evening walk", 40);

  const iron = id(), vitD = id(), eight = localMoment(today, 8, 10, tz);
  add("medicines", { id: iron, profile_id: asha.id, name: "Iron", dose: "60 mg", schedule: "Daily", time_of_day: "morning", started_on: ago(30) }, { id: vitD, profile_id: asha.id, name: "Vitamin D3", dose: "1000 IU", schedule: "After breakfast", time_of_day: "morning", started_on: ago(120) });
  add("dose_logs", { medicine_id: iron, taken_on: today, taken_at: iso(eight < now ? eight : now - 5 * MIN) }, ...[1, 2, 3, 5, 6].map((d) => ({ medicine_id: iron, taken_on: ago(d) })), ...[1, 2, 4, 5, 6].map((d) => ({ medicine_id: vitD, taken_on: ago(d) })));

  const mine = (row: Row): Row => ({ profile_id: asha.id, ...row }), visit = id();
  add("visits", mine({ id: visit, title: "Family doctor", clinician: "Family doctor (sample)", place: "Sample Family Clinic (fictional)", starts_at: iso(localMoment(addDays(today, 6), 10, 30, tz)), created_at: made() }));
  [["What is making my haemoglobin low?", "report", true], ["When should I repeat HbA1c?", "report", true], ["Can I do harder workouts?", "workout", false]].forEach(([text, source, chosen], position) => add("visit_questions", mine({ visit_id: visit, text, source, chosen, position, created_at: made() })));
  add("reminders", mine({ title: "Thyroid test (TSH)", due_on: ago(8), source: "user" }), mine({ title: "Repeat HbA1c", due_on: addDays(today, 75), note: "if your doctor agrees", source: "user" }));
  add("events", mine({ kind: "visit", title: "GP visit: routine check-up", happened_on: ago(185), notes: "Doctor suggested more walking and a repeat test." }), mine({ kind: "prescription", title: "Iron started", happened_on: ago(30), notes: "For low haemoglobin, as the doctor advised." }));
  add("goals", mine({ title: "Move 150 minutes a week", kind: "activity_minutes", target: 150, reason: "Regular movement can help blood sugar.", linked_marker: "hba1c", active: true, created_at: made() }), mine({ title: "Sleep 7 hours or more", kind: "sleep_nights", target: 7, active: true, created_at: made() }));
  for (const c of [{ title: "Eye check", kind: "visit" }, { title: "Blood sugar and cholesterol", kind: "test", done_on: ago(8) }, { title: "Yearly doctor visit", kind: "visit", done_on: ago(21) }]) add("check_ups", mine({ ...c, source: "user", created_at: made() }));
  add("symptoms", mine({ description: "Tired climbing the stairs", severity: "medium", started_label: "longer", started_on: ago(10), add_to_visit: true, created_at: made() }), mine({ description: "Tired after lunch", severity: "mild", started_label: "today", started_on: ago(11), ended_on: ago(11), add_to_visit: false, created_at: made() }), mine({ description: "Headache", severity: "mild", started_label: "today", started_on: ago(20), ended_on: ago(19), add_to_visit: false, created_at: made() }));
  const reviewed = iso(now - 20 * 24 * 60 * MIN);
  add("emergency_cards", mine({ blood_group: "O positive", allergies: "Penicillin", medicines: "Iron 60 mg, vitamin D3 1000 IU", contacts: [{ name: "Raman", relation: "husband", phone: "+91 90000 00000" }], reviewed_at: reviewed, updated_at: reviewed }));

  const plan = id(), his = (row: Row): Row => ({ profile_id: father.id, plan_id: plan, ...row });
  add("recovery_plans", { id: plan, profile_id: father.id, title: "Knee recovery", clinic_name: "Sample Physiotherapy Clinic (fictional)", clinic_phone: "+91 90000 00001", clinician_name: "Physiotherapist (sample)", starts_on: ago(5), days: 14, original_text: S.KNEE_SHEET, source_note: `These steps are from his physiotherapist's sheet, added on ${fmtDay(ago(6))}.`, warning_signs: ["Swelling or redness grows", "Your calf hurts", "You have a fever", "You cannot put weight on it"], status: "active", created_at: made() });
  const steps = [["Heel slides", "10 repeats, morning", "morning"], ["Heel slides", "10 repeats, evening", "evening"], ["Ice, 15 minutes", "With a cloth over the skin", "any"]].map(([title, detail, slot], position) => his({ id: id(), title, detail, slot, position, confirmed: true, created_at: made() }));
  add("recovery_steps", ...steps);
  [7, 6, 6, 5, 4, 3].forEach((pain, i) => add("pain_logs", his({ log_date: ago(5 - i), pain, warning_signs: [], steps_done: i < 5 ? steps.map((s) => s.id) : [steps[0].id], created_at: made() })));

  // Parents before children; the rest can go in any order. All or nothing.
  await sql.begin(async (db: Sql) => {
    for (const t of ["profiles", "reports", "workouts", "medicines", "visits", "recovery_plans"]) await insertAll(t, T[t], db);
    await Promise.all(Object.keys(T).filter((t) => !["profiles", "reports", "workouts", "medicines", "visits", "recovery_plans"].includes(t)).map((t) => insertAll(t, T[t], db)));
  });
}

/** Files first: if storage fails, this raises and the rows stay, so the delete can be tried again. */
export async function deleteProfiles(ids: string[], after?: (db: Sql) => Promise<unknown>): Promise<void> {
  if (ids.length) {
    const files = await sql`select storage_path from reports where profile_id = any(${ids}::uuid[]) and storage_path is not null`;
    if (files.length) await storage.remove(...files.map((f) => f.storage_path));
  }
  await sql.begin(async (db: Sql) => {
    if (ids.length) await db`delete from profiles where id = any(${ids}::uuid[])`;
    await after?.(db);
  });
}
/** Demo tokens last a day; demo people (and their files) go after two. */
export async function purgeOldDemos(): Promise<void> {
  const old = await sql`select id from profiles where is_demo and created_at < now() - interval '2 days' limit 200`;
  if (old.length) await deleteProfiles(old.map((p) => p.id));
}

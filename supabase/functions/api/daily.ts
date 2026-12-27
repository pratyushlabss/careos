// Today, check-in, logs, symptoms, imports, workouts, goals, recovery, check-ups, visits, emergency card, patterns,
// Sunday review, search and "report explained".
import { D, MARKERS } from "./data.ts";
import { insert, insertAll, sql, type Sql, update } from "./db.ts";
import * as g from "./guidance.ts";
import {
  activityWeek, alertsFor, between, bpWeek, byClientId, cardJson, comingUp, daySteps, goalJson, limitsFor, logJson, medicineDue, medicineJson, noticeJson, ownedRow, type Person, planJson, questionJson, reminderJson,
  setJson, sleepText, stillTaken, symptomJson, visitJson, weekRows, workoutJson,
} from "./health.ts";
import { bool, clientId, day, int, many, moment, need, number, object, one, opt, or, parse, text } from "./input.ts";
import { addDays, by, daysBetween, fmtDay, HttpError, iso, local, localDate, localMoment, mean, nowIso, num, round, type Row, uniq, weekday, WEEKDAYS, weekStart } from "./py.ts";
import { fmt } from "./results.ts";
import { created, type Ctx, DAY, isDuplicate, on, pastDay, saved } from "./router.ts";

const newestFirst = (key: string) => (a: Row, b: Row) => ((a[key] ?? "") < (b[key] ?? "") ? 1 : (a[key] ?? "") > (b[key] ?? "") ? -1 : 0);
/** Adds a row a phone may send twice. The second time, the row already saved comes back. */
async function insertOnce(table: string, who: Person, row: Row): Promise<[boolean, Row]> {
  try {
    return [true, await insert(table, { profile_id: who.id, ...row })];
  } catch (e) {
    const other = isDuplicate(e) && await byClientId(table, who, row.client_id);
    if (other) return [false, other];
    throw e;
  }
}

// Today ------------------------------------------------------------------------------------------------------
on("GET", "/profiles/{pid}/today", async ({ who }) => {
  const { today, p } = who, now = local(p, who.now), start = weekStart(today), end = addDays(start, 6);
  const [meds, allDoses, logs, ws, limits, act, plans, bp, alerts, coming] = await Promise.all([
    who.medicines(), who.doses(), weekRows(who, "daily_logs", start, end), weekRows(who, "workouts", start, end), limitsFor(who), activityWeek(who, today),
    sql`select * from recovery_plans where profile_id = ${who.id} and status = 'active'`, bpWeek(who), alertsFor(who), comingUp(who),
  ]);
  const doses = between(allDoses, "taken_on", start, end), logOn = (d: string) => logs.find((l) => l.log_date === d);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)), stepsOf = days.map((d) => daySteps(d, logOn(d), ws, meds, doses));
  const week = days.map((d, i) => ({ date: d, weekday: WEEKDAYS[i].slice(0, 3), done: d <= today ? stepsOf[i].filter((s) => s.done).length : 0, total: stepsOf[i].length, is_today: d === today }));
  const past = week.filter((d) => d.date <= today), sum = (key: "done" | "total") => past.reduce((n, d) => n + d[key], 0);

  const tasks: Row[] = [], slot: Row = { morning: 0, afternoon: 1, evening: 2, night: 3 };
  for (const m of [...meds].sort(by((m) => slot[m.time_of_day] ?? 4, (m) => m.name)).filter((m) => medicineDue(m, today))) {
    const dose = doses.find((d) => d.medicine_id === m.id && d.taken_on === today), at = dose?.taken_at ? local(p, dose.taken_at) : null;
    tasks.push({ kind: "medicine", id: m.id, title: m.dose ? `${m.name}, ${m.dose}` : m.name, subtitle: dose ? (at ? `Taken at ${at.hour}:${at.minute}` : "Taken today") : m.schedule, done: Boolean(dose) });
  }
  tasks.push({ kind: "check_in", id: null, title: "Two-minute check-in", subtitle: "Sleep, energy, soreness", done: Boolean(logOn(today)?.checked_in_at) });
  const moved = ws.some((w) => w.done_on === today);
  tasks.push(limits.mode === "none"
    ? { kind: "workout", id: null, title: "Movement", subtitle: limits.text, done: moved }
    : { kind: "workout", id: null, title: "Easy walk, 20 minutes", subtitle: `${act.counted_minutes} of ${num(act.target_minutes)} minutes this week`, done: moved });
  const running = plans.filter((x: Row) => daysBetween(x.starts_on, today) >= 0 && daysBetween(x.starts_on, today) < x.days);
  if (running.length) {
    const ids = running.map((x: Row) => x.id);
    const [steps, pain] = await Promise.all([sql`select * from recovery_steps where plan_id = any(${ids}::uuid[]) and confirmed`, sql`select * from pain_logs where plan_id = any(${ids}::uuid[]) and log_date = ${today}`]);
    for (const x of running) {
      const mine = steps.filter((s: Row) => s.plan_id === x.id), ticked: string[] = pain.find((l: Row) => l.plan_id === x.id)?.steps_done ?? [], n = mine.filter((s: Row) => ticked.includes(s.id)).length;
      tasks.push({ kind: "recovery", id: x.id, title: `${x.title}, day ${daysBetween(x.starts_on, today) + 1} of ${x.days}`, subtitle: `${n} of ${mine.length} steps done`, done: mine.length > 0 && n === mine.length });
    }
  }
  const bpDay = bp.started && !bp.complete ? bp.days.find((d: Row) => d.date === today) : null, session = now.hour < 14 ? "morning" : "evening";
  if (bpDay) tasks.push({ kind: "bp_week", id: null, title: `Blood pressure, ${session}`, subtitle: `Day ${bp.day} of 7, two readings`, done: bpDay[session] >= 2 });

  const a = alerts[0], part = now.hour < 12 ? "morning" : now.hour < 17 ? "afternoon" : "evening";
  return {
    date: today, time_zone: p.time_zone || "Asia/Kolkata", greeting: `Good ${part}, ${p.name.split(/\s+/).filter(Boolean)[0] ?? ""}`, profile_name: p.name, steps: stepsOf[weekday(today)], week, week_done: sum("done"), week_total: sum("total"),
    week_text: `You logged ${sum("done")} of ${sum("total")} things this week`, tasks, coming_up: coming.slice(0, 5), top_alert: a ? { level: a.level, rule: a.rule, title: a.title, text: a.text } : null, footer: g.NOT_A_DIAGNOSIS,
  };
});

// Check-in and daily logs ----------------------------------------------------------------------------------------
/** Adds to the day's log, or starts it. `source` is only recorded for the fields that come from the person. */
async function saveDay(who: Person, date: string, client: string | null, values: Row, manual: string[], keepClient: boolean): Promise<[boolean, Row]> {
  const find = async () => (await sql`select * from daily_logs where profile_id = ${who.id} and log_date = ${date}`)[0] as Row | undefined;
  const from = (old: Row | undefined) => ({ ...(old?.sources ?? {}), ...Object.fromEntries(manual.map((f) => [f, "manual"])) });
  let log = await find();
  if (!log) {
    try {
      return [true, await insert("daily_logs", { profile_id: who.id, log_date: date, client_id: client, ...values, sources: from(undefined) })];
    } catch (e) {
      if (!isDuplicate(e) || !(log = await find())) throw e; // another request started this day a moment ago
    }
  }
  return [false, await update("daily_logs", log.id, { ...values, sources: from(log), ...(keepClient && client && !log.client_id ? { client_id: client } : {}) })];
}
const given = (b: Row, ...keys: string[]) => Object.fromEntries(keys.filter((k) => b[k] !== null).map((k) => [k, b[k]]));
const HOURS = opt(number(0, 24)), MOOD = opt(one("low", "okay", "good"));
on("POST", "/profiles/{pid}/check-in", async (c) => {
  const signs = { chest_pain: or(bool, false), fainting: or(bool, false), breathing: or(bool, false) };
  const b = await c.body({
    client_id: clientId, date: opt(day), sleep_hours: HOURS, sleep_quality: opt(one("badly", "okay", "well")), energy: opt(one("low", "okay", "high")), soreness: opt(one("no", "a_little", "very")), mood: MOOD,
    warning_signs: or(object(signs), parse(signs, {})), notes: opt(text(0, 1000)),
  });
  const urgent = g.checkinUrgent(b.warning_signs, b.notes); // emergency signs first: nothing is saved
  if (urgent) return { saved: false, urgent, log: null };
  const existing = await byClientId("daily_logs", c.who, b.client_id);
  if (existing) return { saved: true, urgent: null, log: logJson(existing) };
  const values = given(b, "sleep_hours", "sleep_quality", "energy", "soreness", "mood", "notes");
  const [isNew, log] = await saveDay(c.who, pastDay(b.date, c.who, true), b.client_id, { ...values, checked_in_at: nowIso() }, b.sleep_hours === null ? [] : ["sleep_hours"], true);
  return saved(isNew, { saved: true, urgent: null, log: logJson(log) });
});
on("GET", "/profiles/{pid}/daily-logs", async (c) => {
  const { days } = c.query({ days: or(int(1, 366), 30) });
  return (await weekRows(c.who, "daily_logs", addDays(c.who.today, 1 - days), c.who.today)).map(logJson).reverse();
});
on("POST", "/profiles/{pid}/daily-logs", async (c) => {
  const b = await c.body({ client_id: clientId, date: opt(day), sleep_hours: HOURS, mood: MOOD, steps: opt(int(0, 100000)), active_minutes: opt(int(0, 1440)), resting_hr: opt(number(20, 250)) });
  const values = given(b, "sleep_hours", "mood", "steps", "active_minutes", "resting_hr");
  if (!Object.keys(values).length) throw new HttpError(422, "Enter at least one value, such as hours of sleep.");
  const existing = await byClientId("daily_logs", c.who, b.client_id);
  if (existing) return logJson(existing);
  const [isNew, log] = await saveDay(c.who, pastDay(b.date, c.who, true), b.client_id, values, Object.keys(values), false);
  return saved(isNew, logJson(log));
});
on("GET", "/profiles/{pid}/vitals/bp-week", ({ who }) => bpWeek(who));

// Symptoms ----------------------------------------------------------------------------------------------------------
const SEVERITY = one("mild", "medium", "severe");
on("GET", "/profiles/{pid}/symptoms", async ({ who }) => Promise.all((await who.symptoms()).map((s) => symptomJson(s, who))));
on("POST", "/profiles/{pid}/symptoms", async (c) => {
  const { who } = c, b = await c.body({ client_id: clientId, description: need(text(1, 500)), severity: or(SEVERITY, "mild"), started: opt(one("today", "this_week", "longer")), started_on: opt(day), add_to_visit: or(bool, false) });
  const found = g.detectEmergency(b.description); // before anything is saved
  if (found) return { saved: false, urgent: g.urgentResponse(found.kind, found.matched), symptom: null };
  const existing = await byClientId("symptoms", who, b.client_id);
  if (existing) return { saved: true, urgent: null, symptom: await symptomJson(existing, who) };
  // An approximate day when only "today", "this week" or "longer" is chosen.
  const started_on = b.started_on ? pastDay(b.started_on, who, true) : addDays(who.today, { today: 0, this_week: -3, longer: -8 }[(b.started ?? "today") as "today" | "this_week" | "longer"]);
  const [isNew, s] = await insertOnce("symptoms", who, { client_id: b.client_id, description: b.description.trim(), severity: b.severity, started_label: b.started, started_on, add_to_visit: b.add_to_visit });
  return saved(isNew, { saved: true, urgent: null, symptom: await symptomJson(s, who) });
});
on("PATCH", "/profiles/{pid}/symptoms/{sid}", async (c, sid) => {
  const b = await c.body({ ended_on: opt(day), add_to_visit: opt(bool), severity: opt(SEVERITY) });
  const s = await ownedRow("symptoms", sid, c.who, "We could not find that symptom. Refresh the page and try again.");
  if (b.ended_on !== null && b.ended_on < s.started_on) throw new HttpError(422, "The end date cannot be before the symptom started.");
  if (b.ended_on !== null) pastDay(b.ended_on, c.who, true);
  return symptomJson(await update("symptoms", s.id, given(b, "ended_on", "add_to_visit", "severity")), c.who);
});

// Imports: one total per day and type. Raw samples with times are refused ------------------------------------------------
const FIELD: Record<string, string> = { steps: "steps", sleep: "sleep_hours", heart_rate: "resting_hr" }, RANGE: Record<string, [number, number]> = { steps: [0, 100000], sleep: [0, 24], heart_rate: [20, 250], workout: [1, 600] };
function dailyTotal(v: unknown, f: string): Row {
  const t = parse({ date: need(day), type: need(one("steps", "sleep", "heart_rate", "workout")), value: need(number(-Infinity, Infinity)), intensity: opt(one("light", "moderate", "vigorous")) }, v, f, true), [lo, hi] = RANGE[t.type];
  if (t.value < lo || t.value > hi) throw new HttpError(422, `Check the ${f}: value error, ${t.type} total must be between ${lo} and ${hi}.`);
  return t;
}
on("POST", "/profiles/{pid}/imports", async (c) => {
  const { who } = c, b = await c.body({ source: need(text(0, 60, /^[a-z][a-z0-9_]{1,29}$/)), totals: need(many(dailyTotal, 1500, 1)) }, { strict: true }), totals = b.totals as Row[];
  if (new Set(totals.map((t) => `${t.date} ${t.type}`)).size !== totals.length) throw new HttpError(422, "Send one total per day for each type. Add up the readings for each day first.");
  if (totals.some((t) => t.date > who.today)) throw new HttpError(422, "An imported day is in the future. Check the file and try again.");
  if (b.source === "manual") throw new HttpError(422, "Choose the app the file came from.");
  const days = uniq(totals.map((t) => t.date)).sort(), cid = (d: string) => `import:${b.source}:${d}`;
  let added = 0, updated = 0, duplicates = 0, kept = 0;
  await sql.begin(async (db: Sql) => {
    const old = await db`select * from daily_logs where profile_id = ${who.id} and log_date between ${days[0]} and ${days.at(-1)!} for update`;
    const oldWorkouts = await db`select * from workouts where profile_id = ${who.id} and client_id = any(${days.map(cid)}::text[]) for update`;
    const logs = new Map<string, Row>(old.map((l: Row) => [l.log_date, l])), changed = new Map<string, Row>(), workouts: Row[] = [];
    for (const t of totals) {
      if (t.type === "workout") {
        const w = oldWorkouts.find((x: Row) => x.client_id === cid(t.date)), minutes = round(t.value);
        if (w && w.minutes === minutes && w.intensity === (t.intensity ?? w.intensity)) {
          duplicates++;
          continue;
        }
        if (w) updated++;
        else added++;
        const title = `Workouts from ${b.source.replaceAll("_", " ").replace(/[a-z]+/g, (x: string) => x[0].toUpperCase() + x.slice(1))}`;
        workouts.push({ profile_id: who.id, client_id: cid(t.date), done_on: t.date, kind: "other", title, minutes, intensity: t.intensity ?? w?.intensity ?? "moderate", source: "import" });
        continue;
      }
      const field = FIELD[t.type], value = field === "steps" ? round(t.value) : round(t.value, 2), log = changed.get(t.date) ?? logs.get(t.date) ?? {};
      const now = log[field] ?? null, from = log.sources?.[field];
      if (now !== null && from !== b.source) kept++; // typed by hand or from another app
      else if (now === value) duplicates++;
      else {
        if (now === null) added++;
        else updated++;
        changed.set(t.date, { profile_id: who.id, log_date: t.date, steps: log.steps ?? null, sleep_hours: log.sleep_hours ?? null, resting_hr: log.resting_hr ?? null, [field]: value, sources: { ...(log.sources ?? {}), [field]: b.source } });
      }
    }
    if (changed.size) {
      const rows = [...changed.values()].map((r) => ({ ...r, sources: db.json(r.sources) }));
      await db`insert into daily_logs ${db(rows)} on conflict (profile_id, log_date) do update set steps = excluded.steps, sleep_hours = excluded.sleep_hours, resting_hr = excluded.resting_hr, sources = excluded.sources`;
    }
    if (workouts.length) await db`insert into workouts ${db(workouts)} on conflict (profile_id, client_id) do update set minutes = excluded.minutes, intensity = excluded.intensity`;
  });
  return { added, updated, duplicates, kept_existing: kept, days: days.length };
});

// Workouts --------------------------------------------------------------------------------------------------------------
const EFFORT = opt(int(1, 10)), LEVEL = one("beginner", "intermediate"), EQUIPMENT = ["none", "chair", "wall", "dumbbells", "band"];
const SET = { client_id: clientId, exercise_id: need(text(1, 60)), set_no: or(int(1, 50), 1), reps: opt(int(0, 500)), weight_kg: opt(number(0, 300)), seconds: opt(int(0, 7200)), effort: EFFORT, completed: or(bool, true) };
const setsOf = (ids: string[]) => sql`select * from workout_sets where workout_id = any(${ids}::uuid[]) order by set_no, created_at`;
function checkExercise(id: string) {
  if (!id.startsWith("custom:") && !D.EXERCISES.some((e: Row) => e.id === id)) throw new HttpError(422, "Pick an exercise from the library, or name your own starting with custom:.");
}
on("GET", "/exercises", (c) => {
  const q = c.query({ equipment: opt(one(...EQUIPMENT)), level: opt(LEVEL), max_minutes: opt(int(1, 120)) });
  return D.EXERCISES.filter((e: Row) => (q.equipment === null || e.equipment === q.equipment) && (q.level === null || e.level === q.level) && (q.max_minutes === null || e.minutes <= q.max_minutes));
});
on("GET", "/profiles/{pid}/workouts", async (c) => {
  const { days } = c.query({ days: or(int(1, 366), 28) });
  const rows = await sql`select * from workouts where profile_id = ${c.who.id} and done_on >= ${addDays(c.who.today, 1 - days)} order by done_on desc, created_at desc`, sets = await setsOf(rows.map((w: Row) => w.id));
  return rows.map((w: Row) => workoutJson(w, sets));
});
on("POST", "/profiles/{pid}/workouts", async (c) => {
  const { who } = c;
  const b = await c.body({ client_id: clientId, date: opt(day), kind: need(one("strength", "walk", "cardio", "mobility", "sport", "other")), title: need(text(1, 120)), minutes: need(int(1, 600)), intensity: or(one("light", "moderate", "vigorous"), "moderate"), effort: EFFORT, notes: opt(text(0, 1000)), sets: or(many(SET, 60), []) });
  const before = async () => {
    const w = await byClientId("workouts", who, b.client_id);
    return w ? workoutJson(w, await setsOf([w.id])) : null;
  };
  const existing = await before();
  if (existing) return existing;
  b.sets.forEach((s: Row) => checkExercise(s.exercise_id));
  const done_on = pastDay(b.date, who);
  try {
    const w = await sql.begin(async (db: Sql) => {
      const row = await insert("workouts", { profile_id: who.id, client_id: b.client_id, done_on, kind: b.kind, title: b.title.trim(), minutes: b.minutes, intensity: b.intensity, effort: b.effort, notes: b.notes, source: "manual" }, db);
      await insertAll("workout_sets", b.sets.map((s: Row) => ({ ...s, profile_id: who.id, workout_id: row.id })), db);
      return row;
    });
    return created(workoutJson(w, await setsOf([w.id])));
  } catch (e) {
    const other = isDuplicate(e) && await before();
    if (other) return other;
    throw e;
  }
});
on("POST", "/profiles/{pid}/workouts/{wid}/sets", async (c, wid) => {
  const b = await c.body(SET), w = await ownedRow("workouts", wid, c.who, "We could not find that workout. Refresh the page and try again.");
  const existing = await byClientId("workout_sets", c.who, b.client_id);
  if (existing) return setJson(existing);
  checkExercise(b.exercise_id);
  const [isNew, s] = await insertOnce("workout_sets", c.who, { ...b, workout_id: w.id });
  return saved(isNew, setJson(s));
});
on("GET", "/profiles/{pid}/workouts/week", (c) => activityWeek(c.who, c.query({ day: opt(day) }).day ?? c.who.today));

async function readyFor(who: Person): Promise<[Row, Row]> {
  const [logs, limits] = await Promise.all([who.logs(), limitsFor(who)]);
  const usual = between(logs, "log_date", addDays(who.today, -28), addDays(who.today, -1)).filter((l) => l.resting_hr !== null).map((l) => l.resting_hr as number);
  return [g.readiness(logs.find((l) => l.log_date === who.today), usual), limits];
}
/** For each exercise, one entry per workout: completed if every set was, with the hardest set's effort. */
async function sessions(who: Person): Promise<Map<string, Row[]>> {
  const rows = await sql`select s.*, w.id as workout from workout_sets s join workouts w on w.id = s.workout_id where w.profile_id = ${who.id} order by w.done_on, w.created_at, w.id, s.set_no, s.created_at`, out = new Map<string, Row[]>();
  for (const s of rows) {
    if (!out.has(s.exercise_id)) out.set(s.exercise_id, []);
    const list = out.get(s.exercise_id)!, last = list.at(-1);
    if (last && last.workout === s.workout) Object.assign(last, { completed: last.completed && s.completed, effort: s.effort === null ? last.effort : Math.max(s.effort, last.effort ?? 0), reps: s.reps, weight_kg: s.weight_kg });
    else list.push({ workout: s.workout, completed: s.completed, effort: s.effort, reps: s.reps, weight_kg: s.weight_kg });
  }
  return out;
}
function sentence(parts: string[]): string {
  if (!parts.length) return "";
  const s = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")}${parts.length > 2 ? ", and " : " and "}${parts.at(-1)}`;
  return `${s[0].toUpperCase()}${s.slice(1)}.`;
}
on("GET", "/profiles/{pid}/readiness", async ({ who }) => {
  const [r, limits] = await readyFor(who), none = limits.mode === "none";
  const level = r.level === "rest" ? "rest" : r.level === "go_lighter" || limits.mode === "light" ? "go_lighter" : "as_planned";
  let words = sentence(none ? limits.reasons : [...r.reasons, ...limits.reasons]);
  if (limits.mode === "light") words = `${words} ${limits.text}`.trim();
  const progressions: Row[] = [];
  if (limits.mode === "normal" && r.level === "as_planned") {
    for (const [exercise_id, list] of await sessions(who)) {
      const next = g.progression(list);
      if (next) progressions.push({ exercise_id, ...next });
    }
  }
  return { date: who.today, readiness: r, limits, headline: none ? limits.text : g.ruleTexts("readiness")[level], text: words, stop_signs: g.STOP_SIGNS, progressions };
});
on("GET", "/profiles/{pid}/workouts/plan", async (c) => {
  const q = c.query({ equipment: or(text(0, 60), "none"), minutes: or(int(5, 90), 25), level: or(LEVEL, "beginner") }), { minutes, level } = q;
  const gear = q.equipment.split(",").map((e: string) => e.trim()).filter(Boolean);
  if (gear.some((e: string) => !EQUIPMENT.includes(e))) throw new HttpError(422, "Choose equipment from: none, chair, wall, dumbbells, band.");
  const [[r, limits], done] = await Promise.all([readyFor(c.who), sessions(c.who)]), base = { minutes, level, equipment: gear, limits, readiness: r, stop_signs: g.STOP_SIGNS };
  if (limits.mode === "none") return { ...base, allowed: false, title: limits.text, items: [] };
  const light = limits.mode === "light" || r.level === "rest", lighter = light || r.level === "go_lighter", rank: Row = { strength: 0, cardio: 1, mobility: 2 };
  const pool = D.EXERCISES.filter((e: Row) => (e.equipment === "none" || gear.includes(e.equipment)) && (e.level === "beginner" || level !== "beginner") && (!light || e.intensity === "light")).sort(by<Row>((e) => rank[e.kind], (e) => e.level !== level, (e) => e.id));
  let used = 0;
  const chosen: Row[] = pool.filter((e: Row) => used + e.minutes <= minutes && (used += e.minutes));
  const items = chosen.map((e) => {
    const last = e.equipment === "dumbbells" ? done.get(e.id)?.at(-1)?.weight_kg || null : null;
    const lower = lighter && last;
    return { exercise: e, sets: lighter ? Math.max(1, e.sets - 1) : e.sets, reps: e.reps, seconds: e.seconds, weight_kg: lower ? Math.max(1, round(last * 0.75)) : last, note: lower ? `Planned ${num(last)} kg, lowered for today.` : null };
  });
  return { ...base, allowed: true, title: `${light ? "Light movement" : chosen.some((e) => e.kind === "strength") ? "Strength" : "Movement"}, ${used} minutes`, items };
});

// Goals --------------------------------------------------------------------------------------------------------------------
const MAX_GOALS = 3, NO_GOAL = "We could not find that goal. Refresh the page and try again.";
async function roomForGoal(who: Person) {
  if ((await who.goals()).filter((x) => x.active).length >= MAX_GOALS) throw new HttpError(409, "You already have 3 active goals. Finish or pause one before adding another.");
}
on("GET", "/profiles/{pid}/goals", async ({ who }) => {
  const rows = await who.goals();
  return { goals: await Promise.all(rows.map((x) => goalJson(x, who))), active_count: rows.filter((x) => x.active).length, max_active: MAX_GOALS, why: g.ruleTexts("who_weekly_activity").why, rule: g.ref("who_weekly_activity") };
});
on("POST", "/profiles/{pid}/goals", async (c) => {
  const b = await c.body({ title: need(text(1, 120)), kind: or(one("activity_minutes", "sleep_nights", "custom"), "custom"), target: opt(number(0, 1000, false, true)), per_week: opt(int(1, 7)), reason: opt(text(0, 300)), linked_marker: opt(text(0, 40)) });
  await roomForGoal(c.who);
  if (b.kind === "sleep_nights" && b.target > 24) throw new HttpError(422, "Sleep goals are in hours a night. Enter 24 or less.");
  const goal = await insert("goals", { ...b, profile_id: c.who.id });
  c.who.changed(); // this week's target may be the new one
  return created(await goalJson(goal, c.who));
});
on("PATCH", "/profiles/{pid}/goals/{gid}", async (c, gid) => {
  const b = await c.body({ title: opt(text(1, 120)), target: opt(number(0, 1000, false, true)), reason: opt(text(0, 300)), active: opt(bool) }), goal = await ownedRow("goals", gid, c.who, NO_GOAL);
  if (b.active && !goal.active) await roomForGoal(c.who);
  const row = await update("goals", goal.id, { ...given(b, "title", "target", "reason", "active"), ...(b.active === null ? {} : { ended_at: b.active ? null : nowIso() }) });
  c.who.changed();
  return goalJson(row, c.who);
});
on("DELETE", "/profiles/{pid}/goals/{gid}", async (c, gid) => {
  await sql`delete from goals where id = ${(await ownedRow("goals", gid, c.who, NO_GOAL)).id}`;
});

// Recovery plans: steps typed from the person's own clinic's sheet, each confirmed before it is used ------------------------------
const STEP = { title: need(text(1, 120)), detail: opt(text(0, 300)), slot: or(one("morning", "afternoon", "evening", "any"), "any") }, SIGNS = or(many(text(0, 5000), 20), []);
const getPlan = (c: Ctx, id: string) => ownedRow("recovery_plans", id, c.who, "We could not find that recovery plan. Refresh the page and try again.");
async function plans(rows: Row[], who: Person): Promise<Row[]> {
  const ids = rows.map((r) => r.id);
  const [steps, logs] = await Promise.all([sql`select * from recovery_steps where plan_id = any(${ids}::uuid[]) order by position, created_at`, sql`select * from pain_logs where plan_id = any(${ids}::uuid[]) order by log_date`]);
  return rows.map((r) => planJson(r, steps, logs, who.today));
}
const planOut = async (row: Row, who: Person) => (await plans([row], who))[0];
async function getStep(plan: Row, id: string): Promise<Row> {
  const step = (await sql`select * from recovery_steps where plan_id = ${plan.id}`).find((s: Row) => s.id === id);
  if (!step) throw new HttpError(404, "We could not find that step. Refresh the page and try again.");
  return step;
}
/** The day's log, locked so two taps at once cannot lose each other's ticks. `isNew` says it was made now. */
async function changeDay(plan: Row, who: Person, date: string, change: (log: Row) => Row): Promise<boolean> {
  return await sql.begin(async (db: Sql) => {
    const made = await db`insert into pain_logs ${db({ profile_id: who.id, plan_id: plan.id, log_date: date, warning_signs: db.json([]), steps_done: db.json([]) })} on conflict (plan_id, log_date) do nothing returning id`;
    const [log] = await db`select * from pain_logs where plan_id = ${plan.id} and log_date = ${date} for update`;
    await update("pain_logs", log.id, change(log), db);
    return made.length > 0;
  });
}
on("GET", "/profiles/{pid}/recovery-plans", async ({ who }) => plans(await sql`select * from recovery_plans where profile_id = ${who.id} order by status, starts_on desc`, who));
on("POST", "/profiles/{pid}/recovery-plans", async (c) => {
  const { who } = c;
  const { steps, ...b } = await c.body({ title: need(text(1, 120)), clinic_name: opt(text(0, 120)), clinic_phone: opt(text(0, 40)), clinician_name: opt(text(0, 120)), starts_on: opt(day), days: need(int(1, 365)), original_text: opt(text(0, 5000)), source_note: opt(text(0, 200)), warning_signs: SIGNS, steps: or(many(STEP, 30), []) });
  const plan = await sql.begin(async (db: Sql) => {
    const row = await insert("recovery_plans", { ...b, profile_id: who.id, title: b.title.trim(), starts_on: b.starts_on ?? who.today, warning_signs: b.warning_signs.map((w: string) => w.trim()).filter(Boolean) }, db);
    await insertAll("recovery_steps", steps.map((s: Row, position: number) => ({ ...s, title: s.title.trim(), profile_id: who.id, plan_id: row.id, position, confirmed: false })), db);
    return row;
  });
  return created(await planOut(plan, who));
});
on("GET", "/profiles/{pid}/recovery-plans/{plan}", async (c, id) => planOut(await getPlan(c, id), c.who));
on("POST", "/profiles/{pid}/recovery-plans/{plan}/steps", async (c, id) => {
  const b = await c.body(STEP), plan = await getPlan(c, id), [{ n }] = await sql`select count(*)::int as n from recovery_steps where plan_id = ${plan.id}`;
  const s = await insert("recovery_steps", { ...b, title: b.title.trim(), profile_id: c.who.id, plan_id: plan.id, position: n, confirmed: false });
  return created({ id: s.id, title: s.title, detail: s.detail, slot: s.slot, position: s.position, confirmed: false, done_today: false });
});
on("POST", "/profiles/{pid}/recovery-plans/{plan}/steps/{step}/confirm", async (c, id, stepId) => {
  const plan = await getPlan(c, id);
  await update("recovery_steps", (await getStep(plan, stepId)).id, { confirmed: true });
  return planOut(plan, c.who);
});
on("POST", "/profiles/{pid}/recovery-plans/{plan}/steps/{step}/done", async (c, id, stepId) => {
  const b = await c.body({ done: or(bool, true), date: opt(day) }, { optional: true }), plan = await getPlan(c, id), step = await getStep(plan, stepId);
  if (!step.confirmed) throw new HttpError(409, "Confirm this step against your clinic's sheet before ticking it off.");
  await changeDay(plan, c.who, pastDay(b.date, c.who), (log) => {
    const others = (log.steps_done ?? []).filter((s: string) => s !== step.id);
    return { steps_done: b.done ? [...others, step.id] : others };
  });
  return planOut(plan, c.who);
});
on("POST", "/profiles/{pid}/recovery-plans/{plan}/pain", async (c, id) => {
  const { who } = c, b = await c.body({ client_id: clientId, date: opt(day), pain: opt(int(0, 10)), warning_signs: SIGNS, notes: opt(text(0, 1000)) });
  const found = g.detectEmergency(b.notes); // before saving
  if (found) return { saved: false, urgent: g.urgentResponse(found.kind, found.matched), plan: null };
  const plan = await getPlan(c, id);
  if (await byClientId("pain_logs", who, b.client_id)) return { saved: true, urgent: null, plan: await planOut(plan, who) };
  if (b.warning_signs.some((w: string) => !(plan.warning_signs ?? []).includes(w))) throw new HttpError(422, "Tick only the warning signs listed on your clinic's sheet.");
  const isNew = await changeDay(plan, who, pastDay(b.date, who), (log) => ({
    ...given(b, "pain"), warning_signs: uniq([...(log.warning_signs ?? []), ...b.warning_signs]), ...(b.notes ? { notes: b.notes } : {}), ...(b.client_id && !log.client_id ? { client_id: b.client_id } : {}),
  }));
  return saved(isNew, { saved: true, urgent: null, plan: await planOut(plan, who) });
});

// Check-ups -----------------------------------------------------------------------------------------------------------------------
on("GET", "/guidance", () => Object.values(D.RULES), "anyone");
function checkUpJson(c: Row, today: string): Row {
  const subtitle = c.done_on ? fmtDay(c.done_on, true) : !c.due_on ? c.note || "No visit recorded yet" : c.due_on <= today ? `Was due ${fmtDay(c.due_on)}` : `Due ${fmtDay(c.due_on, true)}`;
  return { id: c.id, title: c.title, subtitle, kind: c.kind, due_on: c.due_on, done_on: c.done_on, source: c.source, rule: null };
}
function checkDone(b: Row, who: Person) {
  if (b.done_on && b.done_on > who.today) throw new HttpError(422, "The done date cannot be in the future.");
}
on("GET", "/profiles/{pid}/check-ups", async ({ who }) => {
  const { today } = who, due: Row[] = [], upcoming: Row[] = [], done: Row[] = [];
  const [rows, reminders, results, [recent]] = await Promise.all([who.checkUps(), who.reminders(), who.results(), sql`select 1 as yes from vitals where profile_id = ${who.id} and systolic is not null and taken_at >= ${iso(Date.now() - 365 * DAY)} limit 1`]);
  for (const r of reminders.filter((r) => r.done_at === null)) {
    const item = { id: r.id, title: r.title, kind: "other", due_on: r.due_on, done_on: null, source: "reminder", rule: null };
    if (r.due_on <= today) due.push({ ...item, subtitle: `Was due ${fmtDay(r.due_on)}` });
    else upcoming.push({ ...item, subtitle: `Due ${fmtDay(r.due_on, true)}${r.note ? `, ${r.note}` : ""}` }); // this is the only screen that lists reminders, so none may be left out
  }
  for (const c of rows) {
    const out = checkUpJson(c, today);
    if (c.done_on) daysBetween(c.done_on, today) <= 365 && done.push(out);
    else if (!c.due_on || c.due_on <= today) due.push(out);
    else upcoming.push(out);
  }
  const sugar = results.some((r) => ["hba1c", "glucose_fasting"].includes(r.marker_code) && daysBetween(r.taken_on, today) <= 365), have = new Set(rows.map((c) => c.title.toLowerCase()));
  const ask = g.programmeCheckups(who.age, who.p.sex, Boolean(recent), sugar).filter((x) => !have.has(x.title.toLowerCase())).map((x) => ({ id: null, title: x.title, subtitle: x.subtitle, kind: "screening", due_on: null, done_on: null, source: "programme", rule: x.rule }));
  return { due_now: due, ask_next_visit: ask, done: done.sort(newestFirst("done_on")), upcoming: upcoming.sort(by((x) => x.due_on)), intro: "Reminders based on your age, sex and results. Your clinic decides what you need." };
});
on("POST", "/profiles/{pid}/check-ups", async (c) => {
  const b = await c.body({ title: need(text(1, 120)), kind: or(text(0, 20, /^(test|visit|screening|vaccine|other)$/), "other"), due_on: opt(day), done_on: opt(day), note: opt(text(0, 300)) });
  checkDone(b, c.who);
  return created(checkUpJson(await insert("check_ups", { ...b, profile_id: c.who.id, title: b.title.trim(), source: "user" }), c.who.today));
});
on("PATCH", "/profiles/{pid}/check-ups/{cid}", async (c, cid) => {
  const b = await c.body({ title: opt(text(1, 120)), due_on: opt(day), done_on: opt(day), note: opt(text(0, 300)) }), row = await ownedRow("check_ups", cid, c.who, "We could not find that check-up. Refresh the page and try again.");
  checkDone(b, c.who);
  return checkUpJson(await update("check_ups", row.id, given(b, "title", "due_on", "done_on", "note")), c.who.today);
});

// Visits ------------------------------------------------------------------------------------------------------------------------------
const NUMBERS: Row = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, twelve: 12 }, LENGTH: Row = { day: 1, week: 7, month: 30, year: 365 };
const WHEN = /\b(?:in|after|within)\s+(\d{1,3}|a|an|one|two|three|four|five|six|eight|twelve)\s+(day|week|month|year)s?\b|\bnext\s+(week|month|year)\b/i;
/** "Repeat HbA1c in 3 months" becomes a suggested reminder. Nothing is made until the person confirms it. */
function proposeReminders(notes: string, visitDay: string): Row[] {
  return notes.split(/[\n.;]+/).flatMap((piece) => {
    const m = piece.match(WHEN);
    if (!m) return [];
    const n = m[3] ? 1 : /^\d/.test(m[1]) ? Number(m[1]) : NUMBERS[m[1].toLowerCase()], days = n * LENGTH[(m[3] ?? m[2]).toLowerCase()];
    const title = (piece.slice(0, m.index) + piece.slice(m.index! + m[0].length)).replace(/\s+/g, " ").replace(/^[ ,\-:•*]+|[ ,\-:•*]+$/g, "");
    return title ? [{ title: title[0].toUpperCase() + title.slice(1), due_on: addDays(visitDay, days) }] : [];
  });
}
const getVisit = (c: Ctx, id: string) => ownedRow("visits", id, c.who, "We could not find that visit. Refresh the page and try again.");
async function getQuestion(c: Ctx, vid: string, qid: string): Promise<Row> {
  const v = await getVisit(c, vid), q = (await c.who.questions()).find((x) => x.visit_id === v.id && x.id === qid);
  if (!q) throw new HttpError(404, "We could not find that question. Refresh the page and try again.");
  return q;
}
on("GET", "/profiles/{pid}/visits", async ({ who }) => {
  const [visits, questions] = await Promise.all([who.visits(), who.questions()]);
  return visits.map((v) => visitJson(v, questions, who));
});
on("POST", "/profiles/{pid}/visits", async (c) => {
  const b = await c.body({ title: need(text(1, 120)), clinician: opt(text(0, 120)), place: opt(text(0, 200)), starts_at: need(moment) }), t = b.starts_at;
  const starts = t.zoned ? t.at : localMoment(t.date, t.hour, t.minute, c.who.p, t.second); // without a time zone, it is the person's own
  return created(visitJson(await insert("visits", { ...b, profile_id: c.who.id, title: b.title.trim(), starts_at: iso(starts) }), [], c.who));
});
on("GET", "/profiles/{pid}/visits/{vid}/prep", async (c, vid) => {
  const { who } = c, { today } = who, v = await getVisit(c, vid);
  const [reports, alerts, questions, limits, bp, symptoms, meds, doses] = await Promise.all([who.reports(), alertsFor(who), who.questions(), limitsFor(who), bpWeek(who), who.symptoms(), who.medicines(), who.doses()]);
  const latest = reports.find((r) => r.status === "confirmed"), changed = latest ? alerts.filter((a) => a.report_id === latest.id) : [];
  const have = new Set(questions.filter((q) => q.visit_id === v.id).map((q) => q.text.trim().toLowerCase())), ideas: [string, string][] = [];
  if (latest) for (const q of (await explain(who, latest)).questions) if (!have.has(q.toLowerCase())) ideas.push([q, "report"]);
  if (limits.mode === "light" && !have.has("can i do harder workouts?")) ideas.push(["Can I do harder workouts?", "workout"]);
  const taken = meds.filter((m) => stillTaken(m, today)).map((m) => medicineJson(m, doses, today));
  const noted = symptoms.filter((s) => s.add_to_visit || (s.ended_on === null && daysBetween(s.started_on, today) <= 60)), one = changed.length === 1;
  const packed = [
    { key: "what_changed", title: "What changed", subtitle: changed.length ? `${changed.length} result${one ? "" : "s"} need${one ? "s" : ""} attention` : "Nothing new needs attention" },
    { key: "bp_week", title: "Blood pressure week", subtitle: bp.average ? `Average ${bp.average.systolic}/${bp.average.diastolic} mmHg` : bp.started ? `Ready on ${fmtDay(bp.ready_on)}` : "Not started" },
    { key: "symptoms", title: "Symptoms", subtitle: noted.length ? `${noted[0].description}${daysBetween(noted[0].started_on, today) > 7 ? ", over a week" : ""}` : "None noted" },
    { key: "medicines", title: "Medicines", subtitle: `${taken.length}, with doses taken` },
  ];
  return {
    visit: visitJson(v, questions, who), intro: `${v.title}. Everything below fits on one page.`,
    suggested_questions: ideas.map(([words, source], i) => ({ id: `suggested-${i}`, text: words, source, source_label: source === "report" ? "From your report" : "From your workout plan", chosen: false, position: 100 + i })),
    packed, what_changed: changed.map((a) => ({ level: a.level, rule: a.rule, title: a.title, text: a.text })), bp_week: bp, symptoms: await Promise.all(noted.map((s) => symptomJson(s, who))), medicines: taken,
  };
});
on("POST", "/profiles/{pid}/visits/{vid}/questions", async (c, vid) => {
  const b = await c.body({ text: need(text(1, 300)), source: or(text(0, 20, /^(report|workout|symptom|ask|user)$/), "user"), chosen: or(bool, true) }), v = await getVisit(c, vid);
  const position = (await c.who.questions()).filter((q) => q.visit_id === v.id).length;
  return created(questionJson(await insert("visit_questions", { ...b, text: b.text.trim(), profile_id: c.who.id, visit_id: v.id, position })));
});
on("PATCH", "/profiles/{pid}/visits/{vid}/questions/{qid}", async (c, vid, qid) => {
  const b = await c.body({ text: opt(text(1, 300)), chosen: opt(bool), position: opt(int(0, 100)) });
  return questionJson(await update("visit_questions", (await getQuestion(c, vid, qid)).id, given(b, "text", "chosen", "position")));
});
on("DELETE", "/profiles/{pid}/visits/{vid}/questions/{qid}", async (c, vid, qid) => {
  await sql`delete from visit_questions where id = ${(await getQuestion(c, vid, qid)).id}`;
});
on("POST", "/profiles/{pid}/visits/{vid}/after", async (c, vid) => {
  const b = await c.body({ notes: need(text(1, 4000)) }), v = await getVisit(c, vid), after_notes = b.notes.trim();
  const row = await update("visits", v.id, { after_notes, after_recorded_at: nowIso(), proposed_reminders: proposeReminders(after_notes, localDate(v.starts_at, c.who.p)) });
  return visitJson(row, await c.who.questions(), c.who);
});
on("POST", "/profiles/{pid}/visits/{vid}/reminders", async (c, vid) => {
  const b = await c.body({ reminders: or(many({ title: need(text(1, 200)), due_on: need(day) }, 20), []) }), v = await getVisit(c, vid);
  const made: Row[] = await sql.begin(async (db: Sql) => {
    const rows = [];
    for (const r of b.reminders) rows.push(await insert("reminders", { profile_id: c.who.id, title: r.title.trim(), due_on: r.due_on, source: "visit", visit_id: v.id, note: `From your ${v.title.toLowerCase()} visit` }, db));
    await update("visits", v.id, { proposed_reminders: [] }, db);
    return rows;
  });
  return created(made.map((r) => reminderJson(r, c.who.today)));
});

// Emergency card: typed by the person, and never on a public or shared page ----------------------------------------------------------------
on("GET", "/profiles/{pid}/emergency-card", ({ who }) => cardJson(who));
on("PUT", "/profiles/{pid}/emergency-card", async (c) => {
  const contact = { name: need(text(0, 200)), relation: opt(text(0, 200)), phone: opt(text(0, 200)) };
  const b = await c.body({ blood_group: opt(text(0, 12)), allergies: opt(text(0, 300)), conditions: opt(text(0, 300)), medicines: opt(text(0, 500)), contacts: or(many(contact, 3), []), notes: opt(text(0, 500)) }), t = nowIso();
  const row = { ...Object.fromEntries(["blood_group", "allergies", "conditions", "medicines", "notes"].map((k) => [k, (b[k] ?? "").trim() || null])), contacts: sql.json(b.contacts), reviewed_at: t, updated_at: t };
  await sql`insert into emergency_cards ${sql({ profile_id: c.who.id, ...row })} on conflict (profile_id) do update set ${sql(row)}`;
  return cardJson(c.who);
});
on("POST", "/profiles/{pid}/emergency-card/reviewed", async ({ who }) => {
  if (!(await sql`update emergency_cards set reviewed_at = now() where profile_id = ${who.id} returning id`).length) throw new HttpError(404, "There is no emergency card yet. Fill it in first.");
  return cardJson(who);
});

// Patterns: only the person's own days, and never medicines against results --------------------------------------------------------------------
on("GET", "/profiles/{pid}/patterns", async ({ who }) => {
  const LENGTH = 60, WALK_STEPS = 6000, WALK_MINUTES = 20, start = addDays(who.today, -LENGTH);
  const [allLogs, workouts, allMeds, taken] = await Promise.all([who.logs(), who.workouts(), who.medicines(), who.doses()]), logs = new Map(allLogs.map((l) => [l.log_date, l])), walks = new Map<string, number>();
  for (const w of workouts) if (w.kind === "walk" || (w.kind === "cardio" && w.intensity !== "light")) walks.set(w.done_on, (walks.get(w.done_on) ?? 0) + w.minutes);
  const days = Array.from({ length: LENGTH + 1 }, (_, i) => addDays(start, i)), rows = days.map((date) => {
    const log = logs.get(date), next = date < who.today ? logs.get(addDays(date, 1)) : undefined, minutes = walks.get(date) ?? 0;
    const walked = log && log.steps !== null ? log.steps >= WALK_STEPS || minutes >= WALK_MINUTES : minutes ? minutes >= WALK_MINUTES : null;
    return { date, walked, sleep_after: next?.sleep_hours ?? null, sleep_hours: log?.sleep_hours ?? null, resting_hr: log?.resting_hr ?? null };
  });
  const had = new Set(taken.map((d) => `${d.medicine_id} ${d.taken_on}`)); // up to yesterday: today's dose may still be taken
  const doses = allMeds.filter((m) => m.time_of_day).flatMap((m) => days.slice(0, LENGTH).filter((d) => medicineDue(m, d)).map((date) => ({ date, slot: m.time_of_day, taken: had.has(`${m.id} ${date}`) })));
  const out = g.findPatterns(rows, doses), left = out.min_days - out.logged_days;
  return { ...out, locked_text: left > 0 ? `Log ${left} more days to see your patterns. You have ${out.logged_days} so far.` : null };
});

// Sunday review ---------------------------------------------------------------------------------------------------------------------------------
on("GET", "/profiles/{pid}/sunday-review", async (c) => {
  const { who } = c, { today, p } = who, start = weekStart(c.query({ day: opt(day) }).day ?? today), end = addDays(start, 6), last = end < today ? end : today, before = addDays(start, -7);
  const [both, workouts, act, prevAct, meds, doses, bps, symptoms, reports, bp, limits, coming] = await Promise.all([
    weekRows(who, "daily_logs", before, end), weekRows(who, "workouts", start, end), activityWeek(who, start), activityWeek(who, before), who.medicines(),
    sql`select d.* from dose_logs d join medicines m on m.id = d.medicine_id where m.profile_id = ${who.id} and d.taken_on between ${start} and ${end}`,
    sql`select taken_at from vitals where profile_id = ${who.id} and systolic is not null and taken_at between ${iso(Date.parse(start) - DAY)} and ${iso(Date.parse(end) + 2 * DAY)}`,
    who.symptoms(), who.reports(), bpWeek(who), limitsFor(who), comingUp(who, 14),
  ]);
  const logs = between(both, "log_date", start, end), prev = between(both, "log_date", before, addDays(start, -1)), inWeek = (at: string) => localDate(at, p) >= start && localDate(at, p) <= end;
  let expected = 0, taken = 0;
  for (const m of meds) {
    for (let d = start; d <= last; d = addDays(d, 1)) {
      if (!medicineDue(m, d)) continue;
      expected++;
      if (doses.some((x: Row) => x.medicine_id === m.id && x.taken_on === d)) taken++;
    }
  }
  const nights = logs.filter((l) => l.sleep_hours !== null && l.sleep_hours >= 7).length, checkIns = logs.filter((l) => l.checked_in_at).length, changed: Row[] = [];
  const avg = (rows: Row[], key: string) => {
    const xs = rows.filter((l) => l[key] !== null).map((l) => l[key] as number);
    return xs.length ? mean(xs) : null;
  };
  const say = (title: string, now: number, then: number, was: string, is: string) => changed.push({ title, text: `${is}, ${now > then ? "up" : "down"} from ${was} the week before.` });
  const [sleep, sleepWas, heart, heartWas] = [avg(logs, "sleep_hours"), avg(prev, "sleep_hours"), avg(logs, "resting_hr"), avg(prev, "resting_hr")];
  if (sleep !== null && sleepWas !== null && round(sleep, 2) !== round(sleepWas, 2)) say("Sleep", sleep, sleepWas, sleepText(sleepWas), `Average ${sleepText(sleep)} a night`);
  if (act.counted_minutes !== prevAct.counted_minutes) say("Movement", act.counted_minutes, prevAct.counted_minutes, String(prevAct.counted_minutes), `${act.counted_minutes} minutes`);
  if (heart !== null && heartWas !== null && round(heart) !== round(heartWas)) say("Resting heart rate", heart, heartWas, String(round(heartWas)), `Average ${round(heart)} bpm`);
  for (const r of reports) if (r.status === "confirmed" && r.confirmed_at && inWeek(r.confirmed_at)) changed.push({ title: "New report", text: `${r.lab_name || "A lab report"} was added and confirmed.` });
  return {
    week_start: start, week_end: end,
    logged: { check_ins: checkIns, workouts: workouts.length, counted_minutes: act.counted_minutes, bp_readings: bps.filter((v: Row) => inWeek(v.taken_at)).length, doses_taken: taken, doses_expected: expected, symptoms: between(symptoms, "started_on", start, end).length, nights_7h: nights },
    changed, suggestion: { title: "One suggestion", labs: null, days_ago: null, ...g.sundaySuggestion(act, bp, nights, checkIns, limits.mode) }, coming_up: coming.filter((x) => x.date <= addDays(end, 7)),
  };
});

// Search -------------------------------------------------------------------------------------------------------------------------------------------
on("GET", "/profiles/{pid}/search", async (c) => {
  const { who } = c, { q } = c.query({ q: need(text(2, 100)) }), needle = q.trim().toLowerCase(), hits: Row[] = [];
  const has = (...texts: (string | null)[]) => texts.some((t) => t?.toLowerCase().includes(needle));
  const snip = (t: string | null) => {
    const i = t?.toLowerCase().indexOf(needle) ?? -1;
    if (!t || i < 0) return t?.slice(0, 120) || null;
    const from = Math.max(0, i - 40), to = i + needle.length + 60;
    return `${from ? "..." : ""}${t.slice(from, to)}${to < t.length ? "..." : ""}`;
  };
  const [reports, results, visits, questions, events, meds, symptoms] = await Promise.all([who.reports(), who.results(), who.visits(), who.questions(), sql`select * from events where profile_id = ${who.id}`, who.medicines(), who.symptoms()]);
  for (const r of reports) if (has(r.lab_name, r.filename)) hits.push({ kind: "report", id: r.id, title: r.lab_name || r.filename, snippet: r.filename, date: r.taken_on, link: `/report?id=${r.id}` });
  const seen = new Set<string>(), labs = new Map(reports.map((r) => [r.id, r.lab_name]));
  for (const x of [...results].sort(newestFirst("taken_on"))) {
    const m = Object.hasOwn(MARKERS, x.marker_code) ? MARKERS[x.marker_code] : null, name = m?.name ?? x.raw_name, key = `${x.marker_code} ${x.report_id}`;
    if (seen.has(key) || !has(name, x.raw_name)) continue;
    seen.add(key);
    hits.push({ kind: "result", id: x.id, title: `${name} ${m ? fmt(x.marker_code, x.value) : x.raw_value} ${x.unit ?? ""}`.trim(), snippet: labs.get(x.report_id) ?? null, date: x.taken_on, link: `/report?id=${x.report_id}` });
  }
  for (const v of visits) {
    const date = localDate(v.starts_at, who.p), link = `/visit?id=${v.id}`;
    if (has(v.title, v.clinician, v.place, v.after_notes)) hits.push({ kind: "visit", id: v.id, title: v.title, snippet: snip(v.after_notes) || v.clinician, date, link });
    for (const x of questions) if (x.visit_id === v.id && has(x.text)) hits.push({ kind: "visit_question", id: x.id, title: x.text, snippet: v.title, date, link });
  }
  for (const e of events) if (has(e.title, e.notes)) hits.push({ kind: "note", id: e.id, title: e.title, snippet: snip(e.notes), date: e.happened_on, link: "/timeline" });
  for (const m of meds) if (has(m.name, m.dose, m.schedule)) hits.push({ kind: "medicine", id: m.id, title: m.name, snippet: [m.dose, m.schedule].filter(Boolean).join(", ") || null, date: m.started_on, link: "/alerts" });
  for (const s of symptoms) if (has(s.description)) hits.push({ kind: "symptom", id: s.id, title: s.description, snippet: s.severity, date: s.started_on, link: "/track/symptoms" });
  return { query: q, hits: hits.sort(newestFirst("date")).slice(0, 50) };
});

// Report explained: three things to know, what can affect results, and questions to ask ------------------------------------------------------------------
async function explain(who: Person, report: Row): Promise<Row> {
  const [all, reports] = await Promise.all([who.results(), who.reports()]), items: Row[] = [], notices: Row[] = [], labs = new Set<string | null>(), lab = new Map(reports.map((r) => [r.id, r.lab_name]));
  const rows = all.filter((r) => r.report_id === report.id && Object.hasOwn(MARKERS, r.marker_code)), of = (code: string) => rows.findLast((r) => r.marker_code === code);
  for (const r of rows) {
    const m = MARKERS[r.marker_code], series = all.filter((x) => x.marker_code === r.marker_code && x.taken_on <= r.taken_on), prev = series.findLast((x) => x.taken_on < r.taken_on);
    const [a, b, z] = [...series.filter((x) => x.report_id !== r.report_id).map((x) => x.value), r.value].slice(-3), shown = fmt(r.marker_code, r.value);
    items.push({
      code: r.marker_code, name: m.name, value: r.value, value_text: r.unit === "%" ? `${shown}%` : `${shown} ${r.unit}`.trim(), unit: r.unit, status: r.status, ref_low: r.ref_low, ref_high: r.ref_high, bad: m.bad, about: m.about,
      prev_value: prev?.value ?? null, prev_text: prev ? fmt(r.marker_code, prev.value) : null, prev_status: prev?.status ?? null, rising: z !== undefined && a < b && b < z, min_change: m.min_change,
      extra: r.marker_code === "hba1c" ? `That is an average sugar of about ${g.eag(r.value).value} mg/dL.` : null,
    });
    const notice = g.repeatTestNotice(m.name, r.taken_on, who.today);
    if (notice) notices.push(notice);
    if (prev && lab.has(prev.report_id) && report.lab_name) labs.add(lab.get(prev.report_id)!);
  }
  const derived: Row[] = [], a1c = of("hba1c"), total = of("total_cholesterol"), hdl = of("hdl");
  if (a1c) derived.push(g.eag(a1c.value));
  if (total && hdl) derived.push(g.nonHdl(total.value, hdl.value));
  const different = [...labs].map((l) => g.differentLabNotice(l, report.lab_name)).find(Boolean) ?? null;
  return { report_id: report.id, lab_name: report.lab_name, taken_on: report.taken_on, ...g.reportExplained(items), derived, repeat_notices: notices.map(noticeJson), different_lab: noticeJson(different), mode: "template" };
}
on("GET", "/profiles/{pid}/reports/{rid}/explained", async (c, rid) => {
  const report = await ownedRow("reports", rid, c.who, "We could not find that report. Refresh the page and try again.");
  if (report.status !== "confirmed") throw new HttpError(409, "Confirm this report first, then we can explain it.");
  return explain(c.who, report);
});

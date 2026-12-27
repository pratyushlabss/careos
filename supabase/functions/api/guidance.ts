// The rules in backend/app/guidance.py. Texts and limits come from data.json; only the logic is written here.
// Nothing in this file reads AI or model output.
import { D, L } from "./data.ts";
import { addDays, cap, daysBetween, mean, median, num, Random, round, type Row } from "./py.ts";

const texts = (id: string): Row => D.RULES[id].texts;
export const NOT_A_DIAGNOSIS: string = D.NOT_A_DIAGNOSIS;
export const STOP_SIGNS: string = texts("workout_stop_signs").text;
export const ruleTexts = texts;
export function ref(id: string): Row {
  const { reason, source_name, source_url, review_date, clinician_reviewed } = D.RULES[id];
  return { id, reason, source_name, source_url, review_date, clinician_reviewed };
}

// Emergency words -------------------------------------------------------------------------------------
const words = (t: string) => t.toLowerCase().replace(/[\u2019']/g, "").replace(/[^a-z]+/g, " ").trim().split(" ").filter(Boolean);

/** Edit distance counting two swapped neighbouring letters as one edit. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
function like(word: string, target: string): boolean {
  if (word === target) return true;
  if (target.length < 4 || Math.abs(word.length - target.length) > 2) return false;
  return distance(word, target) <= (target.length >= 8 ? 2 : 1);
}
function hasPhrase(ws: string[], phrase: string): boolean {
  const p = phrase.split(" ");
  for (let i = 0; i + p.length <= ws.length; i++) if (p.every((t, k) => like(ws[i + k], t))) return true;
  return false;
}

export function detectEmergency(text?: string | null): { kind: "self_harm" | "emergency"; matched: string[] } | null {
  if (!text) return null;
  const ws = words(text);
  if (ws.some((w) => D.SELF_HARM_WORDS.includes(w)) || ws.join(" ").includes("self harm") || D.SELF_HARM_PHRASES.some((p: string) => hasPhrase(ws, p))) {
    return { kind: "self_harm", matched: ["self-harm"] };
  }
  const matched = Object.keys(D.EMERGENCY_WORDS).filter((s) => ws.some((w) => D.EMERGENCY_WORDS[s].includes(w)));
  for (const [sign, phrases] of Object.entries<string[]>(D.EMERGENCY_PHRASES)) {
    if (!matched.includes(sign) && phrases.some((p) => hasPhrase(ws, p))) matched.push(sign);
  }
  return matched.length ? { kind: "emergency", matched } : null;
}

export function urgentResponse(kind: string, matched: string[] = [], rule?: string): Row {
  const em = texts("emergency_words");
  if (kind === "self_harm") {
    const crisis = texts("self_harm");
    return { kind, title: crisis.title, text: `${em.text} ${crisis.text}`, call_now_for: em.call_now_for, matched, calls: [...D.CALLS_CRISIS, ...D.CALLS_EMERGENCY], rule: ref(rule ?? "self_harm") };
  }
  return { kind: "emergency", title: em.title, text: em.text, call_now_for: em.call_now_for, matched, calls: [...D.CALLS_EMERGENCY, ...D.CALLS_CRISIS], rule: ref(rule ?? "emergency_words") };
}

export function checkinUrgent(signs: Row, notes?: string | null): Row | null {
  const ticked = Object.keys(signs).filter((k) => signs[k] && D.CHECKIN_SIGNS[k]).map((k) => D.CHECKIN_SIGNS[k]);
  const found = detectEmergency(notes);
  if (found?.kind === "self_harm") return urgentResponse("self_harm", found.matched);
  if (ticked.length) return urgentResponse("emergency", [...ticked, ...(found?.matched ?? [])], "checkin_warning_signs");
  return found ? urgentResponse("emergency", found.matched) : null;
}

// Single readings ----------------------------------------------------------------------------------------
type N = number | null | undefined;
export const bpUrgent = (s: N, d: N) => (s != null && s >= L.BP_URGENT_SYSTOLIC) || (d != null && d >= L.BP_URGENT_DIASTOLIC);
export const spo2Urgent = (x: N) => x != null && x < L.SPO2_URGENT_BELOW;
export function readingUrgent(s: N, d: N, spo2: N): Row | null {
  if (bpUrgent(s, d)) {
    const bp = s != null && d != null ? `${num(s)}/${num(d)}` : "this reading";
    return { rule: ref("bp_very_high"), title: `Blood pressure ${bp} is very high`, text: `A blood pressure of ${bp} mmHg is very high. Sit quietly for five minutes and measure again. ${D.URGENT_TAIL}` };
  }
  if (spo2Urgent(spo2)) {
    return { rule: ref("spo2_low"), title: `Oxygen level ${num(spo2!)}% is low`, text: `An oxygen level of ${num(spo2!)}% is low. Check the reading again while resting. ${D.URGENT_TAIL}` };
  }
  return null;
}

// Blood pressure week ---------------------------------------------------------------------------------------
export function bpWeekSummary(readings: Row[], start: string | null, today: string): Row {
  const min = L.BP_WEEK_MIN_READINGS, len = L.BP_WEEK_DAYS, rule = ref("bp_week_average");
  if (!start) {
    return { started: false, start: null, day: 0, days: [], readings_after_day1: 0, needed: min, average: null, complete: false, ready_on: null, text: "Start on any day. Take two readings each morning and evening for 7 days.", rule };
  }
  const day = Math.min(daysBetween(start, today) + 1, len + 1);
  const days = Array.from({ length: len }, (_, i) => {
    const date = addDays(start, i), on = readings.filter((r) => r.date === date);
    return { day: i + 1, date, morning: on.filter((r) => r.session === "morning").length, evening: on.filter((r) => r.session === "evening").length };
  });
  const later = readings.filter((r) => r.date > start && r.date < addDays(start, len));
  const n = later.length;
  const average = n >= min ? { systolic: round(mean(later.map((r) => r.systolic))), diastolic: round(mean(later.map((r) => r.diastolic))), readings: n } : null;
  const text = average
    ? `Your average after day 1 is ${average.systolic}/${average.diastolic} mmHg, from ${n} readings. Show it to your doctor.`
    : `${n} readings after day 1 so far. The average needs at least ${min}, so ${min - n} more.`;
  return { started: true, start, day: Math.min(day, len), days, readings_after_day1: n, needed: Math.max(0, min - n), average, complete: day > len, ready_on: addDays(start, len - 1), text, rule };
}

// Readiness and workouts --------------------------------------------------------------------------------------
export function readiness(log: Row | undefined, history: number[]): Row {
  const t = texts("readiness"), reasons: string[] = [];
  const sleep = log?.sleep_hours;
  if (sleep != null && sleep < L.READINESS_SLEEP_BELOW) {
    const h = Math.trunc(sleep), m = round((sleep - h) * 60);
    reasons.push(m ? `you slept ${h} h ${m} min` : `you slept ${h} hours`);
  }
  if (log?.soreness === "very") reasons.push("your muscles are very sore");
  if (log?.energy === "low") reasons.push("your energy is low");
  const usual = history.length >= L.READINESS_HR_MIN_READINGS ? median(history) : null;
  if (usual !== null && log?.resting_hr != null && log.resting_hr >= usual + L.READINESS_HR_ABOVE) {
    reasons.push(`your resting heart rate is ${num(log.resting_hr - usual)} above your usual`);
  }
  const points = reasons.length, level = points <= 1 ? "as_planned" : points === 2 ? "go_lighter" : "rest";
  return { points, level, title: t[level], reasons, usual_resting_hr: usual, disclaimer: t.disclaimer, rule: ref("readiness") };
}

export const outsideRange = (v: N, lo: N, hi: N) => v != null && ((lo != null && v < lo) || (hi != null && v > hi));

export function workoutLimits(o: { age: number | null; pregnant: boolean; heart: boolean; surgery: boolean; haemoglobin: string | false; potassium: string | false; bpAlert: boolean }): Row {
  const screen: string[] = [];
  if (o.age === null) screen.push("we do not know your age");
  else if (o.age < 18) screen.push("you are under 18");
  if (o.pregnant) screen.push("you are pregnant");
  if (o.heart) screen.push("you have a heart condition");
  if (o.surgery) screen.push("you had recent surgery");
  if (screen.length) return { mode: "none", reasons: screen, text: texts("workout_screen").text, stop_signs: STOP_SIGNS, rule: ref("workout_screen") };
  const light: string[] = [];
  if (o.haemoglobin) light.push(`your haemoglobin is ${o.haemoglobin}`);
  if (o.potassium) light.push(`your potassium is ${o.potassium}`);
  if (o.bpAlert) light.push("you have an open blood pressure alert");
  if (light.length) return { mode: "light", reasons: light, text: texts("workout_light_only").text, stop_signs: STOP_SIGNS, rule: ref("workout_light_only") };
  return { mode: "normal", reasons: [], text: null, stop_signs: STOP_SIGNS, rule: ref("workout_stop_signs") };
}

export function weeklyActivity(ws: Row[], target: number | null): Row {
  const sum = (i: string) => ws.filter((w) => w.intensity === i).reduce((n, w) => n + w.minutes, 0);
  const moderate = sum("moderate"), vigorous = sum("vigorous"), counted = moderate + 2 * vigorous;
  const strength = new Set(ws.filter((w) => w.kind === "strength").map((w) => w.done_on)).size;
  const goal = target === null ? L.WHO_MIN : Math.max(1, Math.min(target, L.WHO_MAX));
  return {
    moderate_minutes: moderate, vigorous_minutes: vigorous, counted_minutes: counted, target_minutes: goal, who_range: [L.WHO_MIN, L.WHO_MAX], met: counted >= goal,
    strength_days: strength, strength_target: L.WHO_STRENGTH_DAYS, strength_met: strength >= L.WHO_STRENGTH_DAYS,
    text: `${counted} of ${num(goal)} minutes this week`, why: texts("who_weekly_activity").why, rule: ref("who_weekly_activity"),
  };
}

export function progression(sessions: Row[]): Row | null {
  const last2 = sessions.slice(-2);
  if (last2.length < 2 || !last2.every((s) => s.completed && s.effort != null && s.effort <= L.COMFORTABLE_EFFORT)) return null;
  const last = last2[1], start = "Two comfortable sessions in a row. You could try";
  if (last.weight_kg) {
    const kg = round(last.weight_kg + 1, 1);
    return { suggest: { weight_kg: kg }, text: `${start} ${num(kg)} kg next time.`, rule: ref("progression") };
  }
  const reps = (last.reps ?? 0) + 2;
  return { suggest: { reps }, text: `${start} ${reps} repeats next time.`, rule: ref("progression") };
}

// Recovery --------------------------------------------------------------------------------------------------------
export function recoveryCheck(logs: Row[], ticked: string[], clinic: string | null, phone: string | null): Row {
  const t = texts("recovery_call_clinic");
  const p = logs.filter((l) => l.pain != null).map((l) => l.pain as number), n = p.length;
  const rising = n >= 3 && p[n - 3] < p[n - 2] && p[n - 2] < p[n - 1];
  const trend = n < 2 ? null : p[n - 1] < p[0] ? "easing" : p[n - 1] > p[0] ? "rising" : "steady";
  const reasons = [...(rising ? ["your pain rose two days in a row"] : []), ...ticked.map((x) => `you ticked: ${x}`)];
  const call = reasons.length > 0;
  return {
    call_clinic: call, pain_trend: trend, reasons, title: call ? t.title : null,
    text: call ? `Call ${clinic || "your clinic"}${phone ? ` on ${phone}` : ""} because ${reasons.join(" and ")}.` : null,
    clinic_phone: phone, never_change: t.never_change, rule: ref("recovery_call_clinic"),
  };
}

// Worked-out values -------------------------------------------------------------------------------------------------
export const eag = (a1c: number): Row => ({ name: "Estimated average glucose", value: round(28.7 * a1c - 46.7), unit: "mg/dL", formula: texts("eag").formula, label: D.CALCULATED, rule: ref("eag") });
export const nonHdl = (total: number, hdl: number): Row => ({ name: "Non-HDL cholesterol", value: round(total - hdl), unit: "mg/dL", formula: texts("non_hdl").formula, label: D.CALCULATED, rule: ref("non_hdl") });
export function egfr(creatinine: number, age: number | null, sex: string | null): Row | null {
  if (age === null || age < 18 || (sex !== "female" && sex !== "male") || creatinine <= 0) return null;
  const [k, a] = sex === "female" ? [0.7, -0.241] : [0.9, -0.302], r = creatinine / k;
  const v = 142 * Math.min(r, 1) ** a * Math.max(r, 1) ** -1.2 * 0.9938 ** age * (sex === "female" ? 1.012 : 1);
  return { name: "eGFR (CKD-EPI 2021)", value: round(v), unit: "mL/min/1.73m2", formula: "CKD-EPI 2021 creatinine equation", label: D.CALCULATED, rule: ref("egfr_ckd_epi_2021") };
}

// Notices --------------------------------------------------------------------------------------------------------------
export function repeatTestNotice(name: string, taken: string, today: string): Row | null {
  const days = daysBetween(taken, today);
  if (days < 0 || days > L.REPEAT_DAYS) return null;
  const when = days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  return { title: texts("repeat_test").title, days_ago: days, text: `You had ${name} checked ${when}. Show it before paying for another.`, rule: ref("repeat_test") };
}
export function differentLabNotice(prev: string | null, last: string | null): Row | null {
  if (!prev || !last || prev.trim().toLowerCase() === last.trim().toLowerCase()) return null;
  return { text: texts("different_lab").text, labs: [prev, last], rule: ref("different_lab") };
}
export function symptomNotice(description: string, started: string, today: string, low: string[]): Row | null {
  if (daysBetween(started, today) <= 7) return null;
  const what = description.trim().replace(/\.+$/, "");
  const tail = low.length ? ` and your ${low.join(" and ")} ${low.length === 1 ? "is" : "are"} low` : "";
  return { title: texts("symptom_lasting").title, text: `${what.charAt(0).toUpperCase()}${what.slice(1)} has lasted over a week${tail}.`, rule: ref("symptom_lasting") };
}
export function cardReview(reviewedAt: string, today: string): Row {
  const due = addDays(reviewedAt.slice(0, 10), 182);
  return { due_on: due, due: today >= due, text: texts("emergency_card_review").note, rule: ref("emergency_card_review") };
}

// Report explained ----------------------------------------------------------------------------------------------------------
const SEVERITY: Record<string, number> = { out_of_range: 0, borderline: 1, in_range: 2 };
const wordFor = (i: Row) => (i.ref_low != null && i.value < i.ref_low ? "low" : i.ref_high != null && i.value > i.ref_high ? "high" : i.status === "borderline" ? "borderline" : "in range");
const change = (i: Row) => (i.prev_value == null ? "" : i.value === i.prev_value ? ", the same as last time" : `, ${i.value < i.prev_value ? "down" : "up"} from ${i.prev_text}`);
function improved(i: Row): boolean {
  if (i.prev_value == null) return false;
  if (SEVERITY[i.status] < (SEVERITY[i.prev_status || i.status] ?? 2)) return false;
  if (i.bad === "high") return i.value < i.prev_value;
  if (i.bad === "low") return i.value > i.prev_value;
  return i.status === "in_range" && i.prev_status !== "in_range";
}
export function reportExplained(items: Row[]): Row {
  const things: Row[] = [], used = new Set<string>();
  const byChange = (a: Row, b: Row) => {
    const size = (i: Row) => Math.abs(i.value - i.prev_value) / Math.max(i.min_change || 1e-9, 1e-9);
    return size(b) - size(a);
  };
  const serious = items.filter((i) => i.status !== "in_range").sort((a, b) => SEVERITY[a.status] - SEVERITY[b.status] || (a.name < b.name ? -1 : 1))[0];
  if (serious) {
    const i = serious, word = wordFor(i);
    things.push({ kind: "most_serious", code: i.code, headline: i.rising && word !== "low" ? `${i.name} is still rising` : `${i.name} is ${word}`, text: `${i.value_text}${change(i)}. ${i.about}${i.extra ? ` ${i.extra}` : ""}`.replaceAll(". .", ".").trim(), status: i.status });
    used.add(i.code);
  }
  const moved = items.filter((i) => !used.has(i.code) && i.prev_value != null && Math.abs(i.value - i.prev_value) >= i.min_change - 1e-9 && !improved(i)).sort(byChange)[0];
  if (moved) {
    const i = moved;
    things.push({ kind: "biggest_change", code: i.code, headline: i.rising ? `${i.name} is still rising` : `${i.name} has changed`, text: `${i.value_text}${change(i)}.${i.extra ? ` ${i.extra}` : ""}`, status: i.status });
    used.add(i.code);
  }
  const best = items.filter((i) => !used.has(i.code) && improved(i)).sort(byChange)[0];
  if (best) things.push({ kind: "best_news", code: best.code, headline: `${best.name} is better`, text: `${best.value_text}${change(best)}.`, status: best.status });
  const questions = things.filter((t) => t.kind !== "best_news").map((t) => {
    const i = items.find((x) => x.code === t.code)!, word = wordFor(i);
    return (word === "low" || word === "high") && i.status === "out_of_range"
      ? D.QUESTION_TEMPLATES[word].replace("{name}", i.name === "HbA1c" ? i.name : i.name.toLowerCase())
      : D.QUESTION_TEMPLATES.rising.replace("{name}", i.name);
  });
  return { three_things: things, affect: texts("report_explained").affect, questions, footer: NOT_A_DIAGNOSIS, rule: ref("report_explained") };
}

export function programmeCheckups(age: number | null, sex: string | null, recentBp: boolean, recentSugar: boolean): Row[] {
  const out: Row[] = [], add = (title: string, subtitle: string, rule = "npcdcs_screening") => out.push({ title, subtitle, rule: ref(rule) });
  if (age !== null && age > 30) {
    if (!recentBp) add("Blood pressure check", "India's programme covers people over 30");
    if (!recentSugar) add("Blood sugar check", "India's programme covers people over 30");
    if (sex === "female") add("Breast and cervical screening", "India's programme covers women over 30");
    add("Mouth check", "Part of the same programme");
  }
  add("Vaccines", "Bring your record", "vaccines");
  return out;
}

// Patterns ----------------------------------------------------------------------------------------------------------------------
/** Two-sided permutation test on the difference of means, with a fixed seed so the same days give the same answer. */
function permutationP(a: number[], b: number[], n = 2000): number {
  const obs = Math.abs(mean(a) - mean(b)), pool = [...a, ...b], rng = new Random(7), total = pool.reduce((x, y) => x + y, 0);
  let hits = 0;
  for (let i = 0; i < n; i++) {
    rng.shuffle(pool);
    let s = 0;
    for (let k = 0; k < a.length; k++) s += pool[k];
    if (Math.abs(s / a.length - (total - s) / b.length) >= obs - 1e-9) hits++;
  }
  return (hits + 1) / (n + 1);
}
function hm(hours: number): string {
  let h = Math.trunc(hours), m = round((hours - h) * 60);
  if (m === 60) [h, m] = [h + 1, 0];
  return `${h} h ${String(m).padStart(2, "0")} min`;
}
function pattern(kind: string, title: string, a: number[], b: number[], labels: [string, string], fmt: (x: number) => string, days: number, p: number): Row {
  const caveat = texts("patterns").caveat, group = (label: string, xs: number[]) => ({ label, days: xs.length, average: round(mean(xs), 2), average_text: fmt(mean(xs)) });
  return { kind, title, groups: [group(labels[0], a), group(labels[1], b)], days_used: days, p_value: round(p, 4), text: `From ${days} days you logged. ${caveat}`, caveat, detail: null, rule: ref("patterns") };
}
export function findPatterns(days: Row[], doses: Row[]): Row {
  const logged = days.filter((d) => d.walked != null || d.sleep_hours != null || d.resting_hr != null).length;
  const out: Row[] = [], min = L.PATTERN_MIN_GROUP, enough = (a: number[], b: number[]) => a.length >= min && b.length >= min;
  if (logged >= L.PATTERN_MIN_DAYS) {
    const nights = (w: boolean) => days.filter((d) => d.walked === w && d.sleep_after != null).map((d) => d.sleep_after as number);
    const a = nights(true), b = nights(false);
    if (enough(a, b)) {
      const p = permutationP(a, b);
      if (p < L.PATTERN_P) out.push(pattern("walking_sleep", `You sleep ${mean(a) > mean(b) ? "longer" : "less"} after days you walk`, a, b, ["Days you walked", "Other days"], hm, a.length + b.length, p));
    }
    const hearts = (short: boolean) => days.filter((d) => d.sleep_hours != null && d.sleep_hours < 6 === short && d.resting_hr != null).map((d) => d.resting_hr as number);
    const s = hearts(true), r = hearts(false);
    if (enough(s, r)) {
      const p = permutationP(s, r);
      if (p < L.PATTERN_P) out.push(pattern("sleep_resting_hr", `Resting heart rate is ${mean(s) > mean(r) ? "higher" : "lower"} on mornings after less than 6 hours of sleep`, s, r, ["After less than 6 hours", "After 6 hours or more"], (x) => `${round(x)} bpm`, s.length + r.length, p));
    }
  }
  const slots: Record<string, number[]> = {};
  for (const d of doses) (slots[d.slot] ??= []).push(d.taken ? 0 : 1);
  const groups = Object.entries(slots).filter(([, v]) => v.length >= min).sort((x, y) => mean(y[1]) - mean(x[1])), doseDays = new Set(doses.map((d) => d.date)).size;
  if (doseDays >= L.PATTERN_MIN_DAYS && groups.length >= 2) {
    const [[s1, a], [s2, b]] = groups, p = permutationP(a, b), sum = (xs: number[]) => xs.reduce((x, y) => x + y, 0);
    if (p < L.PATTERN_P && mean(a) > mean(b)) {
      out.push({ ...pattern("time_of_day_missed_doses", `You miss ${s1} doses most`, a, b, [`${cap(s1)} doses`, `${cap(s2)} doses`], (x) => `${round(100 * x)}% missed`, doseDays, p), detail: `${sum(a)} of ${sum(a) + sum(b)} missed doses were in the ${s1}` });
    }
  }
  out.sort((x, y) => x.p_value - y.p_value);
  return { patterns: out.slice(0, L.PATTERN_MAX), logged_days: logged, min_days: L.PATTERN_MIN_DAYS, footer: texts("patterns").footer, rule: ref("patterns") };
}

export function sundaySuggestion(act: Row, bp: Row, nights: number, loggedDays: number, mode: string): Row {
  let text = "Keep going as you are. You met your movement target this week.";
  if (bp.started && !bp.average && !bp.complete) text = "Finish your blood pressure week so your doctor gets a fair average.";
  else if (mode === "none") text = "Ask your clinician which activity is right for you before you set a movement goal.";
  else if (!act.met && mode === "normal") text = `Add one or two short walks next week. You were ${num(act.target_minutes - act.counted_minutes)} minutes short of your target.`;
  else if (nights < 4) text = "Try a regular bedtime on two more nights next week.";
  else if (loggedDays < 4) text = "Try the two-minute check-in on a few more days. Every log is optional.";
  return { text, rule: ref("sunday_review") };
}

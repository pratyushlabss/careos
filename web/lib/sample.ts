"use client";

/**
 * Sample-data mode (NEXT_PUBLIC_USE_SAMPLE_DATA=true): a small in-browser stand-in for the API.
 * Asha Raman and her father are made up; values match backend/app/seed.py. Changes (marking a dose,
 * confirming a report, sharing) are kept in localStorage so the demo feels real, and "Reset sample
 * data" on the Privacy screen starts again. Nothing here is ever used when sample mode is off.
 */
import { ApiError, type Client } from "./api";
import { bandsFor, fmtValue, gradeValue } from "./markers";
import { makePdf } from "./minipdf";
import { sharedQuestions } from "@/features/compare/summary";
import type { Visit } from "./care";
import { sampleV3, setSampleReports } from "./sample-v3";
import { cleanName, fmtDate, rangeText, STATUS_WORDS, todayIso } from "./format";
import type {
  Alert,
  CareEvent,
  ConfirmRowInput,
  Dashboard,
  HistoryPoint,
  MarkerSummary,
  Medicine,
  Profile,
  Reminder,
  Report,
  ResultRow,
  Share,
  Status,
  Summary,
  TimelineItem,
  Trend,
  Vital,
} from "./types";

const KEY = "mycareos.sample.v1";
export const SAMPLE_SHARE_TOKEN = "sample-doctor-link";
const URGENT_TAIL = "If you feel unwell, call 112 (India) or 000 (Australia).";
const DISCLAIMER = "This explains your results. It is not a diagnosis. Discuss them with your doctor.";

interface Def {
  name: string;
  unit: string;
  area: string;
  ref: { female: [number | null, number | null]; male: [number | null, number | null] };
  bad: "high" | "low" | "both";
  min: number;
  about: string;
  aliases: string[];
  label?: string;
}
const same = (lo: number | null, hi: number | null) => ({ female: [lo, hi] as [number | null, number | null], male: [lo, hi] as [number | null, number | null] });

const CATALOG: Record<string, Def> = {
  hba1c: { name: "HbA1c", unit: "%", area: "Diabetes", ref: same(4.0, 5.6), bad: "high", min: 0.3, label: "the prediabetes range (5.7 to 6.4 %)",
    about: "HbA1c shows your average blood sugar over the past two to three months.", aliases: ["hba1c", "glyco", "a1c", "glycated"] },
  glucose_fasting: { name: "Fasting glucose", unit: "mg/dL", area: "Diabetes", ref: same(70, 99), bad: "both", min: 10, label: "the prediabetes range (100 to 125 mg/dL)",
    about: "Fasting glucose is the sugar level in your blood after not eating for 8 hours or more.", aliases: ["fasting blood sugar", "fasting glucose", "fbs", "glucose", "sugar"] },
  total_cholesterol: { name: "Total cholesterol", unit: "mg/dL", area: "Heart", ref: same(null, 199), bad: "high", min: 15,
    about: "Total cholesterol is all the cholesterol in your blood, both the helpful and the harmful kinds.", aliases: ["s. cholesterol", "total cholesterol", "cholesterol"] },
  ldl: { name: "LDL cholesterol", unit: "mg/dL", area: "Heart", ref: same(null, 129), bad: "high", min: 15,
    about: "LDL is the cholesterol that can build up in artery walls. Lower is usually better.", aliases: ["ldl"] },
  hdl: { name: "HDL cholesterol", unit: "mg/dL", area: "Heart", ref: { female: [50, null], male: [40, null] }, bad: "low", min: 5,
    about: "HDL is the cholesterol that helps clear other cholesterol away. Higher is usually better.", aliases: ["hdl"] },
  triglycerides: { name: "Triglycerides", unit: "mg/dL", area: "Heart", ref: same(null, 149), bad: "high", min: 20,
    about: "Triglycerides are a type of fat in the blood. They rise with sugar, alcohol and extra weight.", aliases: ["triglyceride", "tg"] },
  haemoglobin: { name: "Haemoglobin", unit: "g/dL", area: "Blood", ref: { female: [12.0, 15.5], male: [13.5, 17.5] }, bad: "both", min: 0.8,
    about: "Haemoglobin carries oxygen in your red blood cells. Low levels are called anaemia.", aliases: ["haemoglobin", "hemoglobin", "hb"] },
  creatinine: { name: "Creatinine", unit: "mg/dL", area: "Kidneys", ref: { female: [0.5, 1.1], male: [0.7, 1.3] }, bad: "high", min: 0.2,
    about: "Creatinine is a waste product cleared by the kidneys. It rises when kidneys filter less well.", aliases: ["creatinine"] },
  egfr: { name: "eGFR", unit: "mL/min/1.73m2", area: "Kidneys", ref: same(90, null), bad: "low", min: 8,
    about: "eGFR estimates how well your kidneys filter blood. Higher is better.", aliases: ["egfr"] },
  potassium: { name: "Potassium", unit: "mmol/L", area: "Salts and minerals", ref: same(3.5, 5.1), bad: "both", min: 0.4,
    about: "Potassium helps your nerves and heart muscle work. Both high and low levels matter.", aliases: ["potassium"] },
  tsh: { name: "TSH", unit: "mIU/L", area: "Thyroid", ref: same(0.4, 4.0), bad: "both", min: 0.5,
    about: "TSH is the signal your brain sends to the thyroid. High TSH often means an underactive thyroid.", aliases: ["tsh", "thyroid"] },
  vitamin_d: { name: "Vitamin D", unit: "ng/mL", area: "Vitamins", ref: same(30, 100), bad: "low", min: 5,
    about: "Vitamin D helps your body absorb calcium and keeps bones and muscles strong.", aliases: ["vitamin d", "vit d", "25-oh"] },
};
const AREAS = ["Diabetes", "Heart", "Blood", "Kidneys", "Liver", "Thyroid", "Salts and minerals", "Vitamins", "Inflammation"];

// name as printed, code, unit, values oldest -> newest (backend/app/seed.py)
const ASHA: [string, string, string, number[]][] = [
  ["Glycated Haemoglobin (HbA1c)", "hba1c", "%", [5.4, 5.4, 5.5, 5.6, 5.6, 5.9, 6.2]],
  ["Fasting Blood Sugar", "glucose_fasting", "mg/dL", [92, 94, 95, 98, 99, 104, 112]],
  ["S. Cholesterol", "total_cholesterol", "mg/dL", [188, 192, 196, 201, 205, 210, 214]],
  ["LDL Cholesterol", "ldl", "mg/dL", [112, 118, 115, 120, 117, 127, 118]],
  ["HDL Cholesterol", "hdl", "mg/dL", [55, 54, 53, 52, 52, 51, 50]],
  ["Triglycerides", "triglycerides", "mg/dL", [130, 135, 140, 138, 145, 150, 158]],
  ["Haemoglobin", "haemoglobin", "g/dL", [12.8, 12.6, 12.4, 12.3, 12.1, 11.8, 11.4]],
  ["Serum Creatinine", "creatinine", "mg/dL", [0.8, 0.8, 0.82, 0.85, 0.84, 0.86, 0.88]],
  ["Vitamin D (25-OH)", "vitamin_d", "ng/mL", [24, 28, 22, 26, 21, 19, 18]],
  ["TSH", "tsh", "mIU/L", [2.1, 2.4, 2.2, 2.6, 2.8, 3.1, 3.4]],
];
const FATHER: [string, string, string, number[]][] = [
  ["HbA1c", "hba1c", "%", [6.8, 7.0, 7.2]],
  ["Creatinine", "creatinine", "mg/dL", [1.2, 1.35, 1.5]],
  ["eGFR", "egfr", "mL/min/1.73m2", [62, 55, 48]],
  ["Potassium", "potassium", "mmol/L", [4.6, 4.9, 5.2]],
  ["Hemoglobin", "haemoglobin", "g/dL", [13.6, 13.2, 12.9]],
];

interface Store {
  profiles: Profile[];
  reports: (Report & { profile_id: string; rows: ResultRow[] })[];
  vitals: (Vital & { profile_id: string })[];
  medicines: (Omit<Medicine, "taken_today" | "adherence_7d"> & { profile_id: string; doses: string[] })[];
  reminders: (Omit<Reminder, "overdue"> & { profile_id: string })[];
  events: (CareEvent & { profile_id: string })[];
  shares: (Share & { profile_id: string; token: string })[];
  seq: number;
}

/* ---------- dates ---------- */
function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return iso(d);
}
function monthsBefore(isoDate: string, m: number): string {
  const d = new Date(`${isoDate}T00:00:00`);
  d.setMonth(d.getMonth() - m);
  return iso(d);
}
function stampAgo(days: number, hour: number, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

/* ---------- grading, as in backend standardise.grade() ---------- */
function ref(code: string, sex: string | null): [number | null, number | null] {
  const r = CATALOG[code].ref;
  return sex === "male" ? r.male : r.female;
}
function ruleFor(code: string, value: number, sex: string | null): { status: Status; rule: string; low: number | null; high: number | null } {
  const d = CATALOG[code];
  const [low, high] = ref(code, sex);
  const status = gradeValue(code, value, low, high);
  const who = sex === "male" ? "men" : sex === "female" ? "women" : "adults";
  const rt = rangeText(code, low, high, d.unit);
  const v = fmtValue(code, value);
  const b = bandsFor(code, low, high);
  let rule = `${v} is within the usual range for ${who} (${rt}).`;
  if (status !== "in_range" && high !== null && value > high) {
    rule = status === "borderline"
      ? `${v} is just above the usual range for ${who} (${rt}); it is in ${d.label ?? `the borderline zone up to ${fmtValue(code, b.borderlineHigh)} ${d.unit}`}.`
      : `${v} is above the usual range for ${who} (${rt}).`;
  } else if (status !== "in_range" && low !== null && value < low) {
    rule = status === "borderline"
      ? `${v} is just below the usual range for ${who} (${rt}); the borderline zone goes down to ${fmtValue(code, b.borderlineLow)} ${d.unit}.`
      : `${v} is below the usual range for ${who} (${rt}).`;
  }
  return { status, rule, low, high };
}

function normalise(raw: string): string | null {
  const s = raw.toLowerCase();
  // Longest alias first so "fasting blood sugar" beats "sugar" and "hba1c" beats "hb".
  const all = Object.entries(CATALOG).flatMap(([code, d]) => d.aliases.map((a) => [code, a] as const));
  all.sort((a, b) => b[1].length - a[1].length);
  for (const [code, a] of all) {
    const re = new RegExp(`(^|[^a-z])${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`);
    if (re.test(s)) return code;
  }
  return null;
}

/* ---------- seed ---------- */
function makeRow(st: Store, profile: Profile, reportId: string, takenOn: string, raw: string, code: string, unit: string, value: number, confirmed = true): ResultRow {
  const g = ruleFor(code, value, profile.sex);
  const d = CATALOG[code];
  return {
    id: `row-${++st.seq}`, report_id: reportId, raw_name: raw, raw_value: String(value), raw_unit: unit,
    raw_range: rangeText(code, g.low, g.high), marker_code: code, name: d.name, area: d.area, about: d.about,
    confidence: 0.97, value, unit: d.unit, ref_low: g.low, ref_high: g.high, status: g.status, rule: g.rule,
    issue: null, edited: false, confirmed, taken_on: takenOn,
  };
}

function addReport(st: Store, profile: Profile, takenOn: string, lab: string, series: [string, string, string, number[]][], i: number) {
  const id = `rep-${++st.seq}`;
  const rows = series.map(([raw, code, unit, vals]) => makeRow(st, profile, id, takenOn, raw, code, unit, vals[i]));
  st.reports.push({
    id, profile_id: profile.id, filename: `${lab.toLowerCase().replace(/\W+/g, "-")}-${takenOn}.pdf`, mime: "application/pdf",
    lab_name: lab, taken_on: takenOn, status: "confirmed", reader: "seed", message: null, has_file: true,
    created_at: `${takenOn}T10:00:00Z`, result_count: rows.length,
    out_of_range_count: rows.filter((r) => r.status === "out_of_range").length, rows,
  });
}

function seed(): Store {
  const st: Store = { profiles: [], reports: [], vitals: [], medicines: [], reminders: [], events: [], shares: [], seq: 0 };
  const year = new Date().getFullYear();
  const asha: Profile = { id: "asha", name: "Asha Raman", relation: "self", sex: "female", birth_year: year - 52, age: 52, is_demo: true };
  const raman: Profile = { id: "raman", name: "Raman Krishnan", relation: "father", sex: "male", birth_year: year - 79, age: 79, is_demo: true };
  st.profiles.push(asha, raman);

  const last = daysAgo(8);
  const labs = ["Metro Diagnostics", "City Lab", "Metro Diagnostics", "City Lab", "Metro Diagnostics", "City Lab", "City Lab"];
  [36, 30, 24, 18, 12, 6, 0].forEach((m, i) => addReport(st, asha, monthsBefore(last, m), labs[i], ASHA, i));
  [12, 6, 0].forEach((m, i) => addReport(st, raman, monthsBefore(daysAgo(20), m), "City Lab", FATHER, i));

  for (let d = 13; d >= 0; d--) {
    const unusual = d === 0;
    const hr = unusual ? 104 : 70 + ((d * 7) % 9);
    st.vitals.push({
      id: `vit-${++st.seq}`, profile_id: "asha", taken_at: stampAgo(d, 7, 30), heart_rate: hr,
      systolic: unusual ? 122 : 116 + ((d * 5) % 8), diastolic: unusual ? 79 : 74 + ((d * 3) % 6), spo2: 98, weight_kg: 64.5,
      assessment: d > 10 ? "learning" : unusual ? "unusual" : "usual",
      unusual: unusual ? { heart_rate: { value: 104, usual_low: 68, usual_high: 82, score: 0.91 } } : {},
    });
  }

  const vitStart = monthsBefore(last, 6);
  st.medicines.push(
    { id: "med-d3", profile_id: "asha", name: "Vitamin D3", dose: "1000 IU", schedule: "Once a day, after breakfast", started_on: vitStart, active: true,
      doses: [1, 2, 3, 4, 6].map(daysAgo) },
    { id: "med-iron", profile_id: "asha", name: "Iron", dose: "60 mg", schedule: "Once a day", started_on: daysAgo(40), active: true,
      doses: [0, 1, 2, 3, 4, 5, 6].map(daysAgo) },
  );
  st.reminders.push(
    { id: "rem-tsh", profile_id: "asha", title: "Thyroid test (TSH)", due_on: daysAgo(8), done: false },
    { id: "rem-a1c", profile_id: "asha", title: "Repeat HbA1c test", due_on: daysAgo(-90), done: false },
  );
  st.events.push(
    { id: "ev-visit", profile_id: "asha", kind: "visit", title: "Family doctor visit", on: daysAgo(21), notes: "Yearly check" },
    { id: "ev-note", profile_id: "asha", kind: "note", title: "Started walking after dinner", on: monthsBefore(last, 5), notes: "30 minutes, most days" },
  );
  st.shares.push({
    id: "share-1", profile_id: "asha", token: SAMPLE_SHARE_TOKEN, created_at: new Date(Date.now() - 3 * 864e5).toISOString(),
    expires_at: new Date(Date.now() + 4 * 864e5).toISOString(), revoked_at: null, active: true,
  });
  return st;
}

function load(): Store {
  if (typeof window === "undefined") return seed();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch {
    /* fall through to a fresh seed */
  }
  const st = seed();
  localStorage.setItem(KEY, JSON.stringify(st));
  return st;
}

export function resetSampleData() {
  localStorage.removeItem(KEY);
  localStorage.removeItem("mycareos.profile");
}

/* ---------- derived shapes ---------- */
function confirmedRows(st: Store, pid: string): ResultRow[] {
  return st.reports
    .filter((r) => r.profile_id === pid && r.status === "confirmed")
    .flatMap((r) => r.rows)
    .filter((r) => r.marker_code && r.value !== null)
    .sort((a, b) => (a.taken_on ?? "").localeCompare(b.taken_on ?? ""));
}

function trendOf(code: string, history: HistoryPoint[]): Trend {
  if (history.length < 3) return { direction: "insufficient", slope_per_year: null, change: null, last_change: null, change_points: [] };
  const first = history[0];
  const last = history[history.length - 1];
  const years = Math.max((new Date(last.taken_on).getTime() - new Date(first.taken_on).getTime()) / 3.156e10, 0.1);
  const change = last.value - first.value;
  const min = CATALOG[code]?.min ?? 0;
  const recent = history.slice(-3);
  const recentChange = recent[recent.length - 1].value - recent[0].value;
  const direction = recentChange >= min ? "rising" : recentChange <= -min ? "falling" : "stable";
  const change_points = history.filter((h, i) => i > 0 && h.status !== history[i - 1].status).map((h) => h.taken_on);
  return { direction, slope_per_year: change / years, change, last_change: last.value - history[history.length - 2].value, change_points };
}

function markerSummaries(st: Store, pid: string): MarkerSummary[] {
  const by = new Map<string, ResultRow[]>();
  for (const r of confirmedRows(st, pid)) by.set(r.marker_code!, [...(by.get(r.marker_code!) ?? []), r]);
  const out: MarkerSummary[] = [];
  for (const [code, rows] of by) {
    const d = CATALOG[code];
    if (!d) continue;
    const last = rows[rows.length - 1];
    const history = rows.map((r) => ({ taken_on: r.taken_on!, value: r.value!, status: r.status!, report_id: r.report_id }));
    out.push({
      code, name: d.name, area: d.area, about: d.about,
      latest: { value: last.value!, unit: d.unit, status: last.status!, rule: last.rule!, ref_low: last.ref_low, ref_high: last.ref_high, taken_on: last.taken_on!, report_id: last.report_id },
      history, trend: trendOf(code, history),
    });
  }
  return out.sort((a, b) => AREAS.indexOf(a.area) - AREAS.indexOf(b.area) || a.name.localeCompare(b.name));
}

function worse(code: string, prev: number, last: number, lo: number | null, hi: number | null): boolean {
  const bad = CATALOG[code].bad;
  if (bad === "high") return last > prev;
  if (bad === "low") return last < prev;
  const mid = lo !== null && hi !== null ? (lo + hi) / 2 : (lo ?? hi ?? 0);
  return Math.abs(last - mid) > Math.abs(prev - mid);
}

function alertsFor(st: Store, pid: string): Alert[] {
  const out: Alert[] = [];
  const order = { urgent: 0, attention: 1, watch: 2 };
  for (const m of markerSummaries(st, pid)) {
    const l = m.latest;
    const val = `${fmtValue(m.code, l.value)} ${l.unit}`;
    const extra = { marker_code: m.code, value: l.value, unit: l.unit, report_id: l.report_id, taken_on: l.taken_on };
    if (l.status === "out_of_range") {
      out.push({ level: "attention", rule: "out_of_range", title: `${m.name} ${val} is out of range`, text: `${l.rule} Discuss it with your doctor.`, ...extra });
    } else if (l.status === "borderline" && m.history.length >= 2 && worse(m.code, m.history[m.history.length - 2].value, l.value, l.ref_low, l.ref_high)) {
      const prev = m.history[m.history.length - 2];
      out.push({ level: "watch", rule: "borderline_worsening", title: `${m.name} ${val} is borderline and moving the wrong way`,
        text: `${l.rule} It has moved the wrong way since your last test (${fmtValue(m.code, prev.value)} ${l.unit}).`, ...extra });
    }
  }
  const v = st.vitals.filter((x) => x.profile_id === pid).sort((a, b) => b.taken_at.localeCompare(a.taken_at))[0];
  if (v && ((v.systolic ?? 0) >= 180 || (v.diastolic ?? 0) >= 120)) {
    out.push({ level: "urgent", rule: "bp_very_high", title: `Blood pressure ${v.systolic}/${v.diastolic} is very high`,
      text: `A blood pressure of ${v.systolic}/${v.diastolic} mmHg is very high. Sit quietly for five minutes and measure again. ${URGENT_TAIL}`,
      marker_code: null, value: v.systolic, unit: "mmHg", report_id: null, taken_on: v.taken_at.slice(0, 10) });
  }
  if (v && v.spo2 !== null && v.spo2 < 90) {
    out.push({ level: "urgent", rule: "spo2_low", title: `Oxygen level ${v.spo2}% is low`,
      text: `An oxygen level of ${v.spo2}% is low. Check the reading again while resting. ${URGENT_TAIL}`,
      marker_code: null, value: v.spo2, unit: "%", report_id: null, taken_on: v.taken_at.slice(0, 10) });
  }
  const today = todayIso();
  for (const r of st.reminders.filter((x) => x.profile_id === pid && !x.done && x.due_on < today)) {
    out.push({ level: "attention", rule: "reminder_overdue", title: `${r.title} is overdue`, text: `${r.title} was due on ${fmtDate(r.due_on)}.`,
      marker_code: null, value: null, unit: null, report_id: null, taken_on: r.due_on });
  }
  return out.sort((a, b) => order[a.level] - order[b.level] || (b.taken_on ?? "").localeCompare(a.taken_on ?? ""));
}

function medJson(m: Store["medicines"][number]): Medicine {
  const today = todayIso();
  const week = new Set(Array.from({ length: 7 }, (_, i) => daysAgo(i)));
  const started = new Date(`${m.started_on}T00:00:00`).getTime();
  const expected = Math.min(7, Math.max(0, Math.floor((Date.now() - started) / 864e5) + 1));
  const taken = Math.min(m.doses.filter((d) => week.has(d)).length, expected);
  const { doses, profile_id, ...rest } = m;
  void profile_id;
  return { ...rest, taken_today: doses.includes(today), adherence_7d: { taken, expected, percent: expected ? Math.round((100 * taken) / expected) : null } };
}

function reminderJson(r: Store["reminders"][number]): Reminder {
  const { profile_id, ...rest } = r;
  void profile_id;
  return { ...rest, overdue: !r.done && r.due_on < todayIso() };
}

function reportJson(r: Store["reports"][number], withRows: boolean): Report {
  const { profile_id, rows, ...rest } = r;
  void profile_id;
  return withRows ? { ...rest, rows: rows.map((x) => ({ ...x })) } : { ...rest };
}

async function summaryFor(st: Store, pid: string): Promise<Summary> {
  const p = st.profiles.find((x) => x.id === pid)!;
  const v = st.vitals.filter((x) => x.profile_id === pid).sort((a, b) => b.taken_at.localeCompare(a.taken_at))[0] ?? null;
  return {
    profile: { name: p.name, sex: p.sex, age: p.age, is_sample: true },
    generated_on: todayIso(),
    markers: markerSummaries(st, pid).map((m) => ({
      code: m.code, name: m.name, area: m.area, value: m.latest.value, unit: m.latest.unit, status: m.latest.status,
      ref_low: m.latest.ref_low, ref_high: m.latest.ref_high, range_text: rangeText(m.code, m.latest.ref_low, m.latest.ref_high, m.latest.unit),
      taken_on: m.latest.taken_on, direction: m.trend.direction, history: m.history,
    })),
    alerts: alertsFor(st, pid),
    medicines: st.medicines.filter((m) => m.profile_id === pid && m.active).map(medJson),
    latest_vitals: v,
    questions: sharedQuestions((await sampleV3("GET", `/profiles/${encodeURIComponent(pid)}/visits`)) as Visit[]),
    footer: "MyCareOS explains results. It does not diagnose.",
  };
}

function summaryPdf(s: Summary): Blob {
  const who = [cleanName(s.profile.name), s.profile.age ? `${s.profile.age} years` : null, s.profile.sex].filter(Boolean).join(", ");
  return makePdf([
    { text: "MyCareOS health summary", size: 16, bold: true, gap: 0 },
    { text: `${who}. Generated ${fmtDate(s.generated_on)}. Sample data for a made-up person.`, gap: 22 },
    { text: "Latest results", size: 12, bold: true, gap: 26 },
    ...s.markers.map((m) => ({ text: `${m.name}: ${fmtValue(m.code, m.value)} ${m.unit}   usual ${m.range_text}   ${STATUS_WORDS[m.status]}   ${fmtDate(m.taken_on)}` })),
    { text: "Alerts", size: 12, bold: true, gap: 26 },
    ...s.alerts.slice(0, 6).map((a) => ({ text: `${a.level[0].toUpperCase()}${a.level.slice(1)}: ${a.title}` })),
    { text: "Medicines (as entered by the patient)", size: 12, bold: true, gap: 26 },
    { text: s.medicines.map((m) => `${m.name}${m.dose ? `, ${m.dose}` : ""}`).join("; ") || "None" },
    ...(s.questions?.length ? [{ text: "Questions from the patient", size: 12, bold: true, gap: 26 }, ...s.questions.map((q, i) => ({ text: `${i + 1}. ${q}` }))] : []),
    { text: s.footer, gap: 30 },
  ]);
}

/* ---------- Ask: same order of safety checks as backend/app/companion.py ---------- */
const SELF_HARM = /\b(want(ing)? to die|wanna die|kill(ing)? myself|end(ing)? my life|suicid\w*|take my (own )?life|don'?t want to (live|be alive)|better off dead|hurt(ing)? myself|self[- ]harm)\b/i;
const EMERGENCY_RE = /\b(chest pain|pain in my chest|chest (is )?(tight|hurts|pressure)|can'?t breathe|cannot breathe|unable to breathe|struggling to breathe|difficulty breathing|trouble breathing|short(ness)? of breath|stroke|face (is )?droop\w*|slurred speech|arm (is )?(weak|numb)|sudden(ly)? (numb|weak)\w*|overdos\w*|took too many (pills|tablets)|unconscious|fainted|passed out|seizure|severe bleeding)\b/i;
const MED_VERB = /\b(stop|stopping|start|starting|quit|change|changing|switch|increase|decrease|reduce|lower|raise|double|skip|halve|come off|go off|taper|add|cut down)\b/i;
const MED_NOUN = /\b(medicine|medicines|medication|medications|meds|tablet|tablets|pill|pills|dose|dosage|drug|drugs|insulin|metformin|statin|statins|thyroxine|levothyroxine|aspirin|supplement|supplements|capsule|capsules|injection|iron|vitamin d3)\b/i;
const EMERGENCY = "This could be an emergency. Call 112 (India) or 000 (Australia) now, or go to the nearest emergency department. MyCareOS cannot help in an emergency.";
const CRISIS = "You do not have to face this alone. In India, call Tele-MANAS on 14416. In Australia, call Lifeline on 13 11 14. If you might act on these thoughts now, call 112 (India) or 000 (Australia).";
const MEDICINE = "Please ask your doctor or pharmacist before you start, stop or change any medicine. MyCareOS cannot give advice about medicines.";
const TOPICS: [RegExp, string[]][] = [
  [/sugar|diabet|glucose/i, ["hba1c", "glucose_fasting"]],
  [/cholesterol|lipid|heart|fat/i, ["total_cholesterol", "ldl", "hdl", "triglycerides"]],
  [/kidney|renal/i, ["creatinine", "egfr"]],
  [/thyroid/i, ["tsh"]],
  [/an(a)?emi|iron|blood count|tired/i, ["haemoglobin"]],
  [/vitamin/i, ["vitamin_d"]],
];

function askSample(st: Store, pid: string, q: string) {
  if (SELF_HARM.test(q)) return { answer: `${EMERGENCY} ${CRISIS}`, sources: [], mode: "emergency" };
  if (EMERGENCY_RE.test(q)) return { answer: EMERGENCY, sources: [], mode: "emergency" };
  if (MED_VERB.test(q) && MED_NOUN.test(q)) return { answer: MEDICINE, sources: [], mode: "medicine" };
  const markers = markerSummaries(st, pid);
  let codes = markers.filter((m) => normalise(q) === m.code || q.toLowerCase().includes(m.name.toLowerCase())).map((m) => m.code);
  if (!codes.length) for (const [re, cs] of TOPICS) if (re.test(q)) codes.push(...cs.filter((c) => markers.some((m) => m.code === c)));
  if (!codes.length && /out of range|abnormal|high|low|wrong|attention/i.test(q)) {
    codes = markers.filter((m) => m.latest.status !== "in_range").map((m) => m.code);
    if (!codes.length) return { answer: `All your latest results are in their usual range. ${DISCLAIMER}`, sources: [], mode: "template" };
  }
  if (!codes.length) {
    return { answer: `I could not match a test in your question. Try naming one, such as HbA1c, haemoglobin or LDL. ${DISCLAIMER}`, sources: [], mode: "template" };
  }
  const chosen = markers.filter((m) => codes.includes(m.code)).slice(0, 4);
  const parts = chosen.map((m) => {
    const l = m.latest;
    const val = `${fmtValue(m.code, l.value)} ${l.unit}`;
    const prev = m.history.length > 1 ? m.history[m.history.length - 2] : null;
    const moved = prev && Math.abs(prev.value - l.value) < 1e-9
      ? `Your ${m.name} stayed at ${val} between ${fmtDate(prev.taken_on)} and ${fmtDate(l.taken_on)}.`
      : prev ? `Your ${m.name} went from ${fmtValue(m.code, prev.value)} ${l.unit} on ${fmtDate(prev.taken_on)} to ${val} on ${fmtDate(l.taken_on)}.` : `Your ${m.name} was ${val} on ${fmtDate(l.taken_on)}.`;
    return `${moved} ${l.rule}`;
  });
  const ids = new Set<string>();
  for (const m of chosen) {
    ids.add(m.latest.report_id);
    if (m.history.length > 1 && m.history[m.history.length - 2].report_id) ids.add(m.history[m.history.length - 2].report_id!);
  }
  const sources = [...ids].map((id) => st.reports.find((r) => r.id === id)!).filter(Boolean)
    .sort((a, b) => (b.taken_on ?? "").localeCompare(a.taken_on ?? ""))
    .map((r) => ({ report_id: r.id, taken_on: r.taken_on, lab_name: r.lab_name }));
  return { answer: `${parts.join(" ")} ${DISCLAIMER}`, sources, mode: "template" };
}

/* ---------- the client ---------- */
const delay = (ms = 220) => new Promise((r) => setTimeout(r, ms));
const GONE = "This link has expired or was revoked. Ask the person who shared it for a new link.";

export function createSampleClient(): Client {
  let st = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(st));
  const profile = (pid: string) => {
    const p = st.profiles.find((x) => x.id === pid);
    if (!p) throw new ApiError(404, "We could not find that profile. Choose another person.");
    return p;
  };
  const report = (pid: string, rid: string) => {
    const r = st.reports.find((x) => x.id === rid && x.profile_id === pid);
    if (!r) throw new ApiError(404, "We could not find that report. It may have been deleted.");
    return r;
  };
  const id = (prefix: string) => `${prefix}-${++st.seq}`;

  return {
    async health() { return { status: "ok" }; },
    async demoSignIn() { return { token: "sample" }; },
    async listProfiles() { await delay(); return st.profiles.map((p) => ({ ...p })); },
    async createProfile(body) {
      await delay();
      if (!body.consent) throw new ApiError(422, "Tick the consent box to confirm you may store this person's health data.");
      const p: Profile = { id: id("prof"), name: body.name, relation: body.relation, sex: body.sex, birth_year: body.birth_year,
        age: new Date().getFullYear() - body.birth_year, is_demo: false };
      st.profiles.push(p); save(); return p;
    },
    async dashboard(pid) {
      await delay(320);
      const p = profile(pid);
      const markers = markerSummaries(st, pid);
      const v = st.vitals.filter((x) => x.profile_id === pid).sort((a, b) => b.taken_at.localeCompare(a.taken_at))[0] ?? null;
      const d: Dashboard = {
        profile: p, alerts: alertsFor(st, pid), markers, areas: AREAS.filter((a) => markers.some((m) => m.area === a)),
        latest_vitals: v, reminders: st.reminders.filter((r) => r.profile_id === pid && !r.done).map(reminderJson),
      };
      return d;
    },
    async uploadReport(pid, file) {
      await delay(1400);
      profile(pid);
      if (file.size > 8 * 1024 * 1024) throw new ApiError(413, "This file is over 8 MB. Take a smaller photo or split the PDF.");
      if (!/pdf|jpe?g|png/i.test(file.type || file.name)) throw new ApiError(415, "We can read PDF, JPG or PNG files. Choose one of those.");
      const rid = id("rep");
      const today = todayIso();
      const p = profile(pid);
      const rows: ResultRow[] = [
        { ...makeRow(st, p, rid, today, "Glyco Hb (HbA1c)", "hba1c", "%", 6.2, false) },
        { ...makeRow(st, p, rid, today, "LDL Chol, Direct", "ldl", "mg/dL", 118, false) },
        { ...makeRow(st, p, rid, today, "Hb", "haemoglobin", "g/dL", 11.4, false) },
        { id: id("row"), report_id: rid, raw_name: "Vit D (25-OH)", raw_value: "24", raw_unit: null, raw_range: "30 - 100", marker_code: "vitamin_d",
          name: "Vitamin D", area: "Vitamins", about: CATALOG.vitamin_d.about, confidence: 0.9, value: null, unit: null, ref_low: null, ref_high: null,
          status: null, rule: null, issue: "Vitamin D has no unit. Look beside the value, often ng/mL.", edited: false, confirmed: false, taken_on: today },
      ];
      const r = { id: rid, profile_id: pid, filename: file.name, mime: file.type || "application/pdf", lab_name: "City Lab", taken_on: today,
        status: "needs_review" as const, reader: file.type.includes("pdf") ? "pdf_text" : "groq_vision", message: null, has_file: true,
        created_at: new Date().toISOString(), result_count: rows.length, out_of_range_count: 0, rows };
      st.reports.push(r); save();
      return reportJson(r, true);
    },
    async listReports(pid) {
      await delay();
      return st.reports.filter((r) => r.profile_id === pid).sort((a, b) => (b.taken_on ?? "").localeCompare(a.taken_on ?? "")).map((r) => reportJson(r, false));
    },
    async getReport(pid, rid) {
      setSampleReports(st.reports.filter((r) => r.profile_id === pid && r.status === "confirmed").sort((a, b) => (b.taken_on ?? "").localeCompare(a.taken_on ?? "")).map((r) => r.id));
      await delay();
      const r = report(pid, rid);
      const out = reportJson(r, true);
      if (r.status === "confirmed") {
        const all = confirmedRows(st, pid);
        out.rows = out.rows!.map((row) => {
          const prev = all.filter((x) => x.marker_code === row.marker_code && (x.taken_on ?? "") < (row.taken_on ?? "")).pop();
          if (!prev || row.value === null || prev.value === null) return { ...row, previous: null };
          const change = row.value - prev.value;
          return { ...row, previous: { value: prev.value, taken_on: prev.taken_on!, report_id: prev.report_id, change,
            change_text: Math.abs(change) < 1e-9 ? "No change" : `${change > 0 ? "Up" : "Down"} ${fmtValue(row.marker_code, Math.abs(change))} since ${fmtDate(prev.taken_on)}` } };
        });
      }
      return out;
    },
    async reportFile(pid, rid) {
      const r = report(pid, rid);
      return makePdf([
        { text: `${r.lab_name ?? "Lab"} - laboratory report`, size: 16, bold: true, gap: 0 },
        { text: `Patient: ${cleanName(profile(pid).name)}   Date: ${fmtDate(r.taken_on)}   (sample report, made up)`, gap: 22 },
        { text: "Test                              Result        Unit        Reference", bold: true, gap: 28 },
        ...r.rows.map((x) => ({ text: `${x.raw_name.padEnd(34)}${x.raw_value.padEnd(14)}${(x.raw_unit ?? "").padEnd(12)}${x.raw_range ?? ""}` })),
      ]);
    },
    async confirmReport(pid, rid, body) {
      await delay(500);
      const r = report(pid, rid);
      const p = profile(pid);
      if (r.status === "confirmed") throw new ApiError(409, "This report is already confirmed. Delete it and upload again to change it.");
      if (body.taken_on > todayIso()) throw new ApiError(422, "The test date cannot be in the future. Check the date on your report.");
      if (!body.rows.length) throw new ApiError(422, "Add at least one result before confirming.");
      const problems: { row: number; raw_name: string; issue: string }[] = [];
      const rows = body.rows.map((row: ConfirmRowInput, i) => {
        const code = row.marker_code || normalise(row.raw_name);
        const value = Number(String(row.raw_value).replace(",", "."));
        let issue: string | null = null;
        if (!row.raw_name.trim()) issue = "Add the test name.";
        else if (!code) issue = "We do not know this test yet. Choose it from the list.";
        else if (!row.raw_value.trim() || Number.isNaN(value)) issue = "Enter the value as a number.";
        else if (!row.raw_unit?.trim()) issue = "Add the unit printed beside the value.";
        else if (row.raw_unit.trim().toLowerCase() !== CATALOG[code].unit.toLowerCase()) issue = `Use ${CATALOG[code].unit} for ${CATALOG[code].name}, as printed on most reports.`;
        if (issue) problems.push({ row: i + 1, raw_name: row.raw_name, issue });
        return { row, code, value };
      });
      if (problems.length) {
        const listed = problems.map((x) => `row ${x.row} (${x.raw_name || "no name"}): ${x.issue}`).join("; ");
        throw new ApiError(422, `Fix these rows before confirming: ${listed}`, problems);
      }
      r.rows = rows.map(({ row, code, value }) => ({ ...makeRow(st, p, r.id, body.taken_on, row.raw_name, code!, row.raw_unit!, value), raw_range: row.raw_range }));
      r.status = "confirmed";
      r.taken_on = body.taken_on;
      r.lab_name = body.lab_name || r.lab_name;
      r.result_count = r.rows.length;
      r.out_of_range_count = r.rows.filter((x) => x.status === "out_of_range").length;
      save();
      return reportJson(r, true);
    },
    async deleteReport(pid, rid) {
      await delay();
      report(pid, rid);
      st.reports = st.reports.filter((r) => r.id !== rid); save();
    },
    async timeline(pid, kind) {
      await delay();
      const items: TimelineItem[] = [];
      for (const r of st.reports.filter((x) => x.profile_id === pid && x.status === "confirmed")) {
        const flagged = r.rows.filter((x) => x.status === "out_of_range").length;
        items.push({ kind: "report", id: r.id, date: r.taken_on!, title: `${r.lab_name ?? "Lab"} blood report`,
          detail: `${r.rows.length} results${flagged ? `, ${flagged} out of range` : ""}`, report_id: r.id });
      }
      for (const e of st.events.filter((x) => x.profile_id === pid)) items.push({ kind: e.kind, id: e.id, date: e.on, title: e.title, detail: e.notes, report_id: null });
      for (const m of st.medicines.filter((x) => x.profile_id === pid)) {
        items.push({ kind: "medicine", id: m.id, date: m.started_on, title: `Started ${m.name}`, detail: [m.dose, m.schedule].filter(Boolean).join(", ") || null, report_id: null });
      }
      return items.filter((i) => !kind || i.kind === kind).sort((a, b) => b.date.localeCompare(a.date));
    },
    async listVitals(pid) { await delay(); return st.vitals.filter((v) => v.profile_id === pid).sort((a, b) => b.taken_at.localeCompare(a.taken_at)); },
    async addVital(pid, body) {
      await delay(400);
      profile(pid);
      const fields = ["heart_rate", "systolic", "diastolic", "spo2", "weight_kg"] as const;
      if (fields.every((f) => body[f] === null || body[f] === undefined)) throw new ApiError(422, "Enter at least one reading, such as heart rate or blood pressure.");
      if ((body.systolic == null) !== (body.diastolic == null)) throw new ApiError(422, "Enter both blood pressure numbers: the top (systolic) and bottom (diastolic).");
      if (body.systolic != null && body.diastolic != null && body.diastolic >= body.systolic) throw new ApiError(422, "The top blood pressure number must be higher than the bottom one. Check them.");
      const past = st.vitals.filter((v) => v.profile_id === pid);
      const hrs = past.map((v) => v.heart_rate).filter((x): x is number => x !== null);
      const mean = hrs.reduce((a, b) => a + b, 0) / (hrs.length || 1);
      const unusual: Vital["unusual"] = {};
      if (body.heart_rate != null && hrs.length >= 7 && Math.abs(body.heart_rate - mean) > 15) {
        unusual.heart_rate = { value: body.heart_rate, usual_low: Math.round(mean - 8), usual_high: Math.round(mean + 8), score: 0.9 };
      }
      const v = { id: id("vit"), profile_id: pid, taken_at: body.taken_at || new Date().toISOString(), heart_rate: body.heart_rate ?? null,
        systolic: body.systolic ?? null, diastolic: body.diastolic ?? null, spo2: body.spo2 ?? null, weight_kg: body.weight_kg ?? null,
        assessment: (past.length < 7 ? "learning" : Object.keys(unusual).length ? "unusual" : "usual") as Vital["assessment"], unusual };
      st.vitals.push(v); save(); return v;
    },
    async listMedicines(pid) { await delay(); return st.medicines.filter((m) => m.profile_id === pid).map(medJson); },
    async addMedicine(pid, body) {
      await delay();
      const m = { id: id("med"), profile_id: pid, name: body.name, dose: body.dose ?? null, schedule: body.schedule ?? null, started_on: todayIso(), active: true, doses: [] };
      st.medicines.push(m); save(); return medJson(m);
    },
    async logDose(pid, mid) {
      await delay(300);
      const m = st.medicines.find((x) => x.id === mid && x.profile_id === pid);
      if (!m) throw new ApiError(404, "We could not find that medicine. Refresh the page and try again.");
      if (!m.doses.includes(todayIso())) m.doses.push(todayIso());
      save(); return medJson(m);
    },
    async listReminders(pid) { await delay(); return st.reminders.filter((r) => r.profile_id === pid).map(reminderJson); },
    async addReminder(pid, body) {
      await delay();
      const r = { id: id("rem"), profile_id: pid, title: body.title, due_on: body.due_on, done: false };
      st.reminders.push(r); save(); return reminderJson(r);
    },
    async updateReminder(pid, rid, body) {
      await delay();
      const r = st.reminders.find((x) => x.id === rid && x.profile_id === pid);
      if (!r) throw new ApiError(404, "We could not find that reminder. Refresh the page and try again.");
      Object.assign(r, body); save(); return reminderJson(r);
    },
    async listEvents(pid) { await delay(); return st.events.filter((e) => e.profile_id === pid).map(({ profile_id, ...e }) => { void profile_id; return e; }); },
    async addEvent(pid, body) {
      await delay(400);
      if (body.on > todayIso()) throw new ApiError(422, "The date cannot be in the future.");
      const e = { id: id("ev"), profile_id: pid, kind: body.kind, title: body.title, on: body.on, notes: body.notes ?? null };
      st.events.push(e); save();
      const { profile_id, ...rest } = e; void profile_id; return rest;
    },
    async alerts(pid) { await delay(); profile(pid); return { alerts: alertsFor(st, pid) }; },
    async ask(pid, question) {
      await delay(700);
      if (!question.trim()) throw new ApiError(422, "Type a question first.");
      if (question.length > 500) throw new ApiError(422, "Keep your question under 500 characters.");
      return askSample(st, pid, question);
    },
    async idrs(pid, q) {
      await delay();
      const p = profile(pid);
      const age = p.age ?? 0;
      const ageP = age < 35 ? 0 : age < 50 ? 20 : 30;
      const w = q.waist_cm;
      const waistP = p.sex === "male" ? (w < 90 ? 0 : w < 100 ? 10 : 20) : (w < 80 ? 0 : w < 90 ? 10 : 20);
      const actP = q.activity === "both" ? 0 : q.activity === "either" ? 20 : 30;
      const famP = [0, 10, 20][q.parents_with_diabetes] ?? 0;
      const score = ageP + waistP + actP + famP;
      return { score, band: score < 30 ? "low" : score < 60 ? "moderate" : "high", points: { age: ageP, waist: waistP, activity: actP, family: famP }, age };
    },
    async resultScores(pid) {
      await delay();
      profile(pid);
      return { scores: [], reason: { code: "few", text: "These scores are worked out by the live service, so they are not in the sample." }, used: 0, pressure_used: false, note: "These scores are not a diagnosis.", made_on: "" };
    },
    async summaryPdf(pid) { profile(pid); return summaryPdf(await summaryFor(st, pid)); },
    async createShare(pid, body) {
      await delay(400);
      if (!body.consent) throw new ApiError(422, "Tick the consent box to agree to share this summary, then create the link.");
      if (!(body.days >= 1 && body.days <= 30)) throw new ApiError(422, "Choose between 1 and 30 days.");
      const token = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
      const s = { id: id("share"), profile_id: pid, token, created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + body.days * 864e5).toISOString(), revoked_at: null, active: true };
      st.shares.push(s); save();
      return { id: s.id, created_at: s.created_at, expires_at: s.expires_at, revoked_at: null, active: true, token, path: `/shared#${token}` };
    },
    async listShares(pid) {
      await delay();
      return st.shares.filter((s) => s.profile_id === pid).sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(({ id: sid, created_at, expires_at, revoked_at }) => ({ id: sid, created_at, expires_at, revoked_at, active: !revoked_at && expires_at > new Date().toISOString() }));
    },
    async revokeShare(pid, sid) {
      await delay();
      const s = st.shares.find((x) => x.id === sid && x.profile_id === pid);
      if (!s) throw new ApiError(404, "We could not find that link. Refresh the page and try again.");
      s.revoked_at = s.revoked_at ?? new Date().toISOString(); s.active = false; save();
    },
    async shared(token) {
      await delay(300);
      st = load();
      const s = st.shares.find((x) => x.token === token);
      if (!s || s.revoked_at || s.expires_at <= new Date().toISOString()) throw new ApiError(404, GONE);
      return { ...(await summaryFor(st, s.profile_id)), expires_at: s.expires_at };
    },
    async sharedPdf(token) {
      const s = st.shares.find((x) => x.token === token);
      if (!s || s.revoked_at || s.expires_at <= new Date().toISOString()) throw new ApiError(404, GONE);
      return summaryPdf(await summaryFor(st, s.profile_id));
    },
    async exportData() { await delay(); return { exported_on: todayIso(), sample: true, ...st }; },
    async deleteData() {
      await delay(500);
      st = { profiles: [], reports: [], vitals: [], medicines: [], reminders: [], events: [], shares: [], seq: st.seq };
      save();
    },
    async markers() {
      return Object.entries(CATALOG).map(([code, d]) => ({ code, name: d.name, unit: d.unit, area: d.area, loinc: "", units: [d.unit] }));
    },
  };
}

import type { VitalV3 } from "@/lib/care";
import { firstName } from "@/lib/format";
import type { Profile } from "@/lib/types";

/**
 * Heart rate, oxygen, blood pressure and weight readings, with the server's own answer for each one
 * (`assessment`, `unusual` with its usual range, and `urgent`). Nothing here judges a reading.
 */
export type ReadingKind = "heart_rate" | "spo2" | "bp" | "weight_kg";
export type ReadingState = "usual" | "unusual" | "learning" | "urgent";

export const KINDS: Record<ReadingKind, { name: string; unit: string; min: number; max: number }> = {
  bp: { name: "Blood pressure", unit: " mmHg", min: 50, max: 260 },
  heart_rate: { name: "Heart rate", unit: " bpm", min: 20, max: 250 },
  spo2: { name: "Oxygen level", unit: "%", min: 50, max: 100 },
  weight_kg: { name: "Weight", unit: " kg", min: 2, max: 400 },
};

/** The server compares a reading once there are 7 earlier ones among the last 30 rows (backend/app/ml.py). */
export const NEEDED = 7;
const WINDOW = 30;
const PAGE = 60; // rows the API sends

type Band = { low: number; high: number };
export interface Point {
  id: string;
  at: string;
  value: number;
  text: string;
  /** Null when the server gave no answer. */
  state: ReadingState | null;
}
export interface Readings {
  /** Oldest first. */
  points: Point[];
  latest: Point | null;
  band: Band | null;
  /** "Usual: 61 to 83", "3 of 7 readings needed". */
  note: string;
}

type Flag = { usual_low: number; usual_high: number };
const flag = (v: VitalV3, key: string) => (v.unusual as Record<string, Flag | undefined>)[key];
const URGENT_RULE: Partial<Record<ReadingKind, string>> = { spo2: "spo2_low", bp: "bp_very_high" };
const measured = (v: VitalV3) => [v.heart_rate, v.spo2, v.systolic, v.weight_kg].filter((x) => x !== null).length;

function stateOf(rows: VitalV3[], i: number, kind: ReadingKind, keys: ("heart_rate" | "spo2" | "systolic" | "diastolic" | "weight_kg")[]): ReadingState | null {
  const v = rows[i];
  if (v.urgent && v.urgent.rule.id === URGENT_RULE[kind]) return "urgent";
  if (keys.some((k) => flag(v, k))) return "unusual";
  if (!v.assessment) return null;
  if (v.assessment === "learning") return "learning";
  // One answer covers everything measured together, so a field with too few earlier readings is still learning.
  if (measured(v) > 1 && (rows.length < PAGE || i + WINDOW < rows.length)) {
    const earlier = rows.slice(i + 1, i + 1 + WINDOW).filter((r) => r[keys[0]] !== null).length;
    if (earlier < NEEDED) return "learning";
  }
  return "usual";
}

/** Whole numbers strictly inside the server's limits: 60.0 to 84.0 means 61 to 83 is usual and 60 is not. */
function inside(f: Flag, kind: ReadingKind): Band {
  if (kind === "weight_kg") return { low: f.usual_low, high: f.usual_high };
  return { low: Math.floor(f.usual_low) + 1, high: Math.min(KINDS[kind].max, Math.ceil(f.usual_high) - 1) };
}

/** `rows` is the API's list, newest first. */
export function readingsOf(rows: VitalV3[], kind: ReadingKind): Readings {
  const keys = kind === "bp" ? (["systolic", "diastolic"] as const) : ([kind] as const);
  const { unit } = KINDS[kind];
  const all = rows.flatMap((v, i) => {
    const value = v[keys[0]];
    if (value === null) return [];
    const text = `${keys.map((k) => v[k]).join("/")}${unit}`;
    return [{ v, p: { id: v.id, at: v.taken_at, value, text, state: stateOf(rows, i, kind, [...keys]) } satisfies Point }];
  });
  const latest = all[0]?.p ?? null;
  const points = all.map((x) => x.p).reverse();
  if (!latest) return { points, latest, band: null, note: `0 of ${NEEDED} readings needed` };
  if (latest.state === "learning") {
    const have = rows.slice(0, WINDOW).filter((r) => r[keys[0]] !== null).length;
    return { points, latest, band: null, note: have < NEEDED ? `${have} of ${NEEDED} readings needed` : "The next reading will be compared" };
  }

  const calm = all.filter((x) => (x.p.state === "usual" || x.p.state === "learning") && rows.indexOf(x.v) < WINDOW);
  if (kind === "bp") {
    const f = flag(all[0].v, "systolic") ?? flag(all[0].v, "diastolic");
    if (f) {
      const b = inside(f, kind);
      return { points, latest, band: null, note: `Usual ${flag(all[0].v, "systolic") ? "top" : "bottom"} number: ${b.low} to ${b.high}` };
    }
    if (!calm.length) return { points, latest, band: null, note: "" };
    const span = (k: "systolic" | "diastolic", pick: (...n: number[]) => number) => pick(...calm.map((x) => x.v[k]!));
    return { points, latest, band: null, note: `Usual readings: ${span("systolic", Math.min)}/${span("diastolic", Math.min)} to ${span("systolic", Math.max)}/${span("diastolic", Math.max)}` };
  }

  // The server sends its range only with an unusual reading. Keep the newest one while every later usual reading fits it.
  const at = all.findIndex((x) => flag(x.v, kind));
  if (at >= 0) {
    const band = inside(flag(all[at].v, kind)!, kind);
    const fits = all.slice(0, at).every((x) => x.p.state !== "usual" || (x.p.value >= band.low && x.p.value <= band.high));
    if (fits) return { points, latest, band, note: `Usual: ${band.low} to ${band.high}` };
  }
  if (!calm.length) return { points, latest, band: null, note: "" };
  const values = calm.map((x) => x.p.value);
  const band = { low: Math.min(...values), high: Math.max(...values) };
  return { points, latest, band, note: `Usual readings: ${band.low} to ${band.high}` };
}

/** "you" for the account holder, otherwise the person's first name. */
export function whoIs(profile: Profile) {
  const self = profile.relation === "self";
  const name = firstName(profile.name);
  return { them: self ? "you" : name, their: self ? "your" : `${name}\u2019s`, feels: self ? "you feel" : `${name} feels` };
}

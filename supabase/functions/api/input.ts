// Checks what the browser sends and explains the first problem in plain words, with the same sentences as the Python API.
import { HttpError, type Row, safeDate } from "./py.ts";

const NAMES: Row = { file: "file", question: "question", days: "number of days", taken_on: "test date", due_on: "due date", on: "date", birth_year: "birth year", waist_cm: "waist size" };
export const BAD_REQUEST = "The request was not valid. Check what you entered and try again.";
const label = (field: string) => NAMES[field] ?? field.replaceAll("_", " ");
const bad = (field: string, why: string) => new HttpError(422, `Check the ${label(field)}: ${why}.`);

type Check = (v: unknown, field: string) => unknown;
interface Field { check: Check; required?: boolean; fallback?: unknown; nullable?: boolean }
export type Shape = Record<string, Field>;

const list = (xs: string[]) => (xs.length < 2 ? `'${xs[0]}'` : `${xs.slice(0, -1).map((x) => `'${x}'`).join(", ")} or '${xs.at(-1)}'`);
const chars = (n: number) => `${n} character${n === 1 ? "" : "s"}`;

export const text = (min: number, max: number, pattern?: RegExp): Check => (v, f) => {
  if (typeof v !== "string") throw bad(f, "input should be a valid string");
  if (v.length < min) throw bad(f, `string should have at least ${chars(min)}`);
  if (v.length > max) throw f === "question" ? new HttpError(422, "Your question is too long. Keep it under 500 characters.") : bad(f, `string should have at most ${chars(max)}`);
  if (pattern && !pattern.test(v)) throw bad(f, `string should match pattern '${pattern.source.toLowerCase()}'`);
  return v;
};
export const number = (lo: number, hi: number, whole = false, above = false): Check => (v, f) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !isFinite(n)) throw bad(f, `input should be a valid ${whole ? "integer" : "number"}`);
  if (whole && !Number.isInteger(n)) throw bad(f, "input should be a valid integer, got a number with a fractional part");
  if (above ? n <= lo : n < lo) throw bad(f, `input should be greater than ${above ? "" : "or equal to "}${lo}`);
  if (n > hi) throw bad(f, `input should be less than or equal to ${hi}`);
  return n;
};
export const int = (lo: number, hi: number) => number(lo, hi, true);
export const one = (...xs: string[]): Check => (v, f) => {
  if (!xs.includes(v as string)) throw bad(f, `input should be ${list(xs)}`);
  return v;
};
export const bool: Check = (v, f) => {
  if (typeof v !== "boolean") throw bad(f, "input should be a valid boolean");
  return v;
};
export const day: Check = (v, f) => {
  const m = typeof v === "string" ? v.match(/^(\d{4})-(\d\d)-(\d\d)(T00:00:00(\.0+)?Z?)?$/) : null;
  const d = m && safeDate(+m[1], +m[2], +m[3]);
  if (!d) throw bad(f, "input should be a valid date");
  return d;
};
/** ISO text for a moment. `zoned` says whether it came with a time zone. */
export const moment: Check = (v, f) => {
  const m = typeof v === "string" ? v.match(/^(\d{4}-\d\d-\d\d)[T ](\d\d):(\d\d)(?::(\d\d)(\.\d+)?)?\s*(Z|[+-]\d\d:?\d\d)?$/i) : null;
  if (!m || isNaN(Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4] ?? "00"}Z`))) throw bad(f, "input should be a valid datetime");
  return { date: m[1], hour: +m[2], minute: +m[3], second: +(m[4] ?? 0), at: Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4] ?? "00"}${m[5]?.slice(0, 4) ?? ""}${m[6] ?? "Z"}`), zoned: Boolean(m[6]) };
};
export const many = (item: Check | Shape, max: number, min = 0): Check => (v, f) => {
  if (!Array.isArray(v)) throw bad(f, "input should be a valid list");
  if (v.length < min) throw bad(f, `list should have at least ${min} item${min === 1 ? "" : "s"} after validation, not ${v.length}`);
  if (v.length > max) throw bad(f, `list should have at most ${max} items after validation, not ${v.length}`);
  return v.map((x, i) => (typeof item === "function" ? item(x, String(i)) : parse(item, x, String(i))));
};
export const object = (shape: Shape, strict = false): Check => (v, f) => parse(shape, v, f, strict);

export const need = (check: Check): Field => ({ check, required: true });
export const opt = (check: Check): Field => ({ check, nullable: true, fallback: null });
export const or = (check: Check, fallback: unknown): Field => ({ check, fallback });

export function parse(shape: Shape, v: unknown, field = "", strict = false): Row {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw field ? bad(field, "input should be a valid dictionary or object to extract fields from") : new HttpError(422, BAD_REQUEST);
  const out: Row = {}, input = v as Row;
  for (const [k, f] of Object.entries(shape)) {
    const x = input[k];
    if (x === undefined) {
      if (f.required) throw new HttpError(422, `The ${label(k)} is missing. Fill it in and try again.`);
      out[k] = f.fallback;
    } else out[k] = x === null && f.nullable ? null : f.check(x, k);
  }
  if (strict) for (const k of Object.keys(input)) if (!shape[k]) throw bad(k, "extra inputs are not permitted");
  return out;
}
export const clientId = opt(text(8, 80, /^[A-Za-z0-9_.:-]+$/));

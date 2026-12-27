// Reading a result row (backend/app/standardise.py), the test-name model, the vitals baseline and trends (ml.py).
import { D, L, MARKERS } from "./data.ts";
import model from "./normaliser.json" with { type: "json" };
import { daysBetween, median, num, round, type Row, safeDate, uniq } from "./py.ts";

// Units and numbers -------------------------------------------------------------------------------------
export function cleanUnit(unit?: string | null): string {
  if (!unit) return "";
  let u = unit.trim().toLowerCase().replace(/[µμ]/g, "u").replaceAll(" ", "").replace(/[×*]/g, "x");
  u = u.replaceAll("e3", "^3").replaceAll("e6", "^6").replaceAll("e9", "^9");
  u = u.replaceAll("10³", "10^3").replaceAll("10⁶", "10^6").replaceAll("10⁹", "10^9").replaceAll("10¹²", "10^12");
  u = u.replaceAll("mm³", "mm3").replaceAll("cu.mm", "cumm").replaceAll("cmm", "cumm").replaceAll("mcg", "ug");
  return u.replace(/^\.+|\.+$/g, "");
}
const NUM = "[-+]?\\d+(?:[.,]\\d+)?";
const VALUE = new RegExp(`^(${NUM})\\s*(?:[HhLl*]|high|low|\\(h\\)|\\(l\\))?$`, "i");
export function parseValue(raw?: string | null): number | null {
  if (raw == null) return null;
  const m = String(raw).trim().replaceAll(",", "").replaceAll("\u2212", "-").replace(/^[<>≤≥=]+\s*/, "").match(VALUE);
  return m ? Number(m[1]) : null;
}
export function parseRange(raw?: string | null): [number | null, number | null] {
  if (!raw) return [null, null];
  const s = String(raw).trim().toLowerCase().replaceAll(",", "").replace(/[\u2013\u2014\u2212]/g, "-").replace(new RegExp(`(${NUM})\\s+to\\s+(${NUM})`, "g"), "$1-$2");
  let m = s.match(new RegExp(`(${NUM})\\s*-\\s*(${NUM})`));
  if (m) {
    const [lo, hi] = [Number(m[1]), Number(m[2])];
    return lo <= hi ? [lo, hi] : [hi, lo];
  }
  m = s.match(new RegExp(`(?:<=|<|≤|up to|upto|below|less than)\\s*(${NUM})`));
  if (m) return [null, Number(m[1])];
  m = s.match(new RegExp(`(?:>=|>|≥|above|more than|greater than)\\s*(${NUM})`));
  return m ? [Number(m[1]), null] : [null, null];
}
const MONTH: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** Day-first dates as used in India and Australia, plus ISO and month names. */
export function parseDate(raw?: string | null): string | null {
  const s = (raw ?? "").trim().toLowerCase(), year = (y: string) => (Number(y) < 100 ? Number(y) + 2000 : Number(y));
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return safeDate(+m[1], +m[2], +m[3]);
  m = s.match(/(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})/);
  if (m) return safeDate(year(m[3]), +m[2], +m[1]) ?? safeDate(year(m[3]), +m[1], +m[2]);
  m = s.match(/(\d{1,2})(?:st|nd|rd|th)?[\s\-/]*([a-z]{3})[a-z]*[\s\-/,]*(\d{2,4})/);
  if (m && MONTH[m[2]]) return safeDate(year(m[3]), MONTH[m[2]], +m[1]);
  m = s.match(/([a-z]{3})[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  return m && MONTH[m[1]] ? safeDate(+m[3], MONTH[m[1]], +m[2]) : null;
}

// Grading ----------------------------------------------------------------------------------------------------
type Lim = number | null;
export const fmt = (code: string, v: Lim | undefined) => (v == null ? "" : round(v, MARKERS[code].decimals ?? 1).toFixed(MARKERS[code].decimals ?? 1));
export function rangeText(code: string, lo: Lim, hi: Lim): string {
  const unit = MARKERS[code].unit;
  if (lo != null && hi != null) return `${fmt(code, lo)} to ${fmt(code, hi)} ${unit}`;
  return hi != null ? `${fmt(code, hi)} ${unit} or lower` : `${fmt(code, lo)} ${unit} or higher`;
}
export function isCritical(code: string, v: number): boolean {
  const [lo, hi] = MARKERS[code].critical ?? [null, null];
  return (lo != null && v < lo) || (hi != null && v > hi);
}
function reference(code: string, sex: string | null): [Lim, Lim, string] {
  const r = MARKERS[code].ref as Record<string, [Lim, Lim]>;
  if (r.any) return [...r.any, "adults"];
  if (sex === "female" || sex === "male") return [...r[sex], sex === "female" ? "women" : "men"];
  const pick = (i: 0 | 1) => Object.values(r).map((x) => x[i]).filter((x): x is number => x != null);
  const lows = pick(0), highs = pick(1);
  return [lows.length ? Math.min(...lows) : null, highs.length ? Math.max(...highs) : null, "adults"];
}
export function grade(code: string, value: number, sex: string | null): [string, string, Lim, Lim] {
  const m = MARKERS[code], [lo, hi, who] = reference(code, sex), range = rangeText(code, lo, hi), v = fmt(code, value);
  const width = lo != null && hi != null ? hi - lo : null;
  if (hi != null && value > hi) {
    const limit = m.borderline_high ?? hi + 0.1 * (width || hi);
    if (value <= limit) return ["borderline", `${v} is just above the usual range for ${who} (${range}); it is in ${m.borderline_label || `the borderline zone up to ${fmt(code, limit)} ${m.unit}`}.`, lo, hi];
    return ["out_of_range", `${v} is above the usual range for ${who} (${range}).`, lo, hi];
  }
  if (lo != null && value < lo) {
    const limit = m.borderline_low ?? lo - 0.1 * (width || lo);
    if (value >= limit) return ["borderline", `${v} is just below the usual range for ${who} (${range}); the borderline zone goes down to ${fmt(code, limit)} ${m.unit}.`, lo, hi];
    return ["out_of_range", `${v} is below the usual range for ${who} (${range}).`, lo, hi];
  }
  return ["in_range", `${v} is within the usual range for ${who} (${range}).`, lo, hi];
}

/** One report row as a graded result. Always starts again from what was printed; never trusts a value or status sent in. */
export function standardise(row: Row, sex: string | null): Row {
  const text = (v: unknown) => String(v ?? "").trim();
  const out: Row = { raw_name: text(row.raw_name), raw_value: text(row.raw_value), raw_unit: text(row.raw_unit) || null, raw_range: text(row.raw_range) || null, marker_code: null, confidence: null, value: null, unit: null, ref_low: null, ref_high: null, status: null, rule: null, issue: null };
  let code: string | null, conf = 1;
  if (row.marker_code) {
    if (!Object.hasOwn(MARKERS, row.marker_code)) return { ...out, issue: "Choose a test from the list." };
    code = row.marker_code as string;
  } else {
    if (!out.raw_name) return { ...out, issue: "Test name missing, please add." };
    [code, conf] = normalise(out.raw_name);
  }
  out.marker_code = code;
  out.confidence = round(conf, 3);
  if (code === null) return { ...out, issue: "Test name not recognised. Choose which test this is." };
  const m = MARKERS[code];
  if (conf < L.CONFIDENT) out.issue = `Not sure which test this is (best guess: ${m.name}). Choose the test to confirm.`;
  const raw = parseValue(out.raw_value);
  if (raw === null) return { ...out, issue: out.issue ?? "Value is not a number. Type the number only." };
  const unit = cleanUnit(out.raw_unit);
  if (!unit) return { ...out, issue: out.issue ?? "Unit missing, please add." };
  const table: Record<string, [number, number]> = { [cleanUnit(m.unit)]: [1, 0] };
  for (const [k, v] of Object.entries<[number, number]>(m.conversions)) table[cleanUnit(k)] = v;
  if (!Object.hasOwn(table, unit)) return { ...out, issue: out.issue ?? `Unit '${out.raw_unit}' is not used for ${m.name}. Use one of: ${Object.keys(m.conversions).sort().join(", ")}.` };
  let value = table[unit][0] * raw + table[unit][1];
  if (value < m.plausible[0] || value > m.plausible[1]) {
    return { ...out, issue: out.issue ?? `${num(raw)} ${out.raw_unit} looks impossible for ${m.name}. Check the number and the decimal point.` };
  }
  value = round(value, (m.decimals ?? 1) + 2);
  const [status, rule, ref_low, ref_high] = grade(code, value, sex);
  return { ...out, value, unit: m.unit, ref_low, ref_high, status, rule };
}

// Test names --------------------------------------------------------------------------------------------------
export function cleanName(name: string): string {
  return name.toLowerCase().replaceAll("&", " and ").replaceAll("µ", "u")
    .replace(/\b(?:[a-z]\.)+[a-z]?\.?(?![a-z])/g, (x) => x.replaceAll(".", ""))
    .replace(/\b(method|calculated|calc|direct|test|level|levels|result)\b/g, " ")
    .replace(/[^a-z0-9+/ ]+/g, " ").replace(/\s+/g, " ").trim();
}
const ALIASES = new Map<string, string>();
for (const [code, m] of Object.entries(MARKERS)) for (const a of [m.name, ...m.aliases]) ALIASES.set(cleanName(a), code);

let coef: Int16Array | null = null;
const TERMS = new Map((model.terms as string[]).map((t, i) => [t, i]));
function predict(text: string): [string, number] {
  coef ??= new Int16Array(Uint8Array.from(atob(model.coef), (c) => c.charCodeAt(0)).buffer);
  const counts = new Map<number, number>();
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = ` ${word} `;
    for (let n = 2; n <= 4; n++) {
      for (let i = 0; i === 0 || i + n <= w.length; i++) {
        const id = TERMS.get(w.slice(i, i + n));
        if (id !== undefined) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      if (n >= w.length) break;
    }
  }
  const x = [...counts].map(([id, n]) => [id, (1 + Math.log(n)) * model.idf[id]]);
  const norm = Math.hypot(...x.map((v) => v[1])) || 1, k = model.classes.length;
  const scores = model.intercept.map((b, c) => x.reduce((s, [id, v]) => s + (v / norm) * coef![id * k + c] * model.scale, b));
  const top = Math.max(...scores), exp = scores.map((s) => Math.exp(s - top)), sum = exp.reduce((a, b) => a + b, 0);
  return [model.classes[scores.indexOf(top)], 1 / sum];
}
/** A test name as printed on a report -> [catalogue code or null, confidence 0 to 1]. */
export function normalise(name: string): [string | null, number] {
  if (!name.trim()) return [null, 0];
  const parts = [name, ...[...name.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]), name.replace(/\([^)]*\)/g, " ")].map(cleanName);
  for (const c of uniq([...parts, ...parts.map((x) => x.replace(/^(serum|plasma|s|blood|whole blood)\s+/, ""))])) {
    const code = c && ALIASES.get(c);
    if (code) return [code, 1];
  }
  const [code, conf] = predict(cleanName(name));
  return code === "__unknown__" ? [null, round(1 - conf, 3)] : [code, round(conf, 3)];
}

// Vitals: one reading against the person's own recent readings (median and spread) -------------------------------
export const VITAL_FIELDS = ["heart_rate", "systolic", "diastolic", "spo2", "weight_kg"];
export function anomaly(history: Row[], reading: Row): { assessment: string; unusual: Row } {
  const p = D.ANOMALY, recent = history.slice(-p.window), unusual: Row = {};
  let checked = 0;
  for (const f of VITAL_FIELDS) {
    if (reading[f] == null) continue;
    const past = recent.map((h) => h[f]).filter((x) => x != null) as number[];
    if (past.length < p.min_history) continue;
    checked++;
    const mid = median(past), scale = Math.max(median(past.map((x) => Math.abs(x - mid))) * 1.4826, p.floors[f] ?? 1), z = (reading[f] - mid) / scale;
    if (Math.abs(z) >= p.z_threshold) {
      const band = p.z_threshold * scale;
      unusual[f] = { value: reading[f], usual_low: round(mid - band, 1), usual_high: round(mid + band, 1), score: round(z, 2) };
    }
  }
  return { assessment: !checked ? "learning" : Object.keys(unusual).length ? "unusual" : "usual", unusual };
}

// Trends: Theil-Sen slope and level shifts ---------------------------------------------------------------------------
export function trend(points: { date: string; value: number }[], minChange: number): Row {
  const pts = [...points].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)), n = pts.length;
  if (n < 2) return { direction: "insufficient", slope_per_year: null, change: null, last_change: null, change_points: [] };
  const xs = pts.map((p) => daysBetween(pts[0].date, p.date)), ys = pts.map((p) => p.value), slopes: number[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (xs[j] !== xs[i]) slopes.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
  const slope = slopes.length ? median(slopes) : 0, total = slope * (xs[n - 1] - xs[0]), min = D.TREND.min_segment, found: string[] = [];
  const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const segment = (lo: number, hi: number) => {
    const v = ys.slice(lo, hi);
    let best = [-1, 0, 0];
    for (let k = min; k <= v.length - min; k++) {
      const a = v.slice(0, k), b = v.slice(k), [ma, mb] = [avg(a), avg(b)];
      const sd = Math.sqrt([...a.map((x) => x - ma), ...b.map((x) => x - mb)].reduce((s, r) => s + r * r, 0) / Math.max(v.length - 2, 1));
      const t = Math.abs(mb - ma) / (Math.max(sd, 1e-9) * Math.sqrt(1 / a.length + 1 / b.length));
      if (t > best[1]) best = [k, t, mb - ma];
    }
    if (best[0] > 0 && best[1] >= D.TREND.t_threshold && Math.abs(best[2]) >= minChange) {
      found.push(pts[lo + best[0]].date);
      segment(lo, lo + best[0]);
      segment(lo + best[0], hi);
    }
  };
  segment(0, n);
  return { direction: total >= minChange ? "rising" : total <= -minChange ? "falling" : "stable", slope_per_year: round(slope * 365.25, 4), change: round(total, 4), last_change: round(ys[n - 1] - ys[n - 2], 4), change_points: found.sort() };
}

export function idrs(age: number, sex: string | null, waist: number, activity: string, parents: number): Row {
  const lim = sex === "male" ? [90, 100] : [80, 90]; // women's limits are lower; used for "other" too so the score is never under-called
  const points = { age: age < 35 ? 0 : age < 50 ? 20 : 30, waist: waist < lim[0] ? 0 : waist < lim[1] ? 10 : 20, activity: D.IDRS_ACTIVITY[activity], family_history: parents * 10 };
  const score = points.age + points.waist + points.activity + points.family_history;
  return { score, band: score < 30 ? "low" : score < 60 ? "moderate" : "high", points, note: D.IDRS_NOTE };
}

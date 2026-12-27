// Small pieces of Python behaviour the API relies on: rounding, number text, dates and the seeded random generator.
// Dates are "YYYY-MM-DD" text and times are ISO text in UTC, the same as in the JSON replies.

// deno-lint-ignore no-explicit-any
export type Row = Record<string, any>;

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Row = {}) {
    super(message);
  }
}

/** Python's round(): exact halves go to the even neighbour. */
export function round(x: number, digits = 0): number {
  const [whole, part] = Math.abs(x).toFixed(digits + 40).split(".");
  let near = Number(x.toFixed(digits));
  if (/^50*$/.test(part.slice(digits))) {
    const kept = BigInt(whole + part.slice(0, digits)); // the exact value ends in a half: use the even digit
    near = Math.sign(x) * Number(`${kept % 2n ? kept + 1n : kept}e-${digits}`);
  }
  return near === 0 ? 0 : near;
}

/** Python's f"{x:g}". */
export function num(x: number): string {
  return String(Number(x.toPrecision(6)));
}

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export const uniq = <T>(xs: T[]) => [...new Set(xs)];
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
export const by = <T>(...keys: ((x: T) => string | number | boolean)[]) => (a: T, b: T) => {
  for (const k of keys) {
    const [x, y] = [k(a), k(b)];
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
};

// Days ---------------------------------------------------------------------------------------------
const DAY = 86400000;
const ms = (d: string) => Date.parse(d + "T00:00:00Z");
export const addDays = (d: string, n: number) => new Date(ms(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);
export const weekday = (d: string) => (new Date(ms(d)).getUTCDay() + 6) % 7; // Monday is 0
export const weekStart = (d: string) => addDays(d, -weekday(d));
export const yearOf = (d: string) => Number(d.slice(0, 4));
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const month = (d: string) => MONTHS[Number(d.slice(5, 7)) - 1];
export const dayNo = (d: string) => Number(d.slice(8, 10));
/** "18 Dec 2026" */
export const shortDate = (d: string) => `${d.slice(8, 10)} ${month(d).slice(0, 3)} ${d.slice(0, 4)}`;
/** "8 December", or "8 December 2026" */
export const fmtDay = (d: string, year = false) => `${dayNo(d)} ${month(d)}${year ? ` ${d.slice(0, 4)}` : ""}`;
export function safeDate(y: number, m: number, d: number): string | null {
  const s = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const t = new Date(s + "T00:00:00Z");
  return y >= 1 && !isNaN(+t) && t.toISOString().slice(0, 10) === s ? s : null;
}

// Times --------------------------------------------------------------------------------------------
/** ISO text as Python writes it: six decimals or none, and +00:00. */
export const iso = (t: number | Date) => new Date(t).toISOString().replace(/\.(\d{3})Z$/, (_, f) => (f === "000" ? "" : `.${f}000`) + "+00:00");
export const nowIso = () => iso(Date.now());
export const utcToday = () => new Date().toISOString().slice(0, 10);

const formats = new Map<string, Intl.DateTimeFormat>();
function format(tz: string) {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    formats.set(tz, f);
  }
  return f;
}
export const DEFAULT_TZ = "Asia/Kolkata";
export function validTz(name: string): boolean {
  if (!/^[A-Z][A-Za-z]*([\/_+-][A-Za-z0-9]+)*$/.test(name)) return false;
  try {
    format(name);
    return true;
  } catch {
    return false;
  }
}
const tzOf = (p: Row) => (validTz(p.time_zone ?? "") ? p.time_zone : DEFAULT_TZ);
export function local(profile: Row, at: string | number = Date.now()) {
  const v: Row = {};
  for (const { type, value } of format(tzOf(profile)).formatToParts(new Date(at))) v[type] = value;
  return { date: `${v.year}-${v.month}-${v.day}`, hour: Number(v.hour), minute: v.minute as string, second: Number(v.second), time: `${v.hour}:${v.minute}` };
}
export const localToday = (p: Row) => local(p).date;
export const localDate = (at: string, p: Row) => local(p, at).date;
/** A wall-clock time in the person's zone, as a moment in milliseconds. */
export function localMoment(date: string, hour: number, minute: number, p: Row, seconds = 0): number {
  const want = ms(date) + (hour * 60 + minute) * 60000 + seconds * 1000;
  let t = want;
  for (let i = 0; i < 3; i++) {
    const l = local(p, t);
    t += want - (ms(l.date) + l.hour * 3600000 + Number(l.minute) * 60000 + l.second * 1000);
  }
  return t;
}
export function localText(at: string, p: Row): string {
  const l = local(p, at);
  return `${WEEKDAYS[weekday(l.date)]} ${fmtDay(l.date)}, ${l.time}`;
}

// Python's random.Random(seed) ------------------------------------------------------------------------
export class Random {
  private mt = new Uint32Array(624);
  private i = 624;
  private next: number | null = null;
  constructor(seed: number) {
    const mt = this.mt;
    mt[0] = 19650218;
    for (let j = 1; j < 624; j++) mt[j] = Math.imul(1812433253, mt[j - 1] ^ (mt[j - 1] >>> 30)) + j;
    let i = 1;
    for (let k = 0; k < 624; k++) {
      mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + seed;
      if (++i >= 624) [mt[0], i] = [mt[623], 1];
    }
    for (let k = 0; k < 623; k++) {
      mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i;
      if (++i >= 624) [mt[0], i] = [mt[623], 1];
    }
    mt[0] = 0x80000000;
  }
  private word(): number {
    const mt = this.mt;
    if (this.i >= 624) {
      for (let k = 0; k < 624; k++) {
        const y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff);
        mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      this.i = 0;
    }
    let y = mt[this.i++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    return (y ^ (y >>> 18)) >>> 0;
  }
  random() {
    const a = this.word() >>> 5, b = this.word() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }
  below(n: number): number {
    const bits = 32 - Math.clz32(n);
    let r = this.word() >>> (32 - bits);
    while (r >= n) r = this.word() >>> (32 - bits);
    return r;
  }
  choice = <T>(xs: T[]) => xs[this.below(xs.length)];
  randint = (a: number, b: number) => a + this.below(b - a + 1);
  uniform = (a: number, b: number) => a + (b - a) * this.random();
  shuffle<T>(xs: T[]) {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = this.below(i + 1);
      [xs[i], xs[j]] = [xs[j], xs[i]];
    }
  }
  gauss(mu: number, sigma: number): number {
    let z = this.next;
    this.next = null;
    if (z === null) {
      const a = this.random() * 2 * Math.PI, r = Math.sqrt(-2 * Math.log(1 - this.random()));
      z = Math.cos(a) * r;
      this.next = Math.sin(a) * r;
    }
    return mu + z * sigma;
  }
}

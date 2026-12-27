// How closely confirmed results match people who have a condition. The same steps as backend/app/scores.py.
import { D, MARKERS } from "./data.ts";
import type { Row } from "./py.ts";

type X = (number | null)[];
let loaded: Promise<Row> | undefined; // 4 MB, so only read when somebody opens the scores
const load = () => (loaded ??= import("./health_model.json", { with: { type: "json" } }).then((m) => m.default as unknown as Row));

function walk(t: Row, x: X, single: boolean): number {
  let i = 0;
  while (t.l[i] !== -1) {
    const v = x[t.f[i]], left = v === null ? Boolean(t.m[i]) : (single ? Math.fround(v) : v) <= t.t[i];
    i = left ? t.l[i] : t.r[i];
  }
  return t.v[i];
}
const chance = (z: number) => 1 / (1 + Math.exp(-z));
const total = (trees: Row[], x: X, single: boolean) => trees.reduce((a, t) => a + walk(t, x, single), 0);

// deno-lint-ignore no-explicit-any
function run(p: Row, x: X): any {
  switch (p.type) {
    case "steps": return p.steps.reduce((a: X, s: Row) => run(s, a), x);
    case "fill": return [...x.map((v, i) => v ?? p.values[i]), ...p.flags.map((i: number) => (x[i] === null ? 1 : 0))];
    case "scale": return x.map((v, i) => (v! - p.mean[i]) / p.scale[i]);
    case "linear": {
      const z = p.start + p.weights.reduce((a: number, w: number, i: number) => a + w * x[i]!, 0);
      return p.chance ? chance(z) : z;
    }
    case "forest": return total(p.trees, x, true) / p.trees.length;
    case "boost": return chance(p.start + total(p.trees, x, false));
    default: return run(p.final, p.models.map((m: Row) => run(m, x)));
  }
}

export async function scores(age: number | null, sex: string | null, pregnant: boolean, values: Record<string, number>, pressure: [number, number] | null): Promise<Row> {
  const S = D.SCORES, model = await load(), conditions = Object.entries(model.conditions as Record<string, Row>);
  const known = new Set(conditions.flatMap(([, m]) => m.inputs as string[]));
  const used = Object.entries(values).filter(([k]) => known.has(k) && k in MARKERS);
  const out: Row = { scores: [], reason: null, used: used.length, pressure_used: pressure !== null, note: S.NOTE, made_on: model.made_on };
  const stop = age === null ? "age" : age < S.MIN_AGE ? "young" : pregnant ? "pregnant" : sex !== "female" && sex !== "male" ? "sex" : used.length < S.MIN_RESULTS ? "few" : null;
  if (stop) return { ...out, reason: { code: stop, text: S.REASONS[stop] } };
  const person: Record<string, number> = { ...Object.fromEntries(used), age: Math.min(age!, 80), female: sex === "female" ? 1 : 0 }; // the survey stops at 80
  if (pressure) [person.systolic, person.diastolic] = pressure;
  out.scores = conditions.map(([code, m]) => {
    const x: X = m.inputs.map((c: string) => person[c] ?? null), p: number = run(m.model, x);
    const moved = (m.inputs as string[]).flatMap((c, i) => {
      if (c === "female" || x[i] === null) return [];
      const d = p - run(m.model, x.with(i, m.median[c]));
      return Math.abs(d) >= 0.01 ? [{ size: Math.abs(d), why: { code: c, name: S.NAMES[c] ?? MARKERS[c].name, raises: d > 0 } }] : [];
    });
    return {
      code, title: m.title, said: S.SAID[code], score: Math.floor(100 * p + 0.5), typical: Math.floor(100 * m.typical + 0.5), ask_doctor: p >= m.cut,
      why: moved.sort((a, b) => b.size - a.size).slice(0, 3).map((w) => w.why), mostly_age_sex: m.mostly_age_sex, finds: m.finds, clears: m.clears,
    };
  });
  return out;
}

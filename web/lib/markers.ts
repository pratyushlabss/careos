import type { Status } from "./types";

/**
 * The part of backend/app/catalog.py the browser needs to draw a range bar from real numbers.
 * The API sends ref_low and ref_high with every result; it does not send borderline limits, so the
 * ones the catalog sets explicitly are copied here. For every other test the backend's grade() uses
 * "10 % of the range width beyond the limit", and so does bandsFor() below.
 * Keep in step with catalog.py. A clinician must review these thresholds before real use.
 */
export const BORDERLINE: Record<string, { low?: number; high?: number }> = {
  hba1c: { high: 6.4 },
  glucose_fasting: { high: 125 },
  glucose_pp: { high: 199 },
  total_cholesterol: { high: 239 },
  ldl: { high: 159 },
  triglycerides: { high: 199 },
  egfr: { low: 60 },
  vitamin_d: { low: 20 },
};

/** Decimal places used when showing a value, from catalog.py. */
export const DECIMALS: Record<string, number> = {
  hba1c: 1, glucose_fasting: 0, glucose_pp: 0, total_cholesterol: 0, ldl: 0, hdl: 0, triglycerides: 0,
  haemoglobin: 1, wbc: 1, platelets: 0, rbc: 2, hematocrit: 1, mcv: 0, ferritin: 0, creatinine: 2, bun: 0,
  egfr: 0, uric_acid: 1, urine_acr: 0, sodium: 0, potassium: 1, calcium: 1, alt: 0, ast: 0, alp: 0,
  bilirubin_total: 1, albumin: 1, tsh: 2, free_t4: 2, vitamin_d: 0, vitamin_b12: 0, crp: 1,
};

export type Cap = "lavender" | "gold" | "grey";

/** Which blood tube a test uses (Figma Tube component): purple for HbA1c and blood count, grey for glucose, gold for chemistry. */
export function capFor(code: string | null | undefined, area?: string | null): Cap {
  if (!code) return "gold";
  if (code === "hba1c" || area === "Blood") return "lavender";
  if (code.startsWith("glucose")) return "grey";
  return "gold";
}

export interface Bands {
  low: number | null;
  high: number | null;
  borderlineLow: number | null;
  borderlineHigh: number | null;
}

/** Normal and borderline limits for a result, the same way backend grade() works them out. */
export function bandsFor(code: string | null | undefined, low: number | null, high: number | null): Bands {
  const width = low !== null && high !== null ? high - low : null;
  const set = (code && BORDERLINE[code]) || {};
  const borderlineHigh = high === null ? null : set.high ?? high + 0.1 * (width || high);
  const borderlineLow = low === null ? null : set.low ?? low - 0.1 * (width || low);
  return { low, high, borderlineLow, borderlineHigh };
}

/** Status of a value against its bands, mirroring backend grade(). Used only for sample data and previews. */
export function gradeValue(code: string, value: number, low: number | null, high: number | null): Status {
  const b = bandsFor(code, low, high);
  if (high !== null && value > high) return value <= (b.borderlineHigh ?? high) ? "borderline" : "out_of_range";
  if (low !== null && value < low) return value >= (b.borderlineLow ?? low) ? "borderline" : "out_of_range";
  return "in_range";
}

export function fmtValue(code: string | null | undefined, v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "";
  const d = code && code in DECIMALS ? DECIMALS[code] : Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2;
  return v.toFixed(d);
}

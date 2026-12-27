export type Status = "in_range" | "borderline" | "out_of_range";

export interface Profile {
  id: string;
  name: string;
  relation: string;
  sex: "female" | "male" | "other" | null;
  birth_year: number | null;
  age: number | null;
  is_demo: boolean;
}

export interface Alert {
  level: "urgent" | "attention" | "watch";
  rule: string;
  title: string;
  text: string;
  marker_code: string | null;
  value: number | null;
  unit: string | null;
  report_id: string | null;
  taken_on: string | null;
}

export interface Trend {
  direction: "rising" | "falling" | "stable" | "insufficient";
  slope_per_year: number | null;
  change: number | null;
  last_change: number | null;
  change_points: string[];
}

export interface HistoryPoint {
  taken_on: string;
  value: number;
  status: Status;
  report_id?: string;
}

export interface MarkerSummary {
  code: string;
  name: string;
  area: string;
  about: string;
  latest: {
    value: number;
    unit: string;
    status: Status;
    rule: string;
    ref_low: number | null;
    ref_high: number | null;
    taken_on: string;
    report_id: string;
  };
  history: HistoryPoint[];
  trend: Trend;
}

export interface Vital {
  id: string;
  taken_at: string;
  heart_rate: number | null;
  systolic: number | null;
  diastolic: number | null;
  spo2: number | null;
  weight_kg: number | null;
  assessment: "usual" | "unusual" | "learning" | null;
  unusual: Record<string, { value: number; usual_low: number; usual_high: number; score: number }>;
}

export interface Reminder {
  id: string;
  title: string;
  due_on: string;
  done: boolean;
  overdue: boolean;
}

export interface Dashboard {
  profile: Profile;
  alerts: Alert[];
  markers: MarkerSummary[];
  areas: string[];
  latest_vitals: Vital | null;
  reminders: Reminder[];
}

export interface ResultRow {
  id: string;
  report_id: string;
  raw_name: string;
  raw_value: string;
  raw_unit: string | null;
  raw_range: string | null;
  marker_code: string | null;
  name: string | null;
  area: string | null;
  about: string | null;
  confidence: number | null;
  value: number | null;
  unit: string | null;
  ref_low: number | null;
  ref_high: number | null;
  status: Status | null;
  rule: string | null;
  issue: string | null;
  edited: boolean;
  confirmed: boolean;
  taken_on: string | null;
  previous?: { value: number; taken_on: string; report_id: string; change: number; change_text: string } | null;
}

export interface Report {
  id: string;
  filename: string;
  mime: string;
  lab_name: string | null;
  taken_on: string | null;
  status: "needs_review" | "confirmed";
  reader: string;
  message: string | null;
  has_file: boolean;
  created_at: string;
  result_count: number;
  out_of_range_count: number;
  rows?: ResultRow[];
}

export interface TimelineItem {
  kind: "report" | "visit" | "prescription" | "note" | "medicine";
  id: string;
  date: string;
  title: string;
  detail: string | null;
  report_id: string | null;
}

export interface Medicine {
  id: string;
  name: string;
  dose: string | null;
  schedule: string | null;
  started_on: string;
  active: boolean;
  taken_today: boolean;
  adherence_7d: { taken: number; expected: number; percent: number | null };
}

export interface Share {
  id: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  active: boolean;
  token?: string;
  path?: string;
}

export interface SummaryMarker {
  code: string;
  name: string;
  area: string;
  value: number;
  unit: string;
  status: Status;
  ref_low: number | null;
  ref_high: number | null;
  range_text: string;
  taken_on: string;
  direction: Trend["direction"];
  history: HistoryPoint[];
}

export interface Summary {
  profile: { name: string; sex: string | null; age: number | null; is_sample: boolean };
  generated_on: string;
  markers: SummaryMarker[];
  alerts: Alert[];
  medicines: Medicine[];
  latest_vitals: Vital | null;
  /** Ticked questions from the next visit, at most five. An older server does not send them. */
  questions?: string[];
  footer: string;
  expires_at?: string;
}

export interface AskAnswer {
  answer: string;
  sources: { report_id: string; taken_on: string | null; lab_name: string | null }[];
  mode: string;
}

export interface CareEvent {
  id: string;
  kind: "visit" | "prescription" | "note";
  title: string;
  on: string;
  notes: string | null;
}

export interface CatalogMarker {
  code: string;
  name: string;
  unit: string;
  area: string;
  loinc: string;
  units: string[];
}

export interface Idrs {
  score: number;
  band: "low" | "moderate" | "high";
  points: Record<string, number>;
  age: number;
}

/** How closely confirmed results match people who have a condition (backend/app/scores.py). */
export interface ResultScore {
  code: string;
  title: string;
  said: string;
  score: number;
  typical: number;
  ask_doctor: boolean;
  why: { code: string; name: string; raises: boolean }[];
  mostly_age_sex: boolean;
  finds: number;
  clears: number;
}
export interface ResultScores {
  scores: ResultScore[];
  reason: { code: "age" | "young" | "pregnant" | "sex" | "few"; text: string } | null;
  used: number;
  pressure_used: boolean;
  note: string;
  made_on: string;
}

export interface NewProfile {
  name: string;
  relation: string;
  sex: "female" | "male" | "other";
  birth_year: number;
  consent: true;
}

export interface ConfirmRowInput {
  raw_name: string;
  raw_value: string;
  raw_unit: string | null;
  raw_range: string | null;
  marker_code?: string | null;
}

export interface VitalInput {
  taken_at?: string;
  heart_rate?: number | null;
  systolic?: number | null;
  diastolic?: number | null;
  spo2?: number | null;
  weight_kg?: number | null;
}

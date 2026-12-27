"use client";

/**
 * The version 3 routes (docs/claude/API-V3.md): today, tracking, moving, recovery, goals, check-ups,
 * visits, patterns and the emergency card. Types come from the API itself (`npm run gen:api`).
 * Sample mode answers the same paths from lib/sample-v3.ts.
 */
import { request, USE_SAMPLE } from "./api";
import type { components } from "./api-schema";
import { enqueue, isNetworkError, newClientId, type QueuedLog } from "./offline";

export type S = components["schemas"];
export type Today = S["TodayOut"];
export type Log = S["DailyLogOut"];
export type VitalV3 = S["VitalOut"];
export type BpWeek = S["BpWeekOut"];
export type Symptom = S["SymptomOut"];
export type Workout = S["WorkoutOut"];
export type Plan = S["WorkoutPlanOut"];
export type Goal = S["GoalOut"];
export type Recovery = S["RecoveryPlanOut"];
export type CheckUp = S["CheckUpOut"];
export type Visit = S["VisitOut"];
export type VisitPrep = S["VisitPrepOut"];
export type EmergencyCard = S["EmergencyCardOut"];
export type Urgent = S["Urgent"];
type In<K extends keyof S> = Partial<S[K]>;

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (USE_SAMPLE) return (await import("./sample-v3")).sampleV3(method, path, body) as Promise<T>;
  return request<T>(path, { method, body });
}

const p = (pid: string, rest: string) => `/profiles/${encodeURIComponent(pid)}/${rest}`;
const e = encodeURIComponent;

/** `data` is what the server saved. Without a connection it is null and the log waits on this phone. */
export type Logged<T> = { data: T; queued: false } | { data: null; queued: true };

async function log<T>(path: string, body: object, label: string): Promise<Logged<T>> {
  const client_id = newClientId();
  const full = { ...body, client_id };
  try {
    return { data: await send<T>("POST", path, full), queued: false };
  } catch (err) {
    if (!isNetworkError(err)) throw err;
    enqueue({ client_id, path, body: full, label });
    return { data: null, queued: true };
  }
}

/** Sends one waiting log again. The same client_id means it can never be saved twice. */
export const resend = (q: QueuedLog) => send<{ urgent?: Urgent | null } | null>("POST", q.path, q.body);

export const care = {
  today: (pid: string) => send<Today>("GET", p(pid, "today")),
  takeDose: (pid: string, id: string) => send<unknown>("POST", p(pid, `medicines/${e(id)}/doses`), {}),
  setReminder: (pid: string, id: string, done: boolean) => send<unknown>("PATCH", p(pid, `reminders/${e(id)}`), { done }),
  addReminder: (pid: string, body: { title: string; due_on: string }) => send<unknown>("POST", p(pid, "reminders"), body),

  // Track
  logs: (pid: string, days = 30) => send<Log[]>("GET", p(pid, `daily-logs?days=${days}`)),
  addLog: (pid: string, body: In<"DailyLogIn">, label: string) => log<Log>(p(pid, "daily-logs"), body, label),
  checkIn: (pid: string, body: In<"CheckInIn">) => log<S["CheckInResult"]>(p(pid, "check-in"), body, "Check-in"),
  vitals: (pid: string) => send<VitalV3[]>("GET", p(pid, "vitals")),
  addVital: (pid: string, body: In<"VitalIn">, label: string) => log<VitalV3>(p(pid, "vitals"), { taken_at: new Date().toISOString(), ...body }, label),
  bpWeek: (pid: string) => send<BpWeek>("GET", p(pid, "vitals/bp-week")),
  symptoms: (pid: string) => send<Symptom[]>("GET", p(pid, "symptoms")),
  addSymptom: (pid: string, body: In<"SymptomIn">) => log<S["SymptomResult"]>(p(pid, "symptoms"), body, "Symptom"),
  updateSymptom: (pid: string, id: string, body: In<"SymptomPatch">) => send<Symptom>("PATCH", p(pid, `symptoms/${e(id)}`), body),
  importTotals: (pid: string, body: S["ImportIn"]) => send<S["ImportResult"]>("POST", p(pid, "imports"), body),

  // Move
  activity: (pid: string) => send<S["ActivityOut"]>("GET", p(pid, "workouts/week")),
  readiness: (pid: string) => send<S["ReadinessOut"]>("GET", p(pid, "readiness")),
  workoutPlan: (pid: string, q: { equipment: string; minutes: number; level: string }) =>
    send<Plan>("GET", p(pid, `workouts/plan?equipment=${e(q.equipment)}&minutes=${q.minutes}&level=${q.level}`)),
  addWorkout: (pid: string, body: In<"WorkoutIn">) => log<Workout>(p(pid, "workouts"), body, "Workout"),
  goals: (pid: string) => send<S["GoalsOut"]>("GET", p(pid, "goals")),
  addGoal: (pid: string, body: S["GoalIn"]) => send<Goal>("POST", p(pid, "goals"), body),
  updateGoal: (pid: string, id: string, body: In<"GoalPatch">) => send<Goal>("PATCH", p(pid, `goals/${e(id)}`), body),

  // Recover
  recovery: (pid: string) => send<Recovery[]>("GET", p(pid, "recovery-plans")),
  addRecovery: (pid: string, body: S["PlanIn"]) => send<Recovery>("POST", p(pid, "recovery-plans"), body),
  confirmStep: (pid: string, plan: string, step: string) => send<Recovery>("POST", p(pid, `recovery-plans/${e(plan)}/steps/${e(step)}/confirm`), {}),
  stepDone: (pid: string, plan: string, step: string, done: boolean) => send<Recovery>("POST", p(pid, `recovery-plans/${e(plan)}/steps/${e(step)}/done`), { done }),
  addPain: (pid: string, plan: string, body: In<"PainIn">) => log<S["PainResult"]>(p(pid, `recovery-plans/${e(plan)}/pain`), body, "Pain score"),

  // Plan
  checkUps: (pid: string) => send<S["CheckUpsOut"]>("GET", p(pid, "check-ups")),
  addCheckUp: (pid: string, body: S["CheckUpIn"]) => send<CheckUp>("POST", p(pid, "check-ups"), body),
  updateCheckUp: (pid: string, id: string, body: In<"CheckUpPatch">) => send<CheckUp>("PATCH", p(pid, `check-ups/${e(id)}`), body),
  visits: (pid: string) => send<Visit[]>("GET", p(pid, "visits")),
  addVisit: (pid: string, body: S["VisitIn"]) => send<Visit>("POST", p(pid, "visits"), body),
  visitPrep: (pid: string, vid: string) => send<VisitPrep>("GET", p(pid, `visits/${e(vid)}/prep`)),
  addQuestion: (pid: string, vid: string, body: { text: string; source: string; chosen: boolean }) =>
    send<S["VisitQuestionOut"]>("POST", p(pid, `visits/${e(vid)}/questions`), body),
  chooseQuestion: (pid: string, vid: string, qid: string, chosen: boolean) =>
    send<S["VisitQuestionOut"]>("PATCH", p(pid, `visits/${e(vid)}/questions/${e(qid)}`), { chosen }),
  afterVisit: (pid: string, vid: string, notes: string) => send<Visit>("POST", p(pid, `visits/${e(vid)}/after`), { notes }),
  visitReminders: (pid: string, vid: string, reminders: { title: string; due_on: string }[]) =>
    send<unknown>("POST", p(pid, `visits/${e(vid)}/reminders`), { reminders }),
  card: (pid: string) => send<EmergencyCard>("GET", p(pid, "emergency-card")),
  saveCard: (pid: string, body: S["CardIn"]) => send<EmergencyCard>("PUT", p(pid, "emergency-card"), body),
  reviewCard: (pid: string) => send<EmergencyCard>("POST", p(pid, "emergency-card/reviewed"), {}),

  // Understand
  explained: (pid: string, rid: string) => send<S["ExplainedOut"]>("GET", p(pid, `reports/${e(rid)}/explained`)),
  patterns: (pid: string) => send<S["PatternsOut"]>("GET", p(pid, "patterns")),
  review: (pid: string) => send<S["SundayReviewOut"]>("GET", p(pid, "sunday-review")),
};

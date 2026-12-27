"use client";

/**
 * Every request the website makes, typed, matching the routes in docs/BUILD.md (Phase 2).
 *
 * NEXT_PUBLIC_USE_SAMPLE_DATA=true  -> every call is answered by lib/sample.ts (made-up data for Asha
 *                                      Raman) and the app shows a "Sample data" label.
 * anything else                     -> only the real API at NEXT_PUBLIC_API_URL. A failed request is
 *                                      shown as an error; it never falls back to sample data.
 */
import { clearCache } from "./cache";
import { clearOutbox, outboxSize } from "./offline";
import { loadSupabase, maybeSignedIn } from "./supabase";
import type {
  AskAnswer,
  CareEvent,
  CatalogMarker,
  ConfirmRowInput,
  Dashboard,
  Idrs, ResultScores,
  Medicine,
  NewProfile,
  Profile,
  Reminder,
  Report,
  Share,
  Summary,
  TimelineItem,
  Vital,
  VitalInput,
  Alert,
} from "./types";

export const USE_SAMPLE = process.env.NEXT_PUBLIC_USE_SAMPLE_DATA === "true";
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
/** An Edge Function normally runs near the visitor. Ours should run beside the database, which it asks many times. */
const REGION: Record<string, string> = API_URL.includes(".supabase.co/") ? { "x-region": process.env.NEXT_PUBLIC_API_REGION || "eu-west-1" } : {};
const TOKEN_KEY = "mycareos.token";
const WAKE_AFTER_MS = 4000;

export class ApiError extends Error {
  status: number;
  issues?: { row: number; raw_name: string; issue: string }[];
  constructor(status: number, message: string, issues?: ApiError["issues"]) {
    super(message);
    this.status = status;
    this.issues = issues;
  }
}

/* ---------- "Waking the server": any request slower than 4 s turns this on until it ends ---------- */
type Listener = () => void;
const listeners = new Set<Listener>();
let slow = 0;
export function subscribeWaking(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function isWaking() {
  return slow > 0;
}
function setSlow(delta: number) {
  slow = Math.max(0, slow + delta);
  listeners.forEach((l) => l());
}

/* ---------- Sign-in token ---------- */
export function setDemoToken(token: string | null) {
  sessionStorage.removeItem(PROFILES_KEY); // it may belong to someone else's sign-in
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function getToken(): Promise<string | null> {
  const sb = maybeSignedIn() ? await loadSupabase() : null;
  if (sb) {
    const { data } = await sb.auth.getSession();
    if (data.session) return data.session.access_token;
  }
  return typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY);
}

export async function hasSession(): Promise<boolean> {
  if (USE_SAMPLE) return true;
  return Boolean(await getToken());
}

/** Where the emergency card is kept when someone saves it to this phone. */
export const CARD_KEY = "mycareos.card";
/** The list of people, kept until the tab closes so a reload shows the page at once. */
export const PROFILES_KEY = "mycareos.profiles";
/** Sets finished in a workout that is not saved yet, so a reload does not lose them. */
export const WORKOUT_KEY = "mycareos.workout";

/** Signs out and removes health details kept on this device. False if the person chose to stay signed in. */
export async function signOut(): Promise<boolean> {
  const waiting = outboxSize();
  if (waiting && !window.confirm(`${waiting === 1 ? "1 log has" : `${waiting} logs have`} not been sent yet. Signing out deletes ${waiting === 1 ? "it" : "them"} from this device.`)) return false;
  clearOutbox();
  clearCache();
  Object.keys(sessionStorage).filter((k) => k.startsWith("mycareos.risk.")).forEach((k) => sessionStorage.removeItem(k));
  setDemoToken(null);
  localStorage.removeItem("mycareos.profile");
  localStorage.removeItem(CARD_KEY);
  localStorage.removeItem(WORKOUT_KEY);
  sessionStorage.removeItem(PROFILES_KEY);
  const sb = maybeSignedIn() ? await loadSupabase() : null;
  if (sb) await sb.auth.signOut();
  return true;
}

/* ---------- Transport ---------- */
interface Options {
  method?: string;
  body?: unknown;
  form?: FormData;
  auth?: boolean;
  blob?: boolean;
}

export async function request<T>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { ...REGION };
  if (opts.auth !== false) {
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  let marked = false;
  const timer = setTimeout(() => {
    marked = true;
    setSlow(1);
  }, WAKE_AFTER_MS);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method: opts.method || "GET", headers, body, cache: "no-store" });
  } catch {
    throw new ApiError(0, "We could not reach the server. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
    if (marked) setSlow(-1);
  }
  if (res.status === 401 && opts.auth !== false) setDemoToken(null);
  if (!res.ok) {
    let detail = res.status === 401 ? "Your session has ended. Open the demo or sign in again." : "Something went wrong. Try again in a minute.";
    let issues;
    try {
      const j = await res.json();
      if (typeof j.detail === "string") detail = j.detail;
      issues = j.issues;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, detail, issues);
  }
  if (opts.blob) return (await res.blob()) as T;
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const p = (pid: string) => `/profiles/${encodeURIComponent(pid)}`;

/* ---------- The client ---------- */
export interface Client {
  health(): Promise<{ status: string }>;
  demoSignIn(): Promise<{ token: string }>;
  listProfiles(): Promise<Profile[]>;
  createProfile(body: NewProfile): Promise<Profile>;
  dashboard(pid: string): Promise<Dashboard>;
  uploadReport(pid: string, file: File): Promise<Report>;
  listReports(pid: string): Promise<Report[]>;
  getReport(pid: string, rid: string): Promise<Report>;
  reportFile(pid: string, rid: string): Promise<Blob>;
  confirmReport(pid: string, rid: string, body: { taken_on: string; lab_name: string | null; rows: ConfirmRowInput[] }): Promise<Report>;
  deleteReport(pid: string, rid: string): Promise<void>;
  timeline(pid: string, kind?: TimelineItem["kind"]): Promise<TimelineItem[]>;
  listVitals(pid: string): Promise<Vital[]>;
  addVital(pid: string, body: VitalInput): Promise<Vital>;
  listMedicines(pid: string): Promise<Medicine[]>;
  addMedicine(pid: string, body: { name: string; dose?: string | null; schedule?: string | null }): Promise<Medicine>;
  logDose(pid: string, mid: string): Promise<Medicine>;
  listReminders(pid: string): Promise<Reminder[]>;
  addReminder(pid: string, body: { title: string; due_on: string }): Promise<Reminder>;
  updateReminder(pid: string, id: string, body: { title?: string; due_on?: string; done?: boolean }): Promise<Reminder>;
  listEvents(pid: string): Promise<CareEvent[]>;
  addEvent(pid: string, body: { kind: CareEvent["kind"]; title: string; on: string; notes?: string | null }): Promise<CareEvent>;
  alerts(pid: string): Promise<{ alerts: Alert[] }>;
  ask(pid: string, question: string): Promise<AskAnswer>;
  idrs(pid: string, q: { waist_cm: number; activity: "both" | "either" | "neither"; parents_with_diabetes: number }): Promise<Idrs>;
  resultScores(pid: string): Promise<ResultScores>;
  summaryPdf(pid: string): Promise<Blob>;
  createShare(pid: string, body: { days: number; consent: boolean }): Promise<Share>;
  listShares(pid: string): Promise<Share[]>;
  revokeShare(pid: string, sid: string): Promise<void>;
  shared(token: string): Promise<Summary>;
  sharedPdf(token: string): Promise<Blob>;
  exportData(): Promise<unknown>;
  deleteData(): Promise<void>;
  markers(): Promise<CatalogMarker[]>;
}

const http: Client = {
  health: () => request("/health", { auth: false }),
  demoSignIn: () => request("/auth/demo", { method: "POST", auth: false }),
  listProfiles: () => request("/profiles"),
  createProfile: (body) => request("/profiles", { method: "POST", body }),
  dashboard: (pid) => request(`${p(pid)}/dashboard`),
  uploadReport: (pid, file) => {
    const form = new FormData();
    form.append("file", file);
    return request(`${p(pid)}/reports`, { method: "POST", form });
  },
  listReports: (pid) => request(`${p(pid)}/reports`),
  getReport: (pid, rid) => request(`${p(pid)}/reports/${encodeURIComponent(rid)}`),
  reportFile: (pid, rid) => request(`${p(pid)}/reports/${encodeURIComponent(rid)}/file`, { blob: true }),
  confirmReport: (pid, rid, body) => request(`${p(pid)}/reports/${encodeURIComponent(rid)}/confirm`, { method: "POST", body }),
  deleteReport: (pid, rid) => request(`${p(pid)}/reports/${encodeURIComponent(rid)}`, { method: "DELETE" }),
  timeline: (pid, kind) => request(`${p(pid)}/timeline${kind ? `?kind=${kind}` : ""}`),
  listVitals: (pid) => request(`${p(pid)}/vitals`),
  addVital: (pid, body) => request(`${p(pid)}/vitals`, { method: "POST", body }),
  listMedicines: (pid) => request(`${p(pid)}/medicines`),
  addMedicine: (pid, body) => request(`${p(pid)}/medicines`, { method: "POST", body }),
  logDose: (pid, mid) => request(`${p(pid)}/medicines/${encodeURIComponent(mid)}/doses`, { method: "POST", body: {} }),
  listReminders: (pid) => request(`${p(pid)}/reminders`),
  addReminder: (pid, body) => request(`${p(pid)}/reminders`, { method: "POST", body }),
  updateReminder: (pid, id, body) => request(`${p(pid)}/reminders/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  listEvents: (pid) => request(`${p(pid)}/events`),
  addEvent: (pid, body) => request(`${p(pid)}/events`, { method: "POST", body }),
  alerts: (pid) => request(`${p(pid)}/alerts`),
  ask: (pid, question) => request(`${p(pid)}/ask`, { method: "POST", body: { question } }),
  resultScores: (pid) => request(`${p(pid)}/risk/scores`),
  idrs: (pid, q) =>
    request(`${p(pid)}/risk/idrs?waist_cm=${q.waist_cm}&activity=${q.activity}&parents_with_diabetes=${q.parents_with_diabetes}`),
  summaryPdf: (pid) => request(`${p(pid)}/summary.pdf`, { blob: true }),
  createShare: (pid, body) => request(`${p(pid)}/shares`, { method: "POST", body }),
  listShares: (pid) => request(`${p(pid)}/shares`),
  revokeShare: (pid, sid) => request(`${p(pid)}/shares/${encodeURIComponent(sid)}`, { method: "DELETE" }),
  shared: (token) => request(`/shared/${encodeURIComponent(token)}`, { auth: false }),
  sharedPdf: (token) => request(`/shared/${encodeURIComponent(token)}/summary.pdf`, { auth: false, blob: true }),
  exportData: () => request("/me/export"),
  deleteData: () => request("/me/data", { method: "DELETE" }),
  markers: () => request("/markers"),
};

let sampleClient: Client | null = null;
async function sample(): Promise<Client> {
  if (!sampleClient) sampleClient = (await import("./sample")).createSampleClient();
  return sampleClient;
}

/** The client the app uses. In sample mode the sample module is loaded on first use, so real builds never ship it. */
export const api: Client = new Proxy({} as Client, {
  get(_t, key: keyof Client) {
    if (!USE_SAMPLE) return http[key];
    return async (...args: unknown[]) => {
      const c = await sample();
      return (c[key] as (...a: unknown[]) => Promise<unknown>)(...args);
    };
  },
});

/* ---------- Files ---------- */
/** Open a protected file (PDF, report) in a new tab without putting the token in a URL. */
export async function openBlob(load: () => Promise<Blob>) {
  const win = window.open("", "_blank");
  try {
    const blob = await load();
    const url = URL.createObjectURL(blob);
    if (win) win.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    win?.close();
    throw e;
  }
}

export async function downloadBlob(load: () => Promise<Blob>, filename: string) {
  const blob = await load();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong. Try again in a minute.";
}

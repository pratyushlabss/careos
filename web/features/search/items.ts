import type { IconName } from "@/components/ui/Icon";
import type { S } from "@/lib/care";
import { fmtDate, STATUS_WORDS } from "@/lib/format";
import { withUnit, worstFirst } from "@/lib/insight";
import type { MarkerSummary, Medicine, Status, TimelineItem } from "@/lib/types";

export type FindKind = "test" | "action" | "screen" | "medicine" | "check-up" | "record";

export interface FindItem {
  id: string;
  kind: FindKind;
  title: string;
  /** Shown on the right: a value, a date, or what kind of thing this is. */
  sub: string;
  status?: Status;
  icon: IconName;
  href: string;
  /** Everyday words that should also find this. Never shown. */
  words?: string;
}

const URGENT: FindItem = {
  id: "urgent", kind: "action", title: "Open urgent help", sub: "Emergency numbers", icon: "alert", href: "/urgent/",
  words: "emergency ambulance 112 000 999 911 14416 call sos help now crisis chest pain breathing stroke bleeding fainting allergy suicide",
};

/**
 * Words that may mean an emergency (the red flags in MASTER-PROMPT section 1). Urgent help then comes first,
 * whatever else was typed. This only orders the list; it does not judge how serious anything is.
 */
const RED_FLAGS =
  /\b(emergenc|urgent|ambulance|sos\b|911\b|112\b|000\b|999\b|chest|heart attack|stroke|seizure|unconscious|faint|passed out|collaps|chok|poison|overdos|anaphyla|suicid|kill (my|him|her)|self.?harm|hurt(ing)? myself|want to die|end my life|(can'?t|cannot|can not|trouble|hard to|difficulty|difficult|short(ness)? of) ?breath|breathless|not breathing|stopped breathing|severe|bleeding|face droop|slurred)/i;

const screen = (href: string, title: string, icon: IconName, words = "", sub = "Screen"): FindItem => ({ id: `s${href}`, kind: "screen", title, sub, icon, href, words });
const action = (id: string, title: string, icon: IconName, href: string, words = ""): FindItem => ({ id: `a-${id}`, kind: "action", title, sub: "Action", icon, href, words });

const SCREENS: FindItem[] = [
  screen("/home/", "Today", "home", "home dashboard start summary"),
  screen("/results/", "Results", "results", "blood tests lab reports body areas"),
  screen("/trends/", "Trends", "trends", "chart graph history over time change"),
  screen("/track/", "Track", "track", "log vitals pulse hr bpm mood glucose reading add record", "Log heart rate, weight, sugar or sleep"),
  screen("/ask/", "Ask", "ask", "question chat ai assistant explain"),
  screen("/alerts/", "Alerts", "bell", "warning notification medicines tablets pills vitals"),
  screen("/risk/", "Risk scores", "risk", "diabetes sugar idrs waist chance heart kidney blood pressure prediction model"),
  screen("/timeline/", "Timeline", "clock", "records visits notes reports prescriptions history"),
  screen("/goals/", "Goals", "target", "target habit walking plan"),
  screen("/workout/", "Workouts", "gym", "exercise gym strength dumbbell training fitness"),
  screen("/recovery/", "Recovery", "recovery", "rehab physio pain surgery injury knee clinic"),
  screen("/check-ups/", "Check-ups", "calendar", "checkup screening due vaccine reminder appointment"),
  screen("/visit/", "Visit prep", "note", "doctor appointment questions clinic gp"),
  screen("/patterns/", "Your patterns", "idea", "sleep links insight sunday review"),
  screen("/share/", "Share", "share", "with a doctor gp summary link pdf print send"),
  screen("/emergency-card/", "Emergency card", "card", "blood group allergies contact ice sos"),
  screen("/profiles/", "Family", "people", "profiles person parent child switch add someone"),
  screen("/connected/", "Connected apps", "watch", "apple health csv import steps wearable google fit"),
  screen("/settings/", "Settings", "settings", "dark mode theme light 3d motion time zone"),
  screen("/privacy/", "Privacy and data", "lock", "export delete download account security"),
  screen("/more/", "More", "more", "menu sign out"),
];

const ACTIONS: FindItem[] = [
  action("upload", "Add a report", "upload", "/upload/", "upload scan photo camera pdf blood test lab new"),
  action("bp", "Log blood pressure", "heart", "/track/blood-pressure/", "bp reading hypertension systolic diastolic add record"),
  action("checkin", "Do today's check-in", "check", "/track/check-in/", "log daily sleep energy soreness mood add"),
  action("symptom", "Log a symptom", "pulse", "/track/symptoms/", "symptoms pain headache fever cough dizzy tired sick unwell add record"),
  action("compare", "Compare two reports", "trends", "/trends/#compare", "difference before after change"),
  action("medicine", "Add a medicine", "pill", "/alerts/#medicines", "medication tablet pill drug dose prescription"),
  action("reminder", "Add a reminder", "calendar", "/check-ups/", "alarm remember due"),
  URGENT,
];

/** Shown before anything is typed. */
const START = ["urgent", "a-upload", "a-bp", "a-compare", "s/results/", "s/trends/", "s/alerts/", "s/risk/"];

/** Everyday names for tests, by catalogue code. */
const TEST_WORDS: Record<string, string> = {
  hba1c: "sugar diabetes a1c hb1ac glycated average glucose",
  glucose_fasting: "blood sugar diabetes fbs fasting",
  glucose_pp: "blood sugar diabetes ppbs after food meal",
  total_cholesterol: "fat lipid heart", ldl: "bad cholesterol fat lipid heart", hdl: "good cholesterol fat lipid heart", triglycerides: "cholesterol fat lipid heart tg",
  haemoglobin: "hemoglobin hb hgb iron anaemia anemia blood count cbc", ferritin: "iron stores anaemia anemia",
  wbc: "white cells infection blood count cbc", platelets: "clotting blood count cbc", rbc: "red cells blood count cbc", hematocrit: "haematocrit pcv blood count cbc", mcv: "red cell size blood count cbc",
  creatinine: "kidney renal kft", bun: "urea kidney renal kft", egfr: "kidney renal gfr", uric_acid: "gout kidney", urine_acr: "kidney urine protein albumin",
  sodium: "salt electrolytes", potassium: "salt electrolytes", calcium: "bone",
  alt: "liver sgpt lft", ast: "liver sgot lft", alp: "liver bone lft", bilirubin_total: "liver jaundice lft", albumin: "liver protein lft",
  tsh: "thyroid", free_t4: "thyroid", vitamin_d: "vit bone sunshine", vitamin_b12: "vit b12 nerves", crp: "inflammation infection",
};

export interface PersonData {
  markers?: MarkerSummary[];
  timeline?: TimelineItem[];
  medicines?: Medicine[];
  checkUps?: S["CheckUpsOut"];
}

const RECORD_ICON: Record<TimelineItem["kind"], IconName> = { report: "file", visit: "calendar", prescription: "pill", note: "note", medicine: "pill" };
const longDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

/** Everything that can be found, for this person. Any part may be missing: the rest still works. */
export function buildItems({ markers, timeline, medicines, checkUps }: PersonData): FindItem[] {
  const tests = worstFirst(markers ?? []).map<FindItem>((m) => ({
    id: `t-${m.code}`, kind: "test", title: m.name, icon: "results", href: `/result/?code=${encodeURIComponent(m.code)}`,
    sub: withUnit(m.code, m.latest.value, m.latest.unit), status: m.latest.status,
    words: `${m.area} ${STATUS_WORDS[m.latest.status]} ${TEST_WORDS[m.code] ?? ""}`,
  }));
  const meds = (medicines ?? []).map<FindItem>((m) => ({
    id: `m-${m.id}`, kind: "medicine", title: m.name, icon: "pill", href: "/alerts/#medicines",
    sub: [m.dose, m.active ? m.schedule : "Stopped"].filter(Boolean).join(", ") || "Medicine", words: "medicine medication tablet pill dose",
  }));
  const groups = checkUps ? [...checkUps.due_now, ...checkUps.upcoming, ...checkUps.ask_next_visit, ...checkUps.done] : [];
  const checks = groups.map<FindItem>((c, i) => ({
    id: `c-${c.id ?? i}`, kind: "check-up", title: c.title, icon: "calendar", href: "/check-ups/",
    sub: c.subtitle ?? "Check-up", words: "check-up checkup due reminder",
  }));
  // A medicine already listed above is not repeated as "Started ...".
  const known = new Set((medicines ?? []).map((m) => m.id));
  const records = (timeline ?? []).filter((r) => !(r.kind === "medicine" && known.has(r.id))).map<FindItem>((r) => ({
    id: `r-${r.kind}-${r.id}`, kind: "record", title: r.kind === "report" ? `${r.title} report` : r.title, icon: RECORD_ICON[r.kind], sub: fmtDate(r.date),
    href: r.kind === "report" && r.report_id ? `/report/?id=${encodeURIComponent(r.report_id)}` : "/timeline/",
    words: `${r.kind} ${r.detail ?? ""} ${longDate(r.date)}`,
  }));
  return [...tests, ...ACTIONS, ...SCREENS, ...meds, ...checks, ...records];
}

const LIMIT = 8;
/** Little words people type in a sentence. They are skipped unless nothing else was typed. */
const SKIP = new Set("a an the my me i is are was in on of for to and or what whats how do does show find see open look up please".split(" "));
const KIND_BONUS: Record<FindKind, number> = { test: 0.5, action: 0.45, screen: 0.4, medicine: 0.35, "check-up": 0.2, record: 0 };

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019]/g, "'").toLowerCase();
const split = (s: string) => plain(s).split(/[\s,()/&:;?!"-]+/).map((w) => w.replace(/^[.']+|[.']+$/g, "")).filter(Boolean);

function score(item: FindItem, tokens: string[], phrase: string): number {
  const title = split(item.title);
  const sub = split(`${item.sub} ${item.kind}`);
  const words = split(item.words ?? "");
  const all = plain(`${item.title} ${item.sub} ${item.words ?? ""}`);
  let total = 0;
  for (const t of tokens) {
    const at = title.findIndex((w) => w.startsWith(t));
    const s = at === 0 ? 5 : at > 0 ? 4 : words.includes(t) ? (item.kind === "test" ? 5 : 3) : sub.some((w) => w.startsWith(t)) || words.some((w) => w.startsWith(t)) ? 2 : t.length > 2 && all.includes(t) ? 1 : 0;
    if (!s) return 0;
    total += s;
  }
  if (plain(item.title) === phrase) total += 6;
  else if (phrase.length > 2 && plain(item.title).startsWith(phrase)) total += 2;
  return total / tokens.length + KIND_BONUS[item.kind];
}

/** Items that match every typed word, best first, at most 8. Runs in the browser; the text goes nowhere. */
export function find(items: FindItem[], query: string): FindItem[] {
  const words = split(query);
  if (!words.length) return START.flatMap((id) => items.find((i) => i.id === id) ?? []);
  const useful = words.filter((w) => !SKIP.has(w));
  const tokens = useful.length ? useful : words;
  const hits = items
    .map((item) => ({ item, s: score(item, tokens, words.join(" ")) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.item);
  return (RED_FLAGS.test(plain(query)) ? [URGENT, ...hits.filter((h) => h.id !== URGENT.id)] : hits).slice(0, LIMIT);
}

// Ask (backend/app/companion.py): emergencies and medicine questions get fixed answers and never reach the AI.
// The AI sees only this person's confirmed results for the tests asked about, and an answer with any other number
// in it is thrown away for a plain one built from the records.
import { complete } from "./ai.ts";
import { D, MARKERS } from "./data.ts";
import { detectEmergency, ruleTexts, urgentResponse } from "./guidance.ts";
import { byMarker, type Person } from "./health.ts";
import { round, type Row, shortDate, uniq } from "./py.ts";
import { cleanName, fmt } from "./results.ts";

export function safetyReply(question: string): Row | null {
  const found = detectEmergency(question), emergency = ruleTexts("emergency_words").text;
  if (found) return { answer: found.kind === "self_harm" ? `${emergency} ${ruleTexts("self_harm").text}` : emergency, sources: [], mode: "emergency", urgent: urgentResponse(found.kind, found.matched) };
  if (new RegExp(D.ASK.MED_VERB, "i").test(question) && new RegExp(D.ASK.MED_NOUN, "i").test(question)) return { answer: D.ASK.MEDICINE, sources: [], mode: "medicine", urgent: null };
  return null;
}
export function markersIn(question: string): string[] {
  const q = ` ${cleanName(question)} `, found: string[] = [];
  for (const [code, m] of Object.entries(MARKERS)) {
    const named = [m.name, ...m.aliases].map(cleanName).some((a) => (a.length >= 3 || a === "hb") && new RegExp(`(?<![a-z0-9])${a.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?![a-z0-9])`).test(q));
    if (named) found.push(code);
  }
  for (const [pattern, codes] of Object.entries<string[]>(D.ASK.TOPICS)) if (new RegExp(pattern).test(q)) found.push(...codes);
  return uniq(found);
}
const NUMBER = /(?<![\w.])\d+(?:\.\d+)?/g;
/** Every number in the answer must come from the records, the question or the tests' descriptions. */
export function numbersOk(answer: string, records: Row[], question: string, codes: string[]): boolean {
  const facts = records.map((r) => ({ ...r, report_id: undefined })), source = `${JSON.stringify(facts)} ${question} ${codes.map((c) => MARKERS[c].about).join(" ")}`;
  const allowed = [...source.replaceAll("-", " ").matchAll(NUMBER)].map((m) => Number(m[0]));
  return [...answer.replaceAll(",", "").matchAll(NUMBER)].every(([n]) => allowed.some((a) => round(a, n.split(".")[1]?.length ?? 0) === Number(n)));
}
function template(rows: Record<string, Row[]>): string {
  const list = Object.entries(rows);
  if (!list.length) return `There are no confirmed results for this yet. Upload a report and confirm it, then ask again. ${D.ASK.DISCLAIMER}`;
  const words: Row = { in_range: "which is within the usual range", borderline: "which is borderline", out_of_range: "which is outside the usual range" };
  const parts = list.map(([code, series]) => {
    const m = MARKERS[code], last = series.at(-1)!, prev = series.at(-2);
    const before = prev ? ` Before that it was ${fmt(code, prev.value)} ${prev.unit} on ${shortDate(prev.taken_on)}.` : "";
    return `${m.name}: your latest result was ${fmt(code, last.value)} ${last.unit} on ${shortDate(last.taken_on)}, ${words[last.status]}.${before} ${m.about}`;
  });
  return `Here is what your records show.\n\n${parts.join("\n\n")}\n\n${D.ASK.DISCLAIMER}`;
}
export async function ask(who: Person, question: string): Promise<Row> {
  const fixed = safetyReply(question);
  if (fixed) return fixed;
  const codes = markersIn(question), [results, reports] = await Promise.all([who.results(), who.reports()]);
  // A general question gets the latest of each test; a question about a test gets its six most recent.
  const rows = Object.fromEntries(Object.entries(byMarker(results)).filter(([c]) => !codes.length || codes.includes(c)).map(([c, s]) => [c, s.slice(codes.length ? -6 : -1)]));
  const plain = { answer: template(rows), mode: "template", urgent: null };
  if (!Object.keys(rows).length) return { ...plain, sources: [] };
  const lab = new Map(reports.map((r) => [r.id, r]));
  const sources = uniq(Object.values(rows).flat().map((r) => r.report_id)).filter((id) => lab.has(id)).map((id) => ({ report_id: id, taken_on: lab.get(id)!.taken_on, lab_name: lab.get(id)!.lab_name }))
    .sort((a, b) => ((a.taken_on ?? "") < (b.taken_on ?? "") ? 1 : (a.taken_on ?? "") > (b.taken_on ?? "") ? -1 : 0));
  const records = Object.entries(rows).flatMap(([code, series]) => series.map((r) => {
    const range = [r.ref_low, r.ref_high].filter((x) => x !== null).map((x) => fmt(code, x));
    return { test: MARKERS[code].name, value: fmt(code, r.value), unit: r.unit, date: r.taken_on, status: r.status.replaceAll("_", " "), usual_range: range.length === 2 ? range.join(" to ") : range.length ? `${range[0]} or ${r.ref_high !== null ? "lower" : "higher"}` : null, report_id: r.report_id, lab: lab.get(r.report_id)?.lab_name ?? null };
  }));
  const reply = await complete([{ role: "system", content: D.ASK.SYSTEM }, { role: "user", content: `Records:\n${JSON.stringify(records, null, 1)}\n\nQuestion: ${question}` }], "chat", { max_tokens: 1200, temperature: 0.2 });
  if (!reply || !numbersOk(reply.text.trim(), records, question, Object.keys(rows))) return { ...plain, sources };
  return { answer: reply.text.trim(), sources, mode: reply.provider, urgent: null };
}

const LOGS: [RegExp, string, string][] = [
  [/blood pressure|\bbp\b/i, "blood_pressure", "Log a blood pressure reading"], [/sleep|slept/i, "sleep", "Log last night's sleep"], [/weight|weigh/i, "weight", "Log your weight"],
  [/heart rate|pulse/i, "heart_rate", "Log your heart rate"], [/blood sugar|glucose|sugar level/i, "blood_sugar", "Log a blood sugar reading"], [/walk|workout|exercise|steps/i, "workout", "Log a workout"],
  [/tired|headache|pain|dizzy|sore|cough|fever|nause/i, "symptom", "Write down this symptom"],
];
/** Suggested actions. None of them runs until the person taps it. */
export async function askActions(who: Person, question: string, mode: string): Promise<Row[]> {
  if (mode === "emergency" || mode === "medicine") return [];
  const visit = (await who.visits()).findLast((v) => Date.parse(v.starts_at) >= Date.parse(who.now)), codes = markersIn(question);
  const actions: Row[] = [
    { type: "add_to_visit_notes", label: "Add to visit notes", payload: { text: question, visit_id: visit?.id ?? null, source: "ask" } },
    { type: "set_reminder", label: "Set a reminder", payload: { title: codes.length ? `Repeat ${MARKERS[codes[0]].name} test` : `Ask the doctor: ${question.slice(0, 80)}`, due_on: null } },
  ];
  const log = LOGS.find(([p]) => p.test(question));
  if (log) actions.push({ type: "log_this", label: log[2], payload: { kind: log[1] } });
  return actions;
}

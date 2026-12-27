import type { Visit } from "@/lib/care";
import { cleanName, fmtDate, rangeText, STATUS_WORDS } from "@/lib/format";
import { withUnit, worstFirst } from "@/lib/insight";
import type { Dashboard, Medicine } from "@/lib/types";

/** The soonest visit still to come. */
export function nextVisit(visits: Visit[]): Visit | null {
  return visits.filter((v) => v.upcoming).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id))[0] ?? null;
}

/** The questions a doctor sees: the same choice as visit_questions() in backend/app/summary.py. Keep them in step. */
export function sharedQuestions(visits: Visit[]): string[] {
  return (nextVisit(visits)?.questions ?? [])
    .filter((q) => q.chosen)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map((q) => q.text.trim().split(/\s+/).join(" "))
    .filter(Boolean)
    .slice(0, 5);
}

/** The shared summary as plain text, to paste into a message or a note. */
export function summaryText(dash: Dashboard, medicines: Medicine[], questions: string[]): string {
  const { profile, markers, alerts, latest_vitals: v } = dash;
  const who = [cleanName(profile.name), profile.sex === "other" ? null : profile.sex, profile.age].filter(Boolean).join(", ");
  const active = medicines.filter((m) => m.active);
  const vitals = v
    ? [
        v.heart_rate !== null ? `heart rate ${v.heart_rate} bpm` : null,
        v.systolic !== null && v.diastolic !== null ? `blood pressure ${v.systolic}/${v.diastolic}` : null,
        v.spo2 !== null ? `oxygen ${v.spo2}%` : null,
        v.weight_kg !== null ? `weight ${v.weight_kg} kg` : null,
      ].filter(Boolean)
    : [];
  const part = (title: string, lines: string[]) => (lines.length ? ["", title, ...lines.map((l) => `- ${l}`)] : []);
  return [
    `MyCareOS health summary${profile.is_demo ? " (sample data for a made-up person)" : ""}`,
    `${who}. Made ${fmtDate(new Date().toISOString())}.`,
    ...part(
      "Latest results",
      worstFirst(markers).map((m) => {
        const l = m.latest;
        const range = l.ref_low === null && l.ref_high === null ? "" : ` Usual range ${rangeText(m.code, l.ref_low, l.ref_high, l.unit)}.`;
        return `${m.name}: ${withUnit(m.code, l.value, l.unit)}, ${STATUS_WORDS[l.status].toLowerCase()}, ${fmtDate(l.taken_on)}.${range}`;
      }),
    ),
    ...(markers.length ? [] : ["", "No confirmed results yet."]),
    ...part("Alerts", alerts.slice(0, 6).map((a) => `${a.level === "urgent" ? "Urgent" : a.level === "attention" ? "Needs attention" : "Watch"}: ${a.title}`)),
    ...part("Medicines, as entered by the patient", active.map((m) => [m.name, m.dose, m.schedule].filter(Boolean).join(", "))),
    ...part("Latest home reading", v && vitals.length ? [`${fmtDate(v.taken_at)}: ${vitals.join(", ")}`] : []),
    ...part("Questions from the patient", questions),
    "",
    "MyCareOS explains results. It does not diagnose.",
  ].join("\n");
}

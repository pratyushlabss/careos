// The doctor summary: the same facts as JSON for the shared page and as a PDF (backend/app/summary.py).
import { PDFDocument, type PDFFont, rgb, StandardFonts } from "pdf-lib";
import { D, MARKERS } from "./data.ts";
import { eag, egfr, nonHdl } from "./guidance.ts";
import { ageOf, alertsFor, byMarker, medicineJson, type Person, stillTaken, vitalJson } from "./health.ts";
import { cap, num, type Row } from "./py.ts";
import { fmt, rangeText, trend } from "./results.ts";

const FOOTER = "MyCareOS explains results. It does not diagnose.";

/** The questions the person ticked for their next visit, and nothing else from the visit. */
async function visitQuestions(who: Person): Promise<string[]> {
  const [visits, questions] = await Promise.all([who.visits(), who.questions()]);
  const next = visits.filter((v) => Date.parse(v.starts_at) >= Date.parse(who.now)).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || (a.id < b.id ? -1 : 1))[0];
  return questions.filter((q) => q.visit_id === next?.id && q.chosen).sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1)).map((q) => q.text.split(/\s+/).filter(Boolean).join(" ")).filter(Boolean).slice(0, 5);
}
/** Worked out from the latest results and marked as such. eGFR appears only here, and only for adults. */
function calculated(series: Record<string, Row[]>, who: Person): Row[] {
  const last = (c: string) => series[c]?.at(-1), out: Row[] = [], cr = last("creatinine"), a1c = last("hba1c"), tc = last("total_cholesterol"), hdl = last("hdl");
  const kidneys = cr && egfr(cr.value, ageOf(who.p, cr.taken_on), who.p.sex);
  if (kidneys) out.push({ ...kidneys, from: `Creatinine ${fmt("creatinine", cr.value)} ${cr.unit} on ${cr.taken_on}` });
  if (a1c) out.push({ ...eag(a1c.value), from: `HbA1c ${fmt("hba1c", a1c.value)} % on ${a1c.taken_on}` });
  if (tc && hdl && tc.report_id === hdl.report_id) out.push({ ...nonHdl(tc.value, hdl.value), from: `Same report, ${tc.taken_on}` });
  return out;
}
export const byArea = (a: Row, b: Row) => D.AREAS.indexOf(a.area) - D.AREAS.indexOf(b.area) || (a.name < b.name ? -1 : 1);
export async function buildSummary(who: Person): Promise<Row> {
  const [results, meds, doses, vital, alerts, questions] = await Promise.all([who.results(), who.medicines(), who.doses(), who.latestVital(), alertsFor(who), visitQuestions(who)]);
  const series = byMarker(results), p = who.p;
  const markers = Object.entries(series).map(([code, rows]) => {
    const m = MARKERS[code], l = rows.at(-1)!;
    return {
      code, name: m.name, area: m.area, loinc: m.loinc, value: l.value, unit: l.unit, status: l.status, ref_low: l.ref_low, ref_high: l.ref_high, range_text: rangeText(code, l.ref_low, l.ref_high), taken_on: l.taken_on, report_id: l.report_id,
      direction: trend(rows.map((r) => ({ date: r.taken_on, value: r.value })), m.min_change).direction, history: rows.map((r) => ({ taken_on: r.taken_on, value: r.value, status: r.status })),
    };
  }).sort(byArea);
  return {
    profile: { name: p.name, sex: p.sex, age: who.age, is_sample: p.is_demo }, calculated: calculated(series, who), generated_on: who.today, markers, alerts,
    medicines: meds.filter((m) => stillTaken(m, who.today)).map((m) => medicineJson(m, doses, who.today)), latest_vitals: vital ? vitalJson(vital) : null, questions, footer: FOOTER,
  };
}

// PDF ------------------------------------------------------------------------------------------------------------
const colour = (hex: string) => rgb(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]));
const INK = colour("#1d1530"), MAIN = colour("#5b3a8c"), STRIPE = colour("#f4f1f8");
const STATUS: Record<string, [string, ReturnType<typeof rgb>]> = { in_range: ["In range", colour("#1a7f4b")], borderline: ["Borderline", colour("#9a5b00")], out_of_range: ["Out of range", colour("#b3261e")] };
export async function renderPdf(s: Row): Promise<Uint8Array> {
  const doc = await PDFDocument.create(), mm = 72 / 25.4, left = 14 * mm, width = 595.28 - 2 * left;
  doc.setTitle("MyCareOS summary");
  const plain = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const known = new Set(plain.getCharacterSet());
  const safe = (t: string) => [...t.replace(/\s+/g, " ")].map((c) => (known.has(c.codePointAt(0)!) ? c : "?")).join("");
  let page = doc.addPage([595.28, 841.89]), y = 841.89 - 12 * mm;
  const room = (h: number) => {
    if (y - h < 12 * mm) [page, y] = [doc.addPage([595.28, 841.89]), 841.89 - 12 * mm];
  };
  const wrap = (t: string, font: PDFFont, size: number) => {
    const lines: string[] = [""];
    for (const word of safe(t).split(" ")) {
      const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) lines[lines.length - 1] = next;
      else lines.push(word);
    }
    return lines;
  };
  const write = (t: string, size = 7.5, font = plain, color = INK, gap = 0) => {
    y -= gap;
    for (const line of wrap(t, font, size)) {
      room(size * 1.3);
      y -= size * 1.3;
      page.drawText(line, { x: left, y, size, font, color });
    }
  };
  const heading = (t: string) => {
    room(30);
    write(t, 10, bold, MAIN, 8);
    y -= 3;
  };
  const p = s.profile;
  write("MyCareOS health summary", 15, bold);
  write(`${[p.name, p.age ? `${p.age} years` : null, p.sex ? cap(p.sex) : null].filter(Boolean).join(", ")}. Generated ${s.generated_on}. Results confirmed by the patient from their lab reports.`, 8.5, plain, INK, 3);
  if (p.is_sample) write("Sample data for a made-up person.", 8.5);
  if (s.markers.length) {
    heading("Latest results");
    const cols = [44, 28, 42, 24, 22, 20].map((w) => w * mm);
    const row = (cells: string[], font: PDFFont, stripe: boolean, status?: string) => {
      room(12.5);
      y -= 12.5;
      if (stripe) page.drawRectangle({ x: left, y: y - 3.5, width: 180 * mm, height: 12.5, color: STRIPE });
      let x = left + 4;
      cells.forEach((c, i) => {
        let t = safe(c);
        while (t.length > 1 && font.widthOfTextAtSize(t, 7.5) > cols[i] - 5) t = t.slice(0, -1);
        page.drawText(t, { x, y, size: 7.5, font, color: i === 3 && status ? STATUS[status]?.[1] ?? INK : INK });
        x += cols[i];
      });
    };
    row(["Test", "Result", "Usual range", "Status", "Date", "Trend"], bold, false);
    page.drawLine({ start: { x: left, y: y - 3.5 }, end: { x: left + 180 * mm, y: y - 3.5 }, thickness: 0.6, color: MAIN });
    s.markers.slice(0, 30).forEach((m: Row, i: number) => row([m.name, `${fmt(m.code, m.value)} ${m.unit}`, m.range_text, STATUS[m.status]?.[0] ?? "", m.taken_on, m.direction], plain, i % 2 === 1, m.status));
    y -= 4;
    if (s.markers.length > 30) write(`${s.markers.length - 30} more results are on the shared page.`);
  } else write("No confirmed results yet.", 8.5);
  if (s.calculated.length) {
    heading("Calculated by MyCareOS, not your lab");
    write(s.calculated.map((c: Row) => `${c.name}: ${num(c.value)} ${c.unit} (${c.formula}; ${c.from})`).join("; "));
  }
  if (s.alerts.length) {
    heading("Alerts");
    for (const a of s.alerts.slice(0, 6)) write(`${cap(a.level)}: ${a.title}`);
  }
  if (s.medicines.length) {
    heading("Medicines (as entered by the patient)");
    write(s.medicines.map((m: Row) => [m.name, m.dose, m.schedule].filter(Boolean).join(", ")).join("; "));
  }
  const v = s.latest_vitals;
  if (v) {
    heading("Latest home reading");
    write(`${v.taken_at.slice(0, 10)}: ${[v.heart_rate && `heart rate ${num(v.heart_rate)}`, v.systolic && v.diastolic && `BP ${num(v.systolic)}/${num(v.diastolic)}`, v.spo2 && `SpO2 ${num(v.spo2)}%`, v.weight_kg && `weight ${num(v.weight_kg)} kg`].filter(Boolean).join(", ")}`);
  }
  if (s.questions.length) {
    heading("Questions from the patient");
    s.questions.forEach((q: string, i: number) => write(`${i + 1}. ${q}`));
  }
  write(`${FOOTER} Ranges are general adult reference ranges.`, 7.5, plain, INK, 6);
  return await doc.save();
}

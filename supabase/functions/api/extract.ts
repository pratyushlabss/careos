// Reading a report (backend/app/extraction.py). A PDF with text is read here and its text goes nowhere else.
// A photo or scan goes to the vision model, if one is set up. If nothing can read it, the person types the values.
import { getDocumentProxy } from "unpdf";
import { complete } from "./ai.ts";
import { D, L } from "./data.ts";
import type { Row } from "./py.ts";
import { normalise, parseDate, parseRange, parseValue } from "./results.ts";

export interface Reading { reader: string; rows: Row[]; lab_name: string | null; taken_on: string | null; message: string }
const manual = (): Reading => ({ reader: "manual", rows: [], lab_name: null, taken_on: null, message: D.READ.MANUAL });

/** The file type from its first bytes, never its name. */
export function sniff(b: Uint8Array): string | null {
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (at(0, "%PDF-")) return "application/pdf";
  if (at(0, "\xff\xd8\xff")) return "image/jpeg";
  if (at(0, "\x89PNG\r\n\x1a\n")) return "image/png";
  return at(0, "RIFF") && at(8, "WEBP") ? "image/webp" : null;
}
export const EXTENSIONS: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const noRange = (s: string) => parseRange(s).every((x) => x === null);
export function parseLine(line: string): Row | null {
  const cols = line.trim().split(/\s{2,}|\t/).map((c) => c.trim()).filter(Boolean), name = cols[0] ?? "";
  if (cols.length < 2 || /^(test|investigation|parameter|test name|description|analyte)s?$/i.test(name) || !/[a-z]/i.test(name)) return null;
  let rest = cols.slice(1), value: string | null = null, unit: string | null = null, range: string | null = null;
  for (const [i, c] of rest.entries()) {
    const m = parseValue(c) === null ? c.match(/^([<>]?\s*[-+]?\d+(?:[.,]\d+)?)\s*([HhLl*])?\s+([^\d\s].{0,20})$/) : null;
    if (parseValue(c) !== null) value = c;
    else if (m && parseValue(m[1]) !== null) [value, unit] = [m[1], m[3].trim()];
    if (value !== null) {
      rest = rest.slice(i + 1);
      break;
    }
  }
  if (value === null) return null;
  for (const c of rest) {
    if (range === null && !noRange(c)) range = c;
    else if (unit === null && c.length <= 20 && /[a-zA-Z%µμ/]/.test(c) && noRange(c)) unit = c;
  }
  const [code, conf] = normalise(name);
  return code === null || (conf < 0.5 && range === null) ? null : { raw_name: name.slice(0, 200), raw_value: value.slice(0, 200), raw_unit: unit, raw_range: range };
}
function parseReport(text: string): { rows: Row[]; lab_name: string | null; taken_on: string | null } {
  const lines = text.split("\n").filter((l) => l.trim());
  const first = (ls: string[]) => ls.map(parseDate).find(Boolean) ?? null;
  return {
    rows: lines.map(parseLine).filter((r): r is Row => r !== null).slice(0, L.MAX_ROWS),
    lab_name: lines.slice(0, 10).find((l) => /lab|laborator|diagnostic|pathology|hospital|clinic|health/i.test(l))?.trim().slice(0, 120) ?? null,
    taken_on: first(lines.filter((l) => /collect|sample|report|date|drawn|received/i.test(l))) ?? first(lines),
  };
}

/** Lines of text as they sit on the page, with two spaces wherever there is a gap between columns. */
async function pdfText(data: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(data.slice()), out: string[] = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 10); n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent();
    const bits = (items as Row[]).filter((i) => i.str?.trim()).map((i) => ({ s: i.str as string, x: i.transform[4] as number, y: i.transform[5] as number, w: i.width as number, size: Math.hypot(i.transform[2], i.transform[3]) || 10 }));
    bits.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: (typeof bits)[] = [];
    for (const b of bits) {
      const line = lines.at(-1);
      if (line && Math.abs(line[0].y - b.y) <= b.size * 0.4) line.push(b);
      else lines.push([b]);
    }
    for (const line of lines) {
      let text = "", end = 0;
      for (const b of line.sort((a, c) => a.x - c.x)) {
        const gap = b.x - end;
        text += (text === "" ? "" : gap > b.size * 0.8 ? "   " : gap > b.size * 0.12 ? " " : "") + b.s;
        end = b.x + b.w;
      }
      out.push(text);
    }
  }
  return out.join("\n");
}
/** Page photos inside a scanned PDF: scanners store them as whole JPEG files. */
function scans(b: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < b.length - 3 && out.length < 3; i++) {
    if (b[i] !== 0xff || b[i + 1] !== 0xd8 || b[i + 2] !== 0xff) continue;
    let end = i + 3;
    const stop = [..."endstream"].map((c) => c.charCodeAt(0));
    while (end < b.length && !stop.every((c, k) => b[end + k] === c)) end++;
    if (end - i > 10000) out.push(b.slice(i, end));
    i = end;
  }
  return out;
}

const short = (v: unknown) => (v == null ? null : String(v).trim().slice(0, 200) || null);
function base64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
async function readImages(images: [Uint8Array, string][]): Promise<Reading> {
  const content = [{ type: "text", text: "Copy every test result in this report." }, ...images.map(([d, mime]) => ({ type: "image_url", image_url: { url: `data:${mime};base64,${base64(d)}` } }))];
  const reply = await complete([{ role: "system", content: D.READ.PROMPT }, { role: "user", content }], "vision", { temperature: 0, max_tokens: 1500, response_format: { type: "json_object" } });
  if (!reply) return manual();
  try {
    const t = reply.text, json = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
    const rows = (json.rows ?? []).map((r: Row) => ({ raw_name: short(r.raw_name), raw_value: short(r.raw_value), raw_unit: short(r.raw_unit), raw_range: short(r.raw_range) }));
    if (rows.length > L.MAX_ROWS || rows.some((r: Row) => !r.raw_name || !r.raw_value)) return manual();
    return { reader: `${reply.provider}_vision`, rows, lab_name: short(json.lab_name), taken_on: parseDate(short(json.taken_on)), message: rows.length ? D.READ.CHECK : D.READ.NO_ROWS };
  } catch {
    return manual();
  }
}
export async function readReport(data: Uint8Array, mime: string): Promise<Reading> {
  if (mime !== "application/pdf") return readImages([[data, mime]]);
  let text: string;
  try {
    text = await pdfText(data);
  } catch (e) {
    console.warn(`pdf could not be opened: ${(e as Error).name}`);
    return manual();
  }
  const found = parseReport(text);
  if (found.rows.length) return { reader: "pdf_text", ...found, message: D.READ.CHECK };
  const images = scans(data);
  if (images.length) return readImages(images.map((d) => [d, "image/jpeg"]));
  return text.trim().length > 40 ? { reader: "pdf_text", ...found, message: D.READ.NO_ROWS } : manual();
}

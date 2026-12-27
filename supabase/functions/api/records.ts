// People, lab reports, readings, medicines, reminders, Ask, sharing, export and delete.
import { ask, askActions } from "./ask.ts";
import { demoAllowed, demoToken } from "./auth.ts";
import { D, MARKERS } from "./data.ts";
import { audit, insert, insertAll, sql, type Sql, update } from "./db.ts";
import { EXTENSIONS, readReport, sniff } from "./extract.ts";
import { alertsFor, byClientId, byMarker, eventJson, medicineJson, ownedRow, Person, profileJson, reminderJson, reportJson, vitalJson, vitalOut } from "./health.ts";
import { bool, clientId, day, int, many, moment, need, number, object, one, opt, or, text } from "./input.ts";
import { DEFAULT_TZ, daysBetween, HttpError, iso, localDate, nowIso, round, type Row, shortDate, validTz } from "./py.ts";
import { anomaly, fmt, idrs, normalise, standardise, trend, VITAL_FIELDS } from "./results.ts";
import { scores } from "./scores.ts";
import { created, type Ctx, DAY, EVERYONE, isDuplicate, limit, on } from "./router.ts";
import { deleteProfiles, purgeOldDemos, seedDemo } from "./seed.ts";
import * as storage from "./storage.ts";
import { buildSummary, byArea, renderPdf } from "./summary.ts";

const file = (data: BodyInit | Uint8Array, type: string, disposition: string) => new Response(data as BodyInit, { headers: { "Content-Type": type, "Content-Disposition": disposition } });
const strip = (v: string) => v.trim();
const sha256Hex = async (data: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource))].map((b) => b.toString(16).padStart(2, "0")).join("");

// Demo sign-in -------------------------------------------------------------------------------------------------
on("POST", "/auth/demo", async () => {
  demoAllowed();
  await limit(EVERYONE, "demo");
  const user = crypto.randomUUID();
  await seedDemo(user);
  const tidy = purgeOldDemos().catch((e) => console.error("could not remove old demo profiles", (e as Error).name));
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime?.waitUntil(tidy); // after the reply, so nobody waits for it
  return { token: await demoToken(user), user_id: user };
}, "anyone");

// People -------------------------------------------------------------------------------------------------------
const SEX = opt(text(0, 20, /^(female|male|other)$/)), BORN = opt(int(1900, 2100));
function checkPerson(b: Row) {
  if (b.time_zone !== null && !validTz(b.time_zone)) throw new HttpError(422, "Choose a time zone from the list, such as Asia/Kolkata or Australia/Sydney.");
  if (b.birth_year && b.birth_year > new Date().getUTCFullYear()) throw new HttpError(422, "The birth year cannot be in the future. Check the year and try again.");
}
on("GET", "/profiles", async (c) => (await sql`select * from profiles where user_id = ${c.user} order by created_at`).map(profileJson));
on("POST", "/profiles", async (c) => {
  const b = await c.body({ name: need(text(1, 100)), relation: or(text(1, 40), "self"), sex: SEX, birth_year: BORN, consent: or(bool, false), time_zone: or(text(0, 60), DEFAULT_TZ) });
  if (!b.consent) throw new HttpError(422, "Tick the consent box to agree that MyCareOS may store this health information.");
  checkPerson(b);
  return created(profileJson(await insert("profiles", { user_id: c.user, name: strip(b.name), relation: strip(b.relation), sex: b.sex, birth_year: b.birth_year, consent_at: nowIso(), time_zone: b.time_zone })));
});
on("GET", "/profiles/{pid}", (c) => profileJson(c.who.p));
on("PATCH", "/profiles/{pid}", async (c) => {
  const b = await c.body({ name: opt(text(1, 100)), sex: SEX, birth_year: BORN, time_zone: opt(text(0, 60)), pregnant: opt(bool), heart_condition: opt(bool), recent_surgery: opt(bool) });
  checkPerson(b);
  const changes = Object.fromEntries(Object.entries(b).filter(([, v]) => v !== null).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
  return profileJson(await update("profiles", c.who.id, changes));
});
on("GET", "/profiles/{pid}/dashboard", async ({ who }) => {
  const [results, vital, reminders, alerts] = await Promise.all([who.results(), who.latestVital(), who.reminders(), alertsFor(who)]);
  const markers = Object.entries(byMarker(results)).map(([code, rows]) => {
    const m = MARKERS[code], l = rows.at(-1)!;
    return {
      code, name: m.name, area: m.area, about: m.about,
      latest: { value: l.value, unit: l.unit, status: l.status, rule: l.rule, ref_low: l.ref_low, ref_high: l.ref_high, taken_on: l.taken_on, report_id: l.report_id },
      history: rows.map((r) => ({ taken_on: r.taken_on, value: r.value, status: r.status, report_id: r.report_id })),
      trend: trend(rows.map((r) => ({ date: r.taken_on, value: r.value })), m.min_change),
    };
  }).sort(byArea);
  return {
    profile: profileJson(who.p), alerts, markers, areas: D.AREAS.filter((a: string) => markers.some((m) => m.area === a)),
    latest_vitals: vital ? vitalJson(vital) : null, reminders: reminders.filter((r) => r.done_at === null).map((r) => reminderJson(r, who.today)),
  };
});

// Lab reports --------------------------------------------------------------------------------------------------
const getReport = (c: Ctx, rid: string) => ownedRow("reports", rid, c.who, "We could not find that report. Go back to your reports and pick it again.");
const resultsOf = (rid: string) => sql`select * from results where report_id = ${rid} order by id`;
const MAX_MB = 8;
const tooBig = () => new HttpError(413, `This file is larger than ${MAX_MB} MB. Use a smaller photo or PDF.`);

on("GET", "/profiles/{pid}/reports", async ({ who }) => {
  const [reports, results] = await Promise.all([who.reports(), sql`select * from results where profile_id = ${who.id}`]);
  return reports.map((r) => reportJson(r, results.filter((x: Row) => x.report_id === r.id)));
});
on("POST", "/profiles/{pid}/reports", async (c) => {
  const max = MAX_MB * 1024 * 1024, { who } = c;
  if (Number(c.req.headers.get("content-length") ?? 0) > max + 64 * 1024) throw tooBig();
  const sent = await c.req.formData().then((f) => f.get("file")).catch(() => null);
  if (!(sent instanceof File)) throw new HttpError(422, "The file is missing. Fill it in and try again.");
  if (sent.size > max) throw tooBig();
  if (!sent.size) throw new HttpError(422, "The file is empty. Choose your report file again.");
  const data = new Uint8Array(await sent.arrayBuffer()), mime = sniff(data);
  if (!mime) throw new HttpError(415, "This file type is not supported. Upload a PDF, JPG, PNG or WebP file.");
  const sha256 = await sha256Hex(data);
  const twice = () => new HttpError(409, "You have already uploaded this file for this profile. Open it from your reports.");
  if ((await sql`select 1 from reports where profile_id = ${who.id} and sha256 = ${sha256}`).length) throw twice();
  await limit(c.user, "upload");

  const id = crypto.randomUUID(), key = `${who.id}/${id}.${EXTENSIONS[mime]}`;
  const [kept, found] = await Promise.allSettled([storage.put(key, data, mime), readReport(data, mime)]); // save it while it is being read
  try {
    if (kept.status === "rejected") throw kept.reason;
    if (found.status === "rejected") throw found.reason;
    const { lab_name, taken_on, reader, rows, message } = found.value;
    const report = await sql.begin(async (db: Sql) => {
      const r = await insert("reports", { id, profile_id: who.id, filename: (sent.name || `report.${EXTENSIONS[mime]}`).replaceAll("/", "_").slice(0, 200), mime, sha256, storage_path: key, lab_name, taken_on, status: "needs_review", reader, message, raw_json: { lab_name, taken_on, rows, reader } }, db);
      await insertAll("results", rows.map((row) => ({ profile_id: who.id, report_id: id, taken_on, confirmed: false, ...standardise(row, who.p.sex) })), db);
      await audit(c.user, who.id, "upload", `report ${id} read by ${reader}`, db);
      return r;
    });
    return created(reportJson(report, await resultsOf(id), true));
  } catch (e) {
    await storage.remove(key).catch(() => console.error("a file was left in storage")); // never leave a file that no report points to
    throw isDuplicate(e) ? twice() : e;
  }
});
on("GET", "/profiles/{pid}/reports/{rid}", async (c, rid) => {
  const report = await getReport(c, rid), [rows, all] = await Promise.all([resultsOf(report.id), c.who.results()]), out = reportJson(report, rows, true);
  if (report.status === "confirmed" && report.taken_on) {
    const before = new Map(all.filter((r) => r.taken_on < report.taken_on).map((r) => [r.marker_code, r]));
    for (const row of out.rows) {
      const code = row.marker_code, prev = before.get(code);
      row.previous = prev && Object.hasOwn(MARKERS, code)
        ? { value: prev.value, taken_on: prev.taken_on, report_id: prev.report_id, change: round(row.value - prev.value, 4), change_text: `${row.value >= prev.value ? "+" : ""}${fmt(code, row.value - prev.value)} ${row.unit} since ${shortDate(prev.taken_on)}` }
        : null;
    }
  }
  return out;
});
on("GET", "/profiles/{pid}/reports/{rid}/file", async (c, rid) => {
  const r = await getReport(c, rid), data = r.storage_path ? await storage.get(r.storage_path) : null;
  if (!data) throw new HttpError(404, "There is no file for this report. Sample reports have no file.");
  const plain = r.filename.replace(/[^\x20-\x7e]|["\\]/g, "_"); // a header may only hold plain characters
  return file(data, r.mime, `inline; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(r.filename).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`)}`);
});
const words = (max: number) => (v: unknown, f: string) => text(0, max)(typeof v === "number" || typeof v === "boolean" ? String(v) : v, f);
const rowKey = (r: Row) => JSON.stringify(["raw_name", "raw_value", "raw_unit", "raw_range"].map((k) => String(r[k] ?? "").trim().toLowerCase()));
on("POST", "/profiles/{pid}/reports/{rid}/confirm", async (c, rid) => {
  const report = await getReport(c, rid), { who } = c;
  // The status, value and unit a browser might send are never read: they are worked out again here.
  const b = await c.body({ taken_on: need(day), lab_name: opt(text(0, 200)), rows: need(many({ raw_name: or(words(200), ""), raw_value: or(words(200), ""), raw_unit: opt(words(60)), raw_range: opt(words(100)), marker_code: opt(text(0, 200)) }, 100)) });
  if (report.status === "confirmed") throw new HttpError(409, "This report is already confirmed. Delete it and upload again to change it.");
  if (b.taken_on > who.today) throw new HttpError(422, "The test date cannot be in the future. Check the date on your report.");
  if (!b.rows.length) throw new HttpError(422, "Add at least one result before confirming.");
  const std: Row[] = b.rows.map((r: Row) => standardise(r, who.p.sex));
  const issues = std.flatMap((s, i) => (s.issue ? [{ row: i + 1, raw_name: s.raw_name, issue: s.issue }] : []));
  if (issues.length) throw new HttpError(422, `Fix these rows before confirming: ${issues.map((p) => `row ${p.row} (${p.raw_name || "no name"}): ${p.issue}`).join("; ")}`, { issues });
  const original = new Set((report.raw_json?.rows ?? []).map(rowKey));
  const done = await sql.begin(async (db: Sql) => {
    const [r] = await db`update reports set taken_on = ${b.taken_on}, lab_name = ${b.lab_name || report.lab_name}, status = 'confirmed', confirmed_at = now(), message = null where id = ${report.id} and status <> 'confirmed' returning *`;
    if (!r) throw new HttpError(409, "This report is already confirmed. Delete it and upload again to change it.");
    await db`delete from results where report_id = ${report.id}`;
    await insertAll("results", std.map((s, i) => ({ profile_id: who.id, report_id: report.id, taken_on: b.taken_on, confirmed: true, edited: !original.has(rowKey(b.rows[i])) || Boolean(b.rows[i].marker_code), ...s })), db);
    await audit(c.user, who.id, "confirm", `report ${report.id}, ${std.length} results`, db);
    return r;
  });
  return reportJson(done, await resultsOf(report.id), true);
});
on("DELETE", "/profiles/{pid}/reports/{rid}", async (c, rid) => {
  const r = await getReport(c, rid);
  if (r.storage_path) await storage.remove(r.storage_path);
  await sql.begin(async (db: Sql) => {
    await db`delete from reports where id = ${r.id}`;
    await audit(c.user, c.who.id, "delete", `report ${r.id}`, db);
  });
});

// Home readings --------------------------------------------------------------------------------------------------
on("GET", "/profiles/{pid}/vitals", async (c) => {
  const q = c.query({ limit: or(int(1, 500), 60) });
  return (await sql`select * from vitals where profile_id = ${c.who.id} order by taken_at desc limit ${q.limit}`).map(vitalOut);
});
on("POST", "/profiles/{pid}/vitals", async (c) => {
  const { who } = c;
  const b = await c.body({
    client_id: clientId, taken_at: opt(moment), heart_rate: opt(number(20, 250)), systolic: opt(number(50, 260)), diastolic: opt(number(30, 160)), spo2: opt(number(50, 100)), weight_kg: opt(number(2, 400)),
    blood_sugar: opt(number(20, 600)), blood_sugar_timing: opt(one("fasting", "before_meal", "after_meal", "random")), bp_session: opt(one("morning", "evening")),
  });
  const existing = await byClientId("vitals", who, b.client_id);
  if (existing) return vitalOut(existing);
  const reading = Object.fromEntries(VITAL_FIELDS.map((f) => [f, b[f]])), any = VITAL_FIELDS.some((f) => b[f] !== null);
  if (!any && b.blood_sugar === null) throw new HttpError(422, "Enter at least one reading, such as heart rate or blood pressure.");
  if (b.bp_session && b.systolic === null) throw new HttpError(422, "A blood pressure week reading needs both blood pressure numbers.");
  if ((b.systolic === null) !== (b.diastolic === null)) throw new HttpError(422, "Enter both blood pressure numbers: the top (systolic) and bottom (diastolic).");
  if (b.systolic !== null && b.diastolic >= b.systolic) throw new HttpError(422, "The top blood pressure number must be higher than the bottom one. Check them.");
  const at = b.taken_at?.at ?? Date.now();
  if (at > Date.now() + 5 * 60000) throw new HttpError(422, "The reading time cannot be in the future. Check the date and time.");
  const taken_at = iso(at), date = localDate(taken_at, who.p);
  const [past, [week]] = await Promise.all([
    sql`select * from vitals where profile_id = ${who.id} and taken_at < ${taken_at} order by taken_at desc limit 60`,
    sql`select max(bp_week_start) as start from vitals where profile_id = ${who.id}`,
  ]);
  const res = anomaly([...past].reverse(), reading), gone = week.start ? daysBetween(week.start, date) : -1;
  try {
    return created(vitalOut(await insert("vitals", {
      profile_id: who.id, taken_at, assessment: any ? res.assessment : null, unusual: Object.keys(res.unusual).length ? res.unusual : null, blood_sugar: b.blood_sugar, blood_sugar_timing: b.blood_sugar ? b.blood_sugar_timing : null,
      bp_session: b.bp_session, bp_week_start: b.bp_session ? (gone >= 0 && gone < 7 ? week.start : date) : null, client_id: b.client_id, ...reading,
    })));
  } catch (e) {
    const other = isDuplicate(e) && await byClientId("vitals", who, b.client_id);
    if (other) return vitalOut(other);
    throw e;
  }
});

// Medicines, reminders, events and the timeline -------------------------------------------------------------------
on("GET", "/profiles/{pid}/medicines", async ({ who }) => {
  const [meds, doses] = await Promise.all([who.medicines(), who.doses()]);
  return meds.map((m) => medicineJson(m, doses, who.today));
});
on("POST", "/profiles/{pid}/medicines", async (c) => {
  const b = await c.body({ name: need(text(1, 100)), dose: opt(text(0, 100)), schedule: opt(text(0, 100)), started_on: opt(day), time_of_day: opt(one("morning", "afternoon", "evening", "night")) });
  return created(medicineJson(await insert("medicines", { ...b, profile_id: c.who.id, name: strip(b.name), started_on: b.started_on ?? c.who.today }), [], c.who.today));
});
on("POST", "/profiles/{pid}/medicines/{mid}/doses", async (c, mid) => {
  const { who } = c, b = await c.body({ taken_on: opt(day) }, { optional: true });
  const med = await ownedRow("medicines", mid, who, "We could not find that medicine. Refresh the page and try again."), on = b.taken_on ?? who.today;
  if (on > who.today) throw new HttpError(422, "You cannot mark a dose for a future day.");
  await sql`insert into dose_logs ${sql({ medicine_id: med.id, taken_on: on, taken_at: on === who.today ? nowIso() : null })} on conflict (medicine_id, taken_on) do nothing`;
  return created(medicineJson(med, await who.doses(), who.today));
});
on("GET", "/profiles/{pid}/reminders", async ({ who }) => (await who.reminders()).map((r) => reminderJson(r, who.today)));
on("POST", "/profiles/{pid}/reminders", async (c) => {
  const b = await c.body({ title: need(text(1, 200)), due_on: need(day), note: opt(text(0, 200)) });
  return created(reminderJson(await insert("reminders", { ...b, profile_id: c.who.id, title: strip(b.title) }), c.who.today));
});
on("PATCH", "/profiles/{pid}/reminders/{id}", async (c, id) => {
  const b = await c.body({ title: opt(text(1, 200)), due_on: opt(day), done: opt(bool) });
  const r = await ownedRow("reminders", id, c.who, "We could not find that reminder. Refresh the page and try again.");
  return reminderJson(await update("reminders", r.id, { title: b.title?.trim(), due_on: b.due_on ?? undefined, done_at: b.done === null ? undefined : b.done ? r.done_at ?? nowIso() : null }), c.who.today);
});
on("GET", "/profiles/{pid}/events", async ({ who }) => (await sql`select * from events where profile_id = ${who.id} order by happened_on desc`).map(eventJson));
on("POST", "/profiles/{pid}/events", async (c) => {
  const b = await c.body({ kind: need(text(0, 20, /^(visit|prescription|note)$/)), title: need(text(1, 200)), on: need(day), notes: opt(text(0, 2000)) });
  return created(eventJson(await insert("events", { profile_id: c.who.id, kind: b.kind, title: strip(b.title), happened_on: b.on, notes: b.notes })));
});
on("GET", "/profiles/{pid}/timeline", async (c) => {
  const { who } = c, { kind } = c.query({ kind: opt(text(0, 20, /^(report|visit|prescription|note|medicine)$/)) });
  const [reports, results, events, meds] = await Promise.all([who.reports(), who.results(), sql`select * from events where profile_id = ${who.id}`, who.medicines()]);
  const items: Row[] = reports.filter((r) => r.status === "confirmed").map((r) => {
    const mine = results.filter((x) => x.report_id === r.id), flagged = mine.filter((x) => x.status === "out_of_range").length;
    return { kind: "report", id: r.id, date: r.taken_on, title: r.lab_name || "Lab report", detail: `${mine.length} results${flagged ? `, ${flagged} out of range` : ""}`, report_id: r.id };
  });
  for (const e of events) items.push({ kind: e.kind, id: e.id, date: e.happened_on, title: e.title, detail: e.notes, report_id: null });
  for (const m of meds) items.push({ kind: "medicine", id: m.id, date: m.started_on, title: `Started ${m.name}`, detail: [m.dose, m.schedule].filter(Boolean).join(", ") || null, report_id: null });
  return items.filter((i) => !kind || i.kind === kind).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
});

// Alerts, Ask, risk score and the test helpers -----------------------------------------------------------------------
on("GET", "/profiles/{pid}/alerts", async ({ who }) => ({ alerts: await alertsFor(who) }));
on("POST", "/profiles/{pid}/ask", async (c) => {
  const { question } = await c.body({ question: need(text(1, 500)) }), q = question.trim();
  if (!q) throw new HttpError(422, "Type a question first.");
  await limit(c.user, "ask");
  const out = await ask(c.who, q);
  return { ...out, actions: await askActions(c.who, q, out.mode) };
});
on("GET", "/profiles/{pid}/risk/idrs", (c) => {
  const q = c.query({ waist_cm: need(number(40, 200)), activity: need(one("both", "either", "neither")), parents_with_diabetes: need(int(0, 2)) }), { age } = c.who;
  if (age === null) throw new HttpError(422, "Add a birth year to this profile to work out the risk score.");
  return { ...idrs(age, c.who.p.sex, q.waist_cm, q.activity, q.parents_with_diabetes), age };
});
on("GET", "/profiles/{pid}/risk/scores", async ({ who }) => {
  const S = D.SCORES, since = iso(Date.now() - S.PRESSURE_DAYS * DAY);
  const [results, bp] = await Promise.all([who.results(), sql`select systolic, diastolic from vitals where profile_id = ${who.id} and systolic is not null and diastolic is not null and taken_at >= ${since} order by taken_at desc limit 1`]);
  const values: Record<string, number> = {};
  for (const r of results) if (daysBetween(r.taken_on, who.today) <= S.RESULT_DAYS) values[r.marker_code] = r.value; // oldest first, so the latest stays
  return await scores(who.age, who.p.sex, Boolean(who.p.pregnant), values, bp[0] ? [bp[0].systolic, bp[0].diastolic] : null);
});
const plain = opt(number(-Infinity, Infinity)), READING = { heart_rate: plain, systolic: plain, diastolic: plain, spo2: plain, weight_kg: plain };
on("POST", "/normalise", async (c) => {
  const { name } = await c.body({ name: need(text(1, 200)) }), [marker_code, confidence] = normalise(name);
  return { name, marker_code, confidence };
});
on("POST", "/anomaly", async (c) => {
  const b = await c.body({ history: need(many(READING, 500)), reading: need(object(READING)) });
  return anomaly(b.history, b.reading);
});
on("POST", "/trend", async (c) => {
  const b = await c.body({ points: need(many({ date: need(day), value: need(number(-Infinity, Infinity)) }, 500)), min_change: need(number(0, Infinity, false, true)) });
  return trend(b.points, b.min_change);
});
on("GET", "/markers", () => Object.entries(MARKERS).map(([code, m]) => ({ code, name: m.name, unit: m.unit, area: m.area, loinc: m.loinc, units: Object.keys(m.conversions).sort() })));

// Sharing ------------------------------------------------------------------------------------------------------------
const hash = (token: string) => sha256Hex(new TextEncoder().encode(token));
const live = (s: Row) => s.revoked_at === null && Date.parse(s.expires_at) > Date.now();
const shareJson = (s: Row) => ({ id: s.id, created_at: s.consented_at, expires_at: s.expires_at, revoked_at: s.revoked_at, active: live(s) });
on("GET", "/profiles/{pid}/shares", async ({ who }) => (await sql`select * from shares where profile_id = ${who.id} order by consented_at desc`).map(shareJson));
on("POST", "/profiles/{pid}/shares", async (c) => {
  const b = await c.body({ days: need(int(1, 30)), consent: or(bool, false) });
  if (!b.consent) throw new HttpError(422, "Tick the consent box to agree to share this summary, then create the link.");
  const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""), t = Date.now();
  const s = await sql.begin(async (db: Sql) => {
    const row = await insert("shares", { profile_id: c.who.id, token_hash: await hash(token), consented_at: iso(t), expires_at: iso(t + b.days * DAY) }, db);
    await audit(c.user, c.who.id, "share", `share ${row.id} for ${b.days} days`, db);
    return row;
  });
  return created({ ...shareJson(s), token, path: `/shared#${token}` });
});
on("DELETE", "/profiles/{pid}/shares/{sid}", async (c, sid) => {
  const s = await ownedRow("shares", sid, c.who, "We could not find that link. Refresh the page and try again.");
  if (s.revoked_at !== null) return;
  await sql.begin(async (db: Sql) => {
    await db`update shares set revoked_at = now() where id = ${s.id}`;
    await audit(c.user, c.who.id, "revoke", `share ${s.id}`, db);
  });
});
async function shared(token: string): Promise<Row> {
  const s = token.length <= 200 ? (await sql`select * from shares where token_hash = ${await hash(token)}`)[0] : null;
  if (!s || !live(s)) throw new HttpError(404, "This link has expired or was revoked. Ask the person who shared it for a new link.");
  const [[p]] = await Promise.all([sql`select * from profiles where id = ${s.profile_id}`, audit(null, s.profile_id, "shared_view", `share ${s.id}`)]);
  return { ...await buildSummary(new Person(p)), expires_at: s.expires_at };
}
const pdf = async (summary: Row) => file(await renderPdf(summary), "application/pdf", 'inline; filename="mycareos-summary.pdf"');
on("GET", "/profiles/{pid}/summary.pdf", async ({ who }) => pdf(await buildSummary(who)));
on("GET", "/shared/{token}", (_, token) => shared(token), "anyone");
on("GET", "/shared/{token}/summary.pdf", async (_, token) => pdf(await shared(token)), "anyone");

// Everything about a person: download or delete ------------------------------------------------------------------------
on("GET", "/me/export", async (c) => {
  const people = await sql`select * from profiles where user_id = ${c.user} order by created_at`, ids = people.map((p: Row) => p.id), T: Record<string, Row[]> = {};
  const tables = { reports: "created_at", results: "id", vitals: "taken_at", medicines: "name", reminders: "due_on", events: "happened_on", shares: "consented_at", daily_logs: "log_date", workouts: "done_on", workout_sets: "set_no", recovery_plans: "created_at", recovery_steps: "position", pain_logs: "log_date", symptoms: "created_at", goals: "created_at", check_ups: "created_at", visits: "starts_at", visit_questions: "position", emergency_cards: "id" };
  await Promise.all([
    ...Object.entries(tables).map(async ([t, order]) => (T[t] = await sql`select * from ${sql(t)} where profile_id = any(${ids}::uuid[]) order by ${sql(order)}`)),
    (async () => (T.doses = await sql`select d.* from dose_logs d join medicines m on m.id = d.medicine_id where m.profile_id = any(${ids}::uuid[]) order by d.taken_on`))(),
  ]);
  const own = ({ profile_id: _, ...row }: Row) => row;
  const profiles = people.map((p: Row) => {
    const who = new Person(p), of = (t: string) => T[t].filter((r) => r.profile_id === p.id), under = (t: string, key: string, id: string) => T[t].filter((r) => r[key] === id).map(own);
    return {
      ...profileJson(p), consent_at: p.consent_at, reports: of("reports").map((r) => ({ ...reportJson(r, T.results.filter((x) => x.report_id === r.id), true), raw_json: r.raw_json })), vitals: of("vitals").map(vitalJson),
      medicines: of("medicines").map((m) => ({ ...medicineJson(m, T.doses, who.today), doses: T.doses.filter((d) => d.medicine_id === m.id).map((d) => d.taken_on) })),
      reminders: of("reminders").map((r) => reminderJson(r, who.today)), events: of("events").map(eventJson), shares: of("shares").map(shareJson), daily_logs: of("daily_logs").map(own),
      workouts: of("workouts").map((w) => ({ ...own(w), sets: under("workout_sets", "workout_id", w.id) })),
      recovery_plans: of("recovery_plans").map((r) => ({ ...own(r), steps: under("recovery_steps", "plan_id", r.id), pain_logs: under("pain_logs", "plan_id", r.id) })),
      symptoms: of("symptoms").map(own), goals: of("goals").map(own), check_ups: of("check_ups").map(own), visits: of("visits").map((v) => ({ ...own(v), questions: under("visit_questions", "visit_id", v.id) })), emergency_cards: of("emergency_cards").map(own),
    };
  });
  await audit(c.user, null, "export", `${profiles.length} profiles`);
  return file(JSON.stringify({ exported_at: nowIso(), profiles }, null, 2), "application/json", 'attachment; filename="mycareos-export.json"');
});
on("DELETE", "/me/data", async (c) => {
  const ids = (await sql`select id from profiles where user_id = ${c.user}`).map((p: Row) => p.id);
  await deleteProfiles(ids, (db) => audit(c.user, null, "delete", `all data: ${ids.length} profiles`, db));
});

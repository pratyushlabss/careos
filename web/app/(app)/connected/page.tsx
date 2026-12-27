"use client";

import { useRef, useState } from "react";
import { Notice, PageHeader, Section } from "@/components/ui";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/Field";
import { ForPerson, Panel } from "@/components/ui/Panels";
import { NoResults } from "@/components/ui/States";
import { errorText } from "@/lib/api";
import { care, type S } from "@/lib/care";
import { plural, todayIso } from "@/lib/format";
import { useProfile } from "@/lib/profile";

type Total = S["DailyTotal"];
const COLUMNS: Record<string, { type: Total["type"]; lo: number; hi: number }> = {
  steps: { type: "steps", lo: 0, hi: 100000 },
  sleep_hours: { type: "sleep", lo: 0, hi: 24 },
  resting_hr: { type: "heart_rate", lo: 20, hi: 250 },
  workout_minutes: { type: "workout", lo: 1, hi: 600 },
};
const SOURCES = [["phone_health", "My phone's health app"], ["watch", "My watch's app"], ["spreadsheet", "A spreadsheet"]];
const MAX = 1500;

/** Reads a CSV of daily totals here on the device; only the totals are sent. */
function read(text: string): { totals: Total[]; skipped: number } | string {
  const rows = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, "")));
  const head = (rows.shift() ?? []).map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const day = head.indexOf("date");
  const cols = head.flatMap((h, i) => (COLUMNS[h] ? [{ i, ...COLUMNS[h] }] : []));
  if (day < 0 || !cols.length) return "The first line needs a “date” column and at least one of: steps, sleep_hours, resting_hr, workout_minutes.";
  const byKey = new Map<string, Total>();
  let skipped = 0;
  for (const r of rows) {
    const date = r[day] ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || date > todayIso()) {
      skipped++;
      continue;
    }
    for (const c of cols) {
      const raw = r[c.i] ?? "";
      if (!raw) continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < c.lo || value > c.hi || byKey.has(`${date}:${c.type}`)) skipped++;
      else byKey.set(`${date}:${c.type}`, { date, type: c.type, value });
    }
  }
  const totals = [...byKey.values()];
  if (!totals.length) return "We could not find any days to add. Dates need to look like 2026-12-25.";
  if (totals.length > MAX) return `This file has ${totals.length} values. Split it into files of ${MAX} or fewer.`;
  return { totals, skipped };
}

/** Connected apps: a small import of daily totals. A direct link to phone health apps needs a phone app. */
export default function ConnectedPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const input = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState("phone_health");
  const [file, setFile] = useState<{ name: string; totals: Total[]; skipped: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const head = <PageHeader title="Connected apps" back="/more/" sub={pid ? <ForPerson /> : undefined} />;
  if (!pid) return <>{head}<NoResults noPerson /></>;

  async function pick(f: File) {
    setErr(null);
    setMsg(null);
    setFile(null);
    if (f.size > 2 * 1024 * 1024) return setErr("This file is over 2 MB. Export daily totals, not every reading.");
    const r = read(await f.text());
    if (typeof r === "string") setErr(r);
    else setFile({ name: f.name, ...r });
  }
  async function send() {
    if (!file || !pid) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await care.importTotals(pid, { source, totals: file.totals });
      setMsg(`Added ${plural(r.added, "value")} over ${plural(r.days, "day")}.${r.updated ? ` Updated ${r.updated}.` : ""}${r.kept_existing ? ` Kept ${r.kept_existing} you already had.` : ""}`);
      setFile(null);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-read flex-col gap-6">
      <div className="-mb-6">{head}</div>
      <Panel title="Bring in steps and sleep" sub="Export daily totals from your phone or watch as a CSV file, then choose it here. Values you typed in yourself are kept.">
        <SelectField label="Where is it from?" value={source} onChange={(e) => setSource(e.target.value)}>
          {SOURCES.map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </SelectField>
        <input ref={input} type="file" accept=".csv,text/csv,text/plain" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void pick(f); }} />
        <Button kind={file ? "secondary" : "primary"} icon="file" className="self-start" onClick={() => input.current?.click()}>{file ? "Choose another file" : "Choose a CSV file"}</Button>
        {file ? (
          <div className="flex flex-col gap-3 rounded-card bg-ground p-4">
            <p className="text-body font-semibold break-all">{file.name}</p>
            <p className="text-small">
              {plural(file.totals.length, "value")} from {plural(new Set(file.totals.map((t) => t.date)).size, "day")}.{file.skipped ? ` ${file.skipped} could not be used.` : ""}
            </p>
            <Button full busy={busy} onClick={send}>Add these for {profile!.name.split(" ")[0]}</Button>
          </div>
        ) : null}
      </Panel>
      {err ? <Notice>{err}</Notice> : null}
      {msg ? <Notice tone="good">{msg}</Notice> : null}
      <Section title="What the file looks like" id="format-h">
        <pre className="overflow-x-auto rounded-card bg-tint p-4 text-small">{"date,steps,sleep_hours,resting_hr,workout_minutes\n2026-12-24,6200,7.2,71,20\n2026-12-25,4100,6.5,74,"}</pre>
        <p className="pt-3 text-small text-muted">MyCareOS runs in the browser, so it cannot link to Apple Health or Health Connect directly.</p>
      </Section>
    </div>
  );
}

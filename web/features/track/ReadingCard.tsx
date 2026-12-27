"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { StatusLabel } from "@/components/health/StatusLabel";
import { Chips, Notice, Rows, Section } from "@/components/ui";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Checkbox, Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Callout, QueuedNote } from "@/components/ui/Panels";
import { ErrorState } from "@/components/ui/States";
import { errorText } from "@/lib/api";
import { care, type VitalV3 } from "@/lib/care";
import { fmtDayMonth, fmtTime, todayIso } from "@/lib/format";
import { useOutbox } from "@/lib/offline";
import type { Profile } from "@/lib/types";
import { KINDS, NEEDED, readingsOf, whoIs, type Point, type ReadingKind, type ReadingState } from "./readings";

const day = (iso: string) => (new Date(iso).toLocaleDateString("en-CA") === todayIso() ? "Today" : fmtDayMonth(iso));
const words = (state: ReadingState, them: string) => ({ usual: "Usual", unusual: `Unusual for ${them}`, learning: "Still learning", urgent: "Urgent" })[state];

/** Usual, unusual, still learning or urgent: always an icon and words. */
export function ReadingLabel({ state, them }: { state: ReadingState; them: string }) {
  if (state === "learning") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-label bg-tint px-2 py-1 text-small whitespace-nowrap text-primary">
        <Icon name="clock" size={16} />
        {words(state, them)}
      </span>
    );
  }
  return <StatusLabel status={{ usual: "in_range", unusual: "borderline", urgent: "out_of_range" }[state] as "in_range" | "borderline" | "out_of_range"} label={words(state, them)} />;
}

const SHOWN = 10;

/** Recent readings over the usual band. Usual ones are dots, unusual ones diamonds, so shape says it as well as colour. */
function ReadingLine({ points, band, label }: { points: Point[]; band: { low: number; high: number } | null; label: string }) {
  const values = points.map((p) => p.value).concat(band ? [band.low, band.high] : []);
  const lo = Math.min(...values) - 2;
  const hi = Math.max(...values) + 2;
  const x = (i: number) => (points.length === 1 ? 140 : 8 + (i * 264) / (points.length - 1));
  const y = (v: number) => 78 - ((v - lo) / (hi - lo)) * 66;
  return (
    <figure className="flex flex-col gap-1">
      <svg viewBox="0 0 280 90" className="h-auto w-full" role="img" aria-label={label}>
        {band ? <rect x="0" width="280" y={y(band.high) - 5} height={y(band.low) - y(band.high) + 10} rx="4" className="fill-tint" /> : null}
        <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} fill="none" strokeWidth="2.5" strokeLinejoin="round" className="stroke-lavender" />
        {points.map((p, i) =>
          p.state === "unusual" || p.state === "urgent" ? (
            <rect key={p.id} x={x(i) - 5} y={y(p.value) - 5} width="10" height="10" transform={`rotate(45 ${x(i)} ${y(p.value)})`} className={p.state === "urgent" ? "fill-bad" : "fill-warn"} />
          ) : (
            <circle key={p.id} cx={x(i)} cy={y(p.value)} r="4.5" className="fill-primary" />
          ),
        )}
      </svg>
      <figcaption className="flex justify-between text-small text-muted" aria-hidden>
        <span>{points.length > 1 ? day(points[0].at) : ""}</span>
        <span>{day(points[points.length - 1].at)}</span>
      </figcaption>
    </figure>
  );
}

/** "Log a reading" (v2): heart rate or oxygen, compared only with the person's own readings. */
export function ReadingCard({ profile, vitals, resting, onResting }: {
  profile: Profile;
  vitals: { data: VitalV3[] | null; error: string | null; reload: () => void };
  /** The last resting heart rate, in words. It is one number a day, kept apart from single readings. */
  resting: string;
  onResting: () => void;
}) {
  const [kind, setKind] = useState<"heart_rate" | "spo2">("heart_rate");
  const { them, their, feels } = whoIs(profile);
  const path = `/profiles/${encodeURIComponent(profile.id)}/vitals`;
  const waiting = useOutbox().filter((q) => q.path === path).length;
  const before = useRef(waiting);
  const { reload } = vitals;
  // Readings kept offline have just been sent: show them.
  useEffect(() => {
    if (waiting < before.current) reload();
    before.current = waiting;
  }, [waiting, reload]);

  // Links to /track/#readings arrive before the profile has loaded.
  useEffect(() => {
    if (window.location.hash === "#readings") document.getElementById("readings")?.scrollIntoView();
  }, []);

  const r = vitals.data ? readingsOf(vitals.data, kind) : null;
  const shown = r?.points.slice(-SHOWN) ?? [];
  const { name } = KINDS[kind];
  const lower = name.toLowerCase();
  return (
    <Section title="Log a reading" id="readings" className="min-w-0">
      <div className="flex flex-col gap-3 pt-2">
        <Chips look="segment" label="Reading" value={kind} onChange={setKind} options={[{ value: "heart_rate", label: "Heart rate" }, { value: "spo2", label: "Oxygen" }]} />
        {vitals.error && !vitals.data ? (
          <ErrorState message={vitals.error} onRetry={reload} />
        ) : !r || !r.latest ? (
          // As tall as the chart with its two lines, so nothing moves when readings arrive.
          <div className={`relative rounded-card bg-tint ${r ? "" : "animate-shimmer"}`} role={r ? undefined : "status"}>
            <div className="aspect-[280/90]" />
            <div className="h-29 wide:h-26" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-4 text-center">
              {r ? (
                <>
                  <p className="text-body font-semibold">No {lower} readings yet</p>
                  <p className="text-small text-muted">
                    After {NEEDED} readings, MyCareOS can say what is usual for {them}.
                  </p>
                </>
              ) : (
                <span className="sr-only">Loading</span>
              )}
            </div>
          </div>
        ) : (
          <>
            <ReadingLine points={shown} band={r.band} label={`${name}, ${shown.length === 1 ? "one reading" : `last ${shown.length} readings`}. Latest ${r.latest.text}${r.latest.state ? `, ${words(r.latest.state, them)}` : ""}. ${r.note}. The numbers are listed below.`} />
            <p className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 text-small">
              <b className="font-semibold tabular-nums">Latest {r.latest.text}</b>
              {r.latest.state ? <ReadingLabel state={r.latest.state} them={them} /> : null}
              <span className="text-muted tabular-nums max-wide:basis-full">{r.note}</span>
            </p>
            <details className="group">
              <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-card text-small font-semibold text-primary underline underline-offset-4 [&::-webkit-details-marker]:hidden">
                Show the numbers
                <Icon name="next" size={16} className="rotate-90 transition-transform group-open:-rotate-90" />
              </summary>
              <ul className="flex flex-col divide-y divide-line border-y border-line text-small tabular-nums">
                {[...shown].reverse().map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                    <span className="text-muted">
                      {day(p.at)}, {fmtTime(p.at)}
                    </span>
                    <span>
                      <b className="font-semibold">{p.text}</b>
                      {p.state ? `, ${words(p.state, them).toLowerCase().replace(them.toLowerCase(), them)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}
        <ReadingForm key={`${profile.id}-${kind}`} pid={profile.id} kind={kind} them={them} waiting={waiting > 0} resting={resting} onSaved={reload} onResting={onResting} />
        <p className="text-small text-muted">
          Compared only with {their} own readings. If {feels} very unwell, call 112 (India) or 000 (Australia).{" "}
          <Link href="/urgent/" className="text-primary underline underline-offset-4">
            Open urgent help
          </Link>
        </p>
      </div>
    </Section>
  );
}

function ReadingForm({ pid, kind, them, waiting, resting, onSaved, onResting }: { pid: string; kind: "heart_rate" | "spo2"; them: string; waiting: boolean; resting: string; onSaved: () => void; onResting: () => void }) {
  const { name, unit, min, max } = KINDS[kind];
  const [text, setText] = useState("");
  const [atRest, setAtRest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ field: boolean; text: string } | null>(null);
  const [done, setDone] = useState<{ queued: true } | { queued: false; v: VitalV3; text: string } | null>(null);

  async function save() {
    const n = Number(text);
    setDone(null);
    if (!text.trim() || !Number.isInteger(n) || n < min || n > max) return setErr({ field: true, text: `Enter a whole number from ${min} to ${max}.` });
    setBusy(true);
    setErr(null);
    try {
      const r = await care.addVital(pid, { [kind]: n }, name);
      setText("");
      if (atRest) {
        setAtRest(false);
        const day = await care.addLog(pid, { resting_hr: n }, "Resting heart rate").catch(() => null);
        if (!day) setErr({ field: false, text: "The reading is saved, but not as today\u2019s resting heart rate. Tick the box and save it again to try that part once more." });
        else if (!day.queued) onResting();
      }
      if (r.queued) return setDone({ queued: true });
      const said = { usual: `This is usual for ${them}.`, unusual: `This is unusual for ${them}. It does not create an alert.`, learning: "" }[r.data.assessment ?? ""] ?? "";
      setDone({ queued: false, v: r.data, text: `Saved ${n}${unit}. ${said}`.trim() });
      onSaved();
    } catch (e) {
      setErr({ field: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex items-end gap-3">
        <Field
          className="min-w-0 flex-1"
          label={`New ${name.toLowerCase()}, ${min} to ${max}${unit}`}
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setErr(null);
          }}
          error={err?.field}
          aria-describedby={err?.field ? "reading-error" : undefined}
        />
        <Button type="submit" kind="secondary" busy={busy} aria-label={`Save ${name.toLowerCase()}`}>
          Save
        </Button>
      </div>
      {err?.field ? (
        <p id="reading-error" role="alert" className="-mt-2 flex items-start gap-1 text-small text-bad">
          <Icon name="out-of-range" size={16} className="mt-0.5" />
          {err.text}
        </p>
      ) : null}
      {kind === "heart_rate" ? (
        <Checkbox checked={atRest} onChange={(e) => setAtRest(e.target.checked)} label="Measured after 5 minutes of sitting quietly" help={`Also saves it as today\u2019s resting heart rate, which guides workouts and patterns. Last: ${resting}.`} />
      ) : null}
      {err && !err.field ? <Notice>{err.text}</Notice> : null}
      {done?.queued && waiting ? <QueuedNote urgentHint /> : null}
      {done && !done.queued ? done.v.urgent ? <UrgentReading v={done.v} /> : <Notice tone="good">{done.text}</Notice> : null}
    </form>
  );
}

/** A saved reading outside the written safe limits, in the server's words. */
export function UrgentReading({ v }: { v: VitalV3 }) {
  if (!v.urgent) return null;
  return (
    <Callout tone="bad" role="alert" title={v.urgent.title} action={<ButtonLink kind="secondary" href="/urgent/" className="self-start">Urgent help</ButtonLink>}>
      {v.urgent.text}
    </Callout>
  );
}

/** The newest reading of each kind, for the Alerts page. */
export function VitalsList({ profile, vitals }: { profile: Profile; vitals: VitalV3[] }) {
  const { them, their } = whoIs(profile);
  const kinds: ReadingKind[] = ["bp", "heart_rate", "spo2", "weight_kg"];
  const rows = kinds.map((k) => ({ k, r: readingsOf(vitals, k) })).filter(({ k, r }) => k !== "weight_kg" || r.latest);
  if (rows.every(({ r }) => !r.latest)) {
    return <p className="py-3 text-body text-muted">No readings yet. After 7 readings of one kind, MyCareOS can say what is usual for {them}.</p>;
  }
  return (
    <>
      <Rows>
        {rows.map(({ k, r }) => (
          <li key={k} className="flex items-start justify-between gap-3 py-3">
            <div className="flex min-w-0 flex-col">
              <span className="text-body font-semibold">{KINDS[k].name}</span>
              <span className="text-small text-muted tabular-nums">{r.note}</span>
              {r.latest ? (
                <span className="text-small text-muted">
                  {day(r.latest.at)}, {fmtTime(r.latest.at)}
                </span>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className={r.latest ? "text-body font-semibold tabular-nums" : "text-small text-muted"}>{r.latest?.text ?? "No reading"}</span>
              {r.latest?.state ? <ReadingLabel state={r.latest.state} them={them} /> : null}
            </div>
          </li>
        ))}
      </Rows>
      <p className="pt-3 text-small text-muted">
        &ldquo;Unusual&rdquo; compares a reading with {their} own past readings. It never creates an alert.
      </p>
    </>
  );
}

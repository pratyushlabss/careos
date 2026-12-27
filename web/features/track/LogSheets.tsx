"use client";

import { useState, type ReactNode } from "react";
import { Notice, Sheet } from "@/components/ui";
import { Button } from "@/components/ui/Button";
import { Choice } from "@/components/ui/Choice";
import { Field } from "@/components/ui/Field";
import { ForPerson, QueuedNote } from "@/components/ui/Panels";
import { errorText } from "@/lib/api";
import { care, type Logged } from "@/lib/care";

export type LogKind = "weight" | "sugar" | "sleep" | "workout" | "mood";

const TITLES: Record<LogKind, string> = {
  weight: "Weight",
  sugar: "Blood sugar",
  sleep: "Sleep last night",
  workout: "Log a workout",
  mood: "How is your mood?",
};

/** One short form per tracker. Opens from the "+" on Track and saves without leaving the screen. */
export function LogSheet({ kind, pid, onClose, onSaved }: { kind: LogKind | null; pid: string; onClose: () => void; onSaved: () => void }) {
  return (
    <Sheet open={kind !== null} onClose={onClose} title={kind ? TITLES[kind] : "Log"}>
      {kind ? <LogForm key={kind} kind={kind} pid={pid} onClose={onClose} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

const num = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));

function LogForm({ kind, pid, onClose, onSaved }: { kind: LogKind; pid: string; onClose: () => void; onSaved: () => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [timing, setTiming] = useState<"fasting" | "before_meal" | "after_meal">("fasting");
  const [mood, setMood] = useState<"low" | "okay" | "good" | null>(null);
  const [sport, setSport] = useState<"walk" | "cardio" | "strength">("walk");
  const [effort, setEffort] = useState<"light" | "moderate" | "vigorous">("moderate");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [urgent, setUrgent] = useState<string | null>(null);
  const x = num(a);
  const y = num(b);

  const need = (lo: number, hi: number, what: string) => (x === null || x < lo || x > hi ? `Enter ${what} between ${lo} and ${hi}.` : null);
  const forms: Record<LogKind, { fields: ReactNode; check: () => string | null; save: () => Promise<Logged<unknown>> }> = {
    weight: {
      fields: <Field label="Weight in kg" inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} autoFocus />,
      check: () => need(2, 400, "a weight"),
      save: () => care.addVital(pid, { weight_kg: x }, "Weight"),
    },
    sugar: {
      fields: (
        <>
          <Field label="Blood sugar in mg/dL" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} autoFocus />
          <Choice label="When did you measure?" value={timing} onChange={setTiming} options={[{ value: "fasting", label: "Fasting" }, { value: "before_meal", label: "Before food" }, { value: "after_meal", label: "After food" }]} />
        </>
      ),
      check: () => need(20, 800, "a blood sugar value"),
      save: () => care.addVital(pid, { blood_sugar: x, blood_sugar_timing: timing }, "Blood sugar"),
    },
    sleep: {
      fields: (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Hours" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} autoFocus />
          <Field label="Minutes" inputMode="numeric" value={b} onChange={(e) => setB(e.target.value)} placeholder="0" />
        </div>
      ),
      check: () => (x === null || x < 0 || x + (y ?? 0) / 60 > 24 || (y ?? 0) < 0 || (y ?? 0) > 59 ? "Enter how long you slept, for example 6 hours 30 minutes." : null),
      save: () => care.addLog(pid, { sleep_hours: Math.round((x! + (y ?? 0) / 60) * 100) / 100 }, "Sleep"),
    },
    workout: {
      fields: (
        <>
          <Choice label="What did you do?" value={sport} onChange={setSport} options={[{ value: "walk", label: "Walk" }, { value: "cardio", label: "Cardio" }, { value: "strength", label: "Strength" }]} />
          <Field label="Minutes" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} />
          <Choice label="How hard was it?" value={effort} onChange={setEffort} options={[{ value: "light", label: "Light" }, { value: "moderate", label: "Moderate" }, { value: "vigorous", label: "Hard" }]} />
          <p className="text-small text-muted">Moderate means you can talk but not sing. Light minutes are saved but do not count towards the weekly target.</p>
        </>
      ),
      check: () => need(1, 600, "minutes"),
      save: () => care.addWorkout(pid, { kind: sport, title: { walk: "Walk", cardio: "Cardio", strength: "Strength" }[sport], minutes: Math.round(x!), intensity: effort }),
    },
    mood: {
      fields: <Choice label="Right now" labelHidden value={mood} onChange={setMood} options={[{ value: "low", label: "Low" }, { value: "okay", label: "Okay" }, { value: "good", label: "Good" }]} />,
      check: () => (mood ? null : "Choose one to save it."),
      save: () => care.addLog(pid, { mood }, "Mood"),
    },
  };
  const f = forms[kind];

  async function save() {
    const problem = f.check();
    if (problem) return setErr(problem);
    setBusy(true);
    setErr(null);
    try {
      const r = await f.save();
      if (r.queued) return setQueued(true);
      onSaved();
      const alarm = (r.data as { urgent?: { title: string; text: string } | null }).urgent;
      if (alarm) setUrgent(`${alarm.title}. ${alarm.text}`);
      else onClose();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (queued || urgent) {
    return (
      <>
        {queued ? <QueuedNote urgentHint={kind === "sugar"} /> : <Notice>{urgent}</Notice>}
        <Button full onClick={onClose}>
          Close
        </Button>
      </>
    );
  }
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <ForPerson />
      {f.fields}
      {err ? <Notice>{err}</Notice> : null}
      <Button type="submit" full busy={busy}>
        Save
      </Button>
    </form>
  );
}

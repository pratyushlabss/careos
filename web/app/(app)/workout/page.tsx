"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LogSheet } from "@/features/track/LogSheets";
import { Dumbbell3D } from "@/components/three/Dumbbell3D";
import { Notice, PageHeader, Section, Sheet } from "@/components/ui";
import { Button } from "@/components/ui/Button";
import { Choice } from "@/components/ui/Choice";
import { Checkbox } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Callout, ForPerson, QueuedNote } from "@/components/ui/Panels";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { Stepper } from "@/components/ui/Stepper";
import { errorText, WORKOUT_KEY } from "@/lib/api";
import { care, type S } from "@/lib/care";
import { plural, todayIso } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

type Item = S["PlanItem"];
type Done = Record<string, { reps: number | null; seconds: number | null; weight_kg: number | null }[]>;
interface Settings {
  equipment: string[];
  minutes: "10" | "25" | "40";
  level: "beginner" | "intermediate";
}
const START: Settings = { equipment: ["chair", "wall", "dumbbells"], minutes: "25", level: "beginner" };
const EQUIPMENT = [["chair", "A chair"], ["wall", "A wall"], ["dumbbells", "Dumbbells"], ["band", "A band"]];
const RANK = { light: 0, moderate: 1, vigorous: 2 } as const;

const time = (s: number) => (s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s / 60} min`);
const amount = (i: Item) => `${plural(i.sets, "set")} of ${i.reps ?? time(i.seconds ?? 0)}`;

function readDone(pid: string): Done {
  try {
    const s = JSON.parse(localStorage.getItem(WORKOUT_KEY) ?? "null");
    return s?.pid === pid && s.date === todayIso() ? s.done : {};
  } catch {
    return {};
  }
}

/** Workout (Figma 15:394): today's plan, one set at a time, changed by how the body is today. */
export default function WorkoutPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  if (!pid) return <><PageHeader title="Workouts" /><NoResults noPerson /></>;
  return <Workout key={pid} pid={pid} />;
}

function Workout({ pid }: { pid: string }) {
  const [settings, setSettings] = useState(START);
  const query = { equipment: settings.equipment.join(","), minutes: Number(settings.minutes), level: settings.level };
  const plan = useLoad(`plan:${pid}:${JSON.stringify(query)}`, () => care.workoutPlan(pid, query));
  const ready = useLoad(`ready:${pid}`, () => care.readiness(pid));
  const week = useLoad(`week:${pid}`, () => care.activity(pid));
  const [done, setDone] = useState<Done>(() => readDone(pid));
  const [sheet, setSheet] = useState<null | "settings" | "finish" | "walk">(null);
  const [saved, setSaved] = useState<null | "sent" | "queued">(null);

  useEffect(() => {
    if (Object.keys(done).length) localStorage.setItem(WORKOUT_KEY, JSON.stringify({ pid, date: todayIso(), done }));
    else localStorage.removeItem(WORKOUT_KEY);
  }, [done, pid]);

  const head = (title: string) => <PageHeader title={title} back="/track/" sub={<ForPerson />} />;
  if (plan.error && !plan.data) return <>{head("Workouts")}<ErrorState message={plan.error} onRetry={plan.reload} /></>;
  if (!plan.data) return <>{head("Workouts")}<Loading rows={3} /></>;
  const p = plan.data;
  const stop = <p className="text-small text-bad">{p.stop_signs}</p>;
  const logOther = (
    <Button kind="secondary" full onClick={() => setSheet("walk")}>
      Log a walk or another workout
    </Button>
  );
  const walkSheet = <LogSheet kind={sheet === "walk" ? "workout" : null} pid={pid} onClose={() => setSheet(null)} onSaved={week.reload} />;

  if (!p.allowed) {
    return (
      <div className="flex max-w-read flex-col gap-6">
        <div className="-mb-6">{head("Workouts")}</div>
        <Callout tone="warn" title={p.limits.text ?? "Ask your clinician first."}>
          {p.limits.reasons.length ? `Because ${p.limits.reasons.join(" and ")}. ` : ""}MyCareOS does not suggest workouts here until a clinician agrees.
        </Callout>
        {stop}
        {logOther}
        {walkSheet}
      </div>
    );
  }

  const setsDone = (i: Item) => done[i.exercise.id]?.length ?? 0;
  const current = p.items.find((i) => setsDone(i) < i.sets);
  const any = p.items.some((i) => setsDone(i) > 0);
  const r = ready.data;

  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-6">{head(p.title)}</div>
      {saved ? <Notice tone="good">{saved === "sent" ? "Workout saved. Well done." : "Workout kept on this phone."}</Notice> : null}
      {saved === "queued" ? <QueuedNote /> : null}
      {r && r.headline !== "Go as planned" ? <Callout tone="warn" title={r.headline}>{r.text}</Callout> : null}

      <div className="grid gap-x-12 gap-y-8 wide:grid-cols-2">
        <div className="flex flex-col gap-6">
          {current ? <CurrentSet key={`${current.exercise.id}-${setsDone(current)}`} item={current} n={setsDone(current) + 1} onFinish={(s) => {
            const next = { ...done, [current.exercise.id]: [...(done[current.exercise.id] ?? []), s] };
            setSaved(null);
            setDone(next);
            if (p.items.every((i) => (next[i.exercise.id]?.length ?? 0) >= i.sets)) setSheet("finish");
          }} /> : p.items.length ? (
            <Callout tone="tint" icon="check" title="That was every set">Save it so it counts towards your week.</Callout>
          ) : (
            <Callout tone="tint" title="No exercises fit these choices" action={<Button kind="secondary" className="self-start" onClick={() => setSheet("settings")}>Change the plan</Button>} />
          )}
          {any ? <Button kind={current ? "secondary" : "primary"} full onClick={() => setSheet("finish")}>{current ? "Finish early and save" : "Save workout"}</Button> : null}
          {stop}
        </div>

        <div className="flex flex-col gap-8">
          <Section title="Today" id="list-h" action={<button type="button" onClick={() => setSheet("settings")} className="min-h-11 rounded-chip px-2 text-small text-primary hover:bg-tint">Change</button>}>
            <ul className="flex flex-col divide-y divide-line border-b border-line">
              {p.items.map((i) => {
                const all = setsDone(i) >= i.sets;
                return (
                  <li key={i.exercise.id} aria-current={i === current ? "step" : undefined} className="flex min-h-14 items-center gap-3 py-3">
                    <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-label border-[1.5px] ${all ? "border-primary bg-primary text-ground" : "border-muted"}`}>
                      {all ? <Icon name="check" size={20} /> : null}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={`text-body font-semibold ${all ? "text-muted" : ""}`}>
                        {i.exercise.name}
                        <span className="sr-only">{all ? ", done" : ""}</span>
                      </span>
                      <span className="text-small text-muted">{amount(i)}{setsDone(i) && !all ? `, ${setsDone(i)} done` : ""}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Section>
          {week.data ? (
            <Section title="This week" id="week-h">
              <p className="text-body">{week.data.text}. Strength on {week.data.strength_days} of {week.data.strength_target} days.</p>
              <p className="pt-1 text-small text-muted">{week.data.why}</p>
            </Section>
          ) : null}
          {logOther}
          {r ? <p className="text-small text-muted">{r.readiness.disclaimer}</p> : null}
        </div>
      </div>

      <Sheet open={sheet === "settings"} onClose={() => setSheet(null)} title="Change the plan">
        <Choice label="How long?" value={settings.minutes} onChange={(minutes) => setSettings((s) => ({ ...s, minutes }))} options={[{ value: "10", label: "10 min" }, { value: "25", label: "25 min" }, { value: "40", label: "40 min" }]} />
        <Choice label="How hard?" value={settings.level} onChange={(level) => setSettings((s) => ({ ...s, level }))} options={[{ value: "beginner", label: "Beginner" }, { value: "intermediate", label: "Experienced" }]} />
        <fieldset className="flex flex-col">
          <legend className="pb-1 text-body font-semibold">What do you have?</legend>
          {EQUIPMENT.map(([k, label]) => (
            <Checkbox key={k} label={label} className="min-h-12 items-center" checked={settings.equipment.includes(k)} onChange={(e) => setSettings((s) => ({ ...s, equipment: e.target.checked ? [...s.equipment, k] : s.equipment.filter((x) => x !== k) }))} />
          ))}
        </fieldset>
        <Button full onClick={() => setSheet(null)}>Show the plan</Button>
      </Sheet>
      <Sheet open={sheet === "finish"} onClose={() => setSheet(null)} title="How did it feel?">
        <Finish
          pid={pid}
          items={p.items}
          done={done}
          onSaved={(q) => {
            setDone({});
            setSheet(null);
            setSaved(q ? "queued" : "sent");
            week.reload();
          }}
        />
      </Sheet>
      {walkSheet}
    </div>
  );
}

function CurrentSet({ item, n, onFinish }: { item: Item; n: number; onFinish: (s: Done[string][number]) => void }) {
  const timed = item.reps === null;
  const goal = item.reps ?? item.seconds ?? 0;
  const [value, setValue] = useState(goal);
  const kg = item.weight_kg;
  return (
    <section aria-labelledby="now-h" className="flex flex-col gap-4">
      {kg ? <Dumbbell3D weightKg={kg} className="h-[200px] overflow-hidden rounded-panel bg-lavender" /> : null}
      <div className="flex flex-col">
        <h2 id="now-h" className="text-h2">
          {item.exercise.name}
          {kg ? `, ${kg} kg` : ""}
        </h2>
        <p className="text-body text-muted">
          Set {n} of {item.sets}. {item.note ?? item.exercise.how}
        </p>
      </div>
      <Stepper value={value} onChange={setValue} min={timed ? 10 : 1} max={timed ? 3600 : 100} step={timed ? (goal >= 300 ? 60 : 10) : 1} label={timed ? "time done" : "repeats done"} show={timed ? time : undefined} />
      <Button full onClick={() => onFinish({ reps: timed ? null : value, seconds: timed ? value : null, weight_kg: kg })}>
        Finish set
      </Button>
    </section>
  );
}

function Finish({ pid, items, done, onSaved }: { pid: string; items: Item[]; done: Done; onSaved: (queued: boolean) => void }) {
  const [effort, setEffort] = useState<"3" | "5" | "8" | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const used = items.filter((i) => done[i.exercise.id]?.length);
  // Each exercise's planned minutes, by the share of its sets that were done.
  const minutesOf = (i: Item) => (i.exercise.minutes * i.sets) / Math.max(1, i.exercise.sets) * (done[i.exercise.id].length / i.sets);
  const minutes = Math.max(1, Math.round(used.reduce((s, i) => s + minutesOf(i), 0)));

  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const most = [...used].sort((a, b) => minutesOf(b) - minutesOf(a))[0];
      const kind = used.some((i) => i.exercise.kind === "strength" && i.exercise.intensity !== "light") ? "strength" : (most?.exercise.kind ?? "other");
      const intensity = used.reduce<keyof typeof RANK>((m, i) => (RANK[i.exercise.intensity] > RANK[m] ? i.exercise.intensity : m), "light");
      const r = await care.addWorkout(pid, {
        kind,
        intensity,
        minutes,
        title: kind === "strength" ? "Strength" : "Light movement",
        effort: effort ? Number(effort) : null,
        sets: used.flatMap((i) => done[i.exercise.id].map((s, k) => ({ exercise_id: i.exercise.id, set_no: k + 1, completed: true, ...s }))),
      });
      onSaved(r.queued);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p className="text-body text-muted">{plural(used.reduce((s, i) => s + done[i.exercise.id].length, 0), "set")}, about {plural(minutes, "minute")}.</p>
      <Choice label="How hard was it?" labelHidden value={effort} onChange={setEffort} options={[{ value: "3", label: "Easy" }, { value: "5", label: "Okay" }, { value: "8", label: "Hard" }]} />
      <p className="text-small text-muted">
        Chest pain, faintness or trouble breathing?{" "}
        <Link href="/urgent/" className="text-primary underline underline-offset-4">
          Open urgent help
        </Link>
      </p>
      {err ? <Notice>{err}</Notice> : null}
      <Button full busy={busy} disabled={!used.length} onClick={save}>Save workout</Button>
    </>
  );
}

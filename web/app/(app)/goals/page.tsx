"use client";

import { useState } from "react";
import { DayTubeWeek } from "@/components/health/DayTube";
import { ListRow, Notice, PageHeader, Rows, Section, Sheet } from "@/components/ui";
import { Button } from "@/components/ui/Button";
import { Choice } from "@/components/ui/Choice";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { ForPerson, Panel, PlusButton } from "@/components/ui/Panels";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { errorText } from "@/lib/api";
import { care, type Goal } from "@/lib/care";
import { todayIso } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WHY = ["", "Why this one", "Why these two", "Why these three"];

/** Goals (Figma 15:552): up to three, each with its week in tubes. Nothing turns red for a missed day. */
export default function GoalsPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const goals = useLoad(pid && `goals:${pid}`, () => care.goals(pid!));
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [walk, setWalk] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const head = <PageHeader title="Goals" sub={pid ? <ForPerson /> : undefined} />;
  if (!pid) return <>{head}<NoResults noPerson /></>;
  if (goals.error && !goals.data) return <>{head}<ErrorState message={goals.error} onRetry={goals.reload} /></>;
  if (!goals.data) return <>{head}<Loading rows={2} /></>;
  const active = goals.data.goals.filter((g) => g.active);
  const full = active.length >= goals.data.max_active;
  const today = (new Date().getDay() + 6) % 7;

  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-6">{head}</div>
      {err ? <Notice>{err}</Notice> : null}
      {active.length ? (
        <div className="grid gap-4 min-[1160px]:grid-cols-2">
          {active.map((g) => (
            <Panel key={g.id} title={g.title} sub={[g.progress_text, g.reason].filter(Boolean).join(". ") || undefined}>
              {g.week ? (
                <DayTubeWeek
                  days={g.week.map((on, i) => ({ day: DAYS[i], filled: on ? 4 : 0, current: i === today, label: i > today ? `${LONG[i]}: still to come` : `${LONG[i]}: ${on ? "done" : "not logged"}` }))}
                />
              ) : null}
              <button type="button" onClick={() => setEditing(g)} className="min-h-11 self-start rounded-chip text-small font-semibold text-primary underline-offset-4 hover:underline">
                Change<span className="sr-only"> {g.title}</span>
              </button>
            </Panel>
          ))}
        </div>
      ) : (
        <Panel tone="tint" title="Start with one small goal" sub="You can set a smaller target. Some activity is better than none." />
      )}

      <div className="grid gap-x-12 gap-y-6 wide:grid-cols-2">
        <Section title={WHY[active.length] || "Why movement helps"} id="why-h">
          <p className="text-body">{goals.data.why}</p>
        </Section>
        <Section title="Make it easier" id="easier-h">
          <Rows>
            <li className="flex min-h-[76px] items-center gap-4 py-3">
              <Icon name="lightbulb" className="text-primary" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body font-semibold">Walk after lunch</span>
                <span className="text-small text-muted">{walk ? "Added to today's list" : "Adds a reminder for today"}</span>
              </span>
              <PlusButton
                label="Add a walk after lunch"
                done={walk}
                onClick={async () => {
                  setErr(null);
                  try {
                    await care.addReminder(pid, { title: "Walk after lunch", due_on: todayIso() });
                    setWalk(true);
                  } catch (e) {
                    setErr(errorText(e));
                  }
                }}
              />
            </li>
            <ListRow icon="watch" title="Fill this in from your phone" sub="Steps and sleep" href="/connected/" />
          </Rows>
        </Section>
      </div>
      <Button kind="secondary" full className="wide:w-auto wide:self-start" onClick={() => setAdding(true)} disabled={full} reason="Three goals is the most at once. Stop one to add another.">
        Add a goal
      </Button>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a goal">
        {adding ? <AddGoal pid={pid} onSaved={() => { setAdding(false); goals.reload(); }} /> : null}
      </Sheet>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Change this goal">
        {editing ? <EditGoal key={editing.id} pid={pid} goal={editing} onSaved={() => { setEditing(null); goals.reload(); }} /> : null}
      </Sheet>
    </div>
  );
}

type Kind = "activity_minutes" | "sleep_nights" | "custom";
const MOVE = { value: "150", lo: 10, hi: 600, label: "Minutes a week" };
const SLEEP = { value: "7", lo: 4, hi: 12, label: "Hours a night" };

function AddGoal({ pid, onSaved }: { pid: string; onSaved: () => void }) {
  const [kind, setKind] = useState<Kind>("activity_minutes");
  const [target, setTarget] = useState(MOVE.value);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const spec = kind === "sleep_nights" ? SLEEP : MOVE;
  const n = Number(target);
  const ok = kind === "custom" ? Boolean(title.trim()) : n >= spec.lo && n <= spec.hi;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          await care.addGoal(pid, kind === "custom" ? { kind, title: title.trim() } : { kind, target: n, title: kind === "activity_minutes" ? `Move ${n} minutes a week` : `Sleep ${n} hours or more` });
          onSaved();
        } catch (e2) {
          setErr(errorText(e2));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Choice label="What about?" value={kind} onChange={(k) => { setKind(k); setTarget(k === "sleep_nights" ? SLEEP.value : MOVE.value); }} options={[{ value: "activity_minutes", label: "Moving" }, { value: "sleep_nights", label: "Sleep" }, { value: "custom", label: "My own" }]} />
      {kind === "custom" ? (
        <Field label="Your goal" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example no sugar in tea" />
      ) : (
        <Field label={spec.label} type="number" inputMode="decimal" min={spec.lo} max={spec.hi} step={kind === "sleep_nights" ? 0.5 : 5} value={target} onChange={(e) => setTarget(e.target.value)} help={kind === "activity_minutes" ? "You can set a smaller target. Some activity is better than none." : undefined} />
      )}
      {err ? <Notice>{err}</Notice> : null}
      <Button type="submit" full busy={busy} disabled={!ok}>Save goal</Button>
    </form>
  );
}

function EditGoal({ pid, goal, onSaved }: { pid: string; goal: Goal; onSaved: () => void }) {
  const [title, setTitle] = useState(goal.title);
  const [target, setTarget] = useState(goal.target === null ? "" : String(goal.target));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const spec = goal.kind === "activity_minutes" ? MOVE : goal.kind === "sleep_nights" ? SLEEP : null;
  const n = Number(target);
  async function send(id: string, body: Parameters<typeof care.updateGoal>[2]) {
    setBusy(id);
    setErr(null);
    try {
      await care.updateGoal(pid, goal.id, body);
      onSaved();
    } catch (e) {
      setErr(errorText(e));
      setBusy(null);
    }
  }
  return (
    <div className="flex flex-col gap-4">
      {spec ? (
        <Field label={spec.label} type="number" inputMode="decimal" min={spec.lo} max={spec.hi} value={target} onChange={(e) => setTarget(e.target.value)} />
      ) : (
        <Field label="Your goal" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      )}
      {err ? <Notice>{err}</Notice> : null}
      <Button
        full
        busy={busy === "save"}
        disabled={spec ? !(n >= spec.lo && n <= spec.hi) : !title.trim()}
        onClick={() => send("save", spec ? { target: n, title: goal.kind === "activity_minutes" ? `Move ${n} minutes a week` : `Sleep ${n} hours or more` } : { title: title.trim() })}
      >
        Save changes
      </Button>
      <Button kind="secondary" full busy={busy === "stop"} onClick={() => send("stop", { active: false })}>Stop this goal</Button>
    </div>
  );
}

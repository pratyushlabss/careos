"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Notice, PageHeader, Section, Sheet } from "@/components/ui";
import { Button, buttonClass } from "@/components/ui/Button";
import { Checkbox, Field, TextArea } from "@/components/ui/Field";
import { Callout, ForPerson, Panel, QueuedNote } from "@/components/ui/Panels";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { Stepper } from "@/components/ui/Stepper";
import { TaskRow } from "@/components/ui/TaskRow";
import { errorText } from "@/lib/api";
import { care, type Recovery } from "@/lib/care";
import { fmtDayMonth, todayIso } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

const TREND: Record<string, string> = { easing: "Pain is easing", rising: "Pain is rising", steady: "Pain is steady" };
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

/** Recovery (Figma 15:445): the clinician's own steps, a pain score, and when to call the clinic. */
export default function RecoveryPage() {
  const { profile, profiles } = useProfile();
  const pid = profile?.id ?? null;
  const plans = useLoad(pid && `recovery:${pid}`, () => care.recovery(pid!));
  const [adding, setAdding] = useState(false);
  const head = (title: string) => <PageHeader title={title} back="/track/" sub={<ForPerson />} />;

  if (!pid) return <><PageHeader title="Recovery" /><NoResults noPerson /></>;
  if (plans.error && !plans.data) return <>{head("Recovery")}<ErrorState message={plans.error} onRetry={plans.reload} /></>;
  if (!plans.data) return <>{head("Recovery")}<Loading rows={3} /></>;
  const plan = plans.data.find((p) => p.status === "active") ?? plans.data[0];
  const add = (
    <AddPlan
      pid={pid}
      open={adding}
      onClose={() => setAdding(false)}
      onSaved={(p) => {
        setAdding(false);
        plans.setData((l) => [p, ...l]);
        plans.reload();
      }}
    />
  );
  if (!plan) {
    return (
      <div className="flex max-w-read flex-col gap-6">
        <div className="-mb-6">{head("Recovery")}</div>
        <Panel tone="tint" title="Follow the sheet your clinic gave you" sub="Type in the steps from your physiotherapist or surgeon. MyCareOS never adds or changes a step.">
          <Button onClick={() => setAdding(true)} className="self-start">Add a recovery plan</Button>
        </Panel>
        {profiles.length > 1 ? <p className="text-small text-muted">Looking for someone else&rsquo;s plan? Switch person at the top.</p> : null}
        {add}
      </div>
    );
  }
  return (
    <>
      {head(plan.title)}
      <Plan key={plan.id} pid={pid} plan={plan} onChange={(p) => plans.setData((l) => l.map((x) => (x.id === p.id ? p : x)))} />
      <Button kind="secondary" className="mt-8 self-start" onClick={() => setAdding(true)}>Add another plan</Button>
      {add}
    </>
  );
}

function Plan({ pid, plan, onChange }: { pid: string; plan: Recovery; onChange: (p: Recovery) => void }) {
  const router = useRouter();
  const [sheet, setSheet] = useState<null | "pain" | "original">(null);
  const [err, setErr] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const logs = [...plan.pain_logs].filter((l) => l.pain !== null).sort((a, b) => a.date.localeCompare(b.date)).slice(-7);
  const { check } = plan;
  const phone = check.clinic_phone ?? plan.clinic_phone;

  async function run(id: string, f: () => Promise<Recovery>) {
    setBusy(id);
    setErr(null);
    try {
      onChange(await f());
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  }
  const call = phone ? (
    <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className={buttonClass("primary", true)}>
      Call the clinic
    </a>
  ) : null;

  return (
    <div className="flex flex-col gap-6">
      <p className="text-body">
        Day {plan.day} of {plan.days}. {plan.source_note}
      </p>
      {err ? <Notice>{err}</Notice> : null}
      {queued ? <QueuedNote urgentHint /> : null}
      {check.call_clinic ? <Callout tone="bad" role="alert" title={check.title ?? "Call your clinic"}>{check.text}</Callout> : null}

      <div className="grid gap-x-12 gap-y-8 wide:grid-cols-2">
        <div className="flex flex-col gap-6">
          <Panel tone="tint" title={(check.pain_trend && TREND[check.pain_trend]) ?? "Pain score"}>
            {logs.length ? (
              <ul role="list" className="flex items-end gap-1.5">
                {logs.map((l, i) => (
                  <li key={l.id} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-small tabular-nums">
                      <span className="sr-only">{fmtDayMonth(l.date)}: </span>
                      {l.pain}
                    </span>
                    <span aria-hidden className={`w-full rounded-label ${i === logs.length - 1 ? "bg-primary" : "bg-lavender"}`} style={{ height: Math.max(4, (l.pain ?? 0) * 12) }} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body">No scores yet.</p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-small">Pain score, 0 to 10</p>
              <Button kind="secondary" onClick={() => setSheet("pain")}>{logs.at(-1)?.date === todayIso() ? "Change today's score" : "Add today's score"}</Button>
            </div>
          </Panel>
          {plan.warning_signs.length ? (
            <Callout tone="bad" title="Call your clinic if">
              <ul role="list">
                {plan.warning_signs.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </Callout>
          ) : null}
          {call}
          {plan.original_text ? <Button kind="secondary" full onClick={() => setSheet("original")}>Open the original sheet</Button> : null}
        </div>

        <Section title="Today" id="steps-h">
          <ul role="list">
            {[...plan.steps].sort((a, b) => a.position - b.position).map((s) =>
              s.confirmed ? (
                <TaskRow key={s.id} title={s.title} sub={s.detail} checked={s.done_today} disabled={busy === s.id} onChange={(d) => void run(s.id, () => care.stepDone(pid, plan.id, s.id, d))} />
              ) : (
                <li key={s.id} className="flex flex-wrap items-center gap-3 border-b border-line py-3">
                  <span className="flex min-w-0 flex-1 basis-[200px] flex-col">
                    <span className="text-body font-semibold">{s.title}</span>
                    <span className="text-small text-muted">{s.detail ? `${s.detail}. ` : ""}Check this against the sheet.</span>
                  </span>
                  <Button kind="secondary" busy={busy === s.id} onClick={() => void run(s.id, () => care.confirmStep(pid, plan.id, s.id))}>
                    It matches<span className="sr-only">: {s.title}</span>
                  </Button>
                </li>
              ),
            )}
          </ul>
          <p className="pt-3 text-small text-muted">{check.never_change}</p>
        </Section>
      </div>

      <Sheet open={sheet === "pain"} onClose={() => setSheet(null)} title="How is the pain today?">
        <Pain
          pid={pid}
          plan={plan}
          last={logs.at(-1)?.pain ?? 3}
          onSaved={(p, urgent, q) => {
            setSheet(null);
            setQueued(q);
            if (p) onChange(p);
            if (urgent) router.push("/urgent/");
          }}
        />
      </Sheet>
      <Sheet open={sheet === "original"} onClose={() => setSheet(null)} title="The original sheet">
        <p className="text-body whitespace-pre-line">{plan.original_text}</p>
        {plan.clinic_name ? <p className="text-small text-muted">{plan.clinic_name}</p> : null}
      </Sheet>
    </div>
  );
}

function Pain({ pid, plan, last, onSaved }: { pid: string; plan: Recovery; last: number; onSaved: (p: Recovery | null, urgent: boolean, queued: boolean) => void }) {
  const [pain, setPain] = useState(last);
  const [signs, setSigns] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          const r = await care.addPain(pid, plan.id, { pain, warning_signs: signs });
          onSaved(r.data?.plan ?? null, Boolean(r.data?.urgent), r.queued);
        } catch (e2) {
          setErr(errorText(e2));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Stepper value={pain} onChange={setPain} min={0} max={10} label="0 is no pain, 10 is the worst" />
      {plan.warning_signs.length ? (
        <fieldset>
          <legend className="pb-1 text-body font-semibold">Any of these now?</legend>
          {plan.warning_signs.map((w) => (
            <Checkbox key={w} label={w} className="min-h-12 items-center" checked={signs.includes(w)} onChange={(e) => setSigns((s) => (e.target.checked ? [...s, w] : s.filter((x) => x !== w)))} />
          ))}
        </fieldset>
      ) : null}
      {err ? <Notice>{err}</Notice> : null}
      <Button type="submit" full busy={busy}>Save score</Button>
    </form>
  );
}

function AddPlan({ pid, open, onClose, onSaved }: { pid: string; open: boolean; onClose: () => void; onSaved: (p: Recovery) => void }) {
  const [f, setF] = useState({ title: "", from: "", clinic: "", phone: "", starts: todayIso(), days: "14", steps: "", signs: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const steps = lines(f.steps);
  const days = Number(f.days);
  return (
    <Sheet open={open} onClose={onClose} title="Add a recovery plan">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            const p = await care.addRecovery(pid, {
              title: f.title.trim(),
              days,
              starts_on: f.starts,
              clinic_name: f.clinic.trim() || null,
              clinic_phone: f.phone.trim() || null,
              clinician_name: f.from.trim() || null,
              source_note: f.from.trim() ? `These steps are from ${f.from.trim()}.` : "These steps are from the clinic's sheet.",
              original_text: [f.steps.trim(), f.signs.trim() && `Call the clinic if:\n${f.signs.trim()}`].filter(Boolean).join("\n\n"),
              warning_signs: lines(f.signs),
              // "Heel slides: 10 repeats, morning" becomes a title and a detail.
              steps: steps.map((s) => {
                const cut = s.search(/[:,]/);
                const detail = cut > 0 ? s.slice(cut + 1).trim() : "";
                const slot = /morning/i.test(s) && !/evening/i.test(s) ? "morning" : /evening|night/i.test(s) && !/morning/i.test(s) ? "evening" : "any";
                return { title: cut > 0 ? s.slice(0, cut).trim() : s, detail: detail || null, slot };
              }),
            });
            onSaved(p);
          } catch (e2) {
            setErr(errorText(e2));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="What is it for?" required maxLength={120} value={f.title} onChange={set("title")} placeholder="For example knee recovery" />
        <Field label="Who gave you the sheet?" maxLength={120} value={f.from} onChange={set("from")} placeholder="Name or role" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="First day" type="date" required value={f.starts} onChange={set("starts")} />
          <Field label="How many days" type="number" inputMode="numeric" required min={1} max={365} value={f.days} onChange={set("days")} />
        </div>
        <TextArea label="Steps, one on each line" required value={f.steps} onChange={set("steps")} placeholder={"Heel slides: 10 repeats, morning\nIce: 15 minutes"} help="Copy them exactly. You check each one after saving." />
        <TextArea label="When to call the clinic, one on each line" value={f.signs} onChange={set("signs")} placeholder="Swelling or redness grows" />
        <Field label="Clinic name (optional)" maxLength={120} value={f.clinic} onChange={set("clinic")} />
        <Field label="Clinic phone (optional)" type="tel" maxLength={40} value={f.phone} onChange={set("phone")} />
        {err ? <Notice>{err}</Notice> : null}
        <Button type="submit" full busy={busy} disabled={!f.title.trim() || !steps.length || !(days >= 1)}>Save the plan</Button>
      </form>
    </Sheet>
  );
}

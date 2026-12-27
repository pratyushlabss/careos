"use client";

import { useState } from "react";
import { ListRow, Notice, PageHeader, Rows, Section, Sheet } from "@/components/ui";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Checkbox, Field, TextArea } from "@/components/ui/Field";
import type { IconName } from "@/components/ui/Icon";
import { ForPerson, Panel, PlusButton } from "@/components/ui/Panels";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { TaskRow } from "@/components/ui/TaskRow";
import { errorText } from "@/lib/api";
import { care, type S, type Visit } from "@/lib/care";
import { plural, todayIso } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import { useLoad, useSearchParam } from "@/lib/useApi";

const PACKED: Record<S["PackedItem"]["key"], { icon: IconName; href: string }> = {
  what_changed: { icon: "results", href: "/results/" },
  bp_week: { icon: "heart", href: "/track/blood-pressure/" },
  symptoms: { icon: "note", href: "/track/symptoms/" },
  medicines: { icon: "pill", href: "/alerts/#medicines" },
};

/** Your doctor visit (Figma 16:623): questions first, what is already packed, and notes afterwards. */
export default function VisitPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const wanted = useSearchParam("id");
  const visits = useLoad(pid && `visits:${pid}`, () => care.visits(pid!));
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const head = <PageHeader title="Your doctor visit" back="/more/" sub={pid ? <ForPerson /> : undefined} />;
  if (!pid) return <>{head}<NoResults noPerson /></>;
  if (visits.error && !visits.data) return <>{head}<ErrorState message={visits.error} onRetry={visits.reload} /></>;
  if (!visits.data) return <>{head}<Loading rows={3} /></>;
  const all = visits.data;
  const coming = all.filter((v) => v.upcoming).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = all.filter((v) => !v.upcoming).sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  const visit = all.find((v) => v.id === (picked ?? wanted)) ?? coming[0] ?? past[0];
  const others = [...coming, ...past].filter((v) => v !== visit);

  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-6">{head}</div>
      {visit ? (
        <Prep key={visit.id} pid={pid} visit={visit} />
      ) : (
        <Panel tone="tint" title="No visit planned" sub="Add one and MyCareOS gets your questions, readings and results ready for it.">
          <Button className="self-start" onClick={() => setAdding(true)}>Add a visit</Button>
        </Panel>
      )}
      {others.length ? (
        <Section title="Other visits" id="other-h">
          <Rows>
            {others.map((v) => (
              <ListRow key={v.id} icon="calendar" title={v.title} sub={v.local_text} onClick={() => { setPicked(v.id); window.scrollTo({ top: 0 }); }} />
            ))}
          </Rows>
        </Section>
      ) : null}
      {visit ? <Button kind="secondary" icon="plus" className="self-start" onClick={() => setAdding(true)}>Add a visit</Button> : null}
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a visit">
        {adding ? <AddVisit pid={pid} onSaved={(v) => { setAdding(false); setPicked(v.id); visits.setData((l) => [...l, v]); visits.reload(); }} /> : null}
      </Sheet>
    </div>
  );
}

function Prep({ pid, visit }: { pid: string; visit: Visit }) {
  const prep = useLoad(`prep:${pid}:${visit.id}`, () => care.visitPrep(pid, visit.id));
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [after, setAfter] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (prep.error && !prep.data) return <ErrorState message={prep.error} onRetry={prep.reload} />;
  if (!prep.data) return <Loading rows={3} />;
  const { visit: v, suggested_questions, packed, intro } = prep.data;

  const guard = async (f: () => Promise<unknown>) => {
    setErr(null);
    try {
      await f();
      prep.reload();
    } catch (e) {
      setErr(errorText(e));
    }
  };
  const choose = (id: string, chosen: boolean) => {
    // Tick at once; the reload puts it right if the save failed.
    prep.setData((d) => ({ ...d, visit: { ...d.visit, questions: d.visit.questions.map((q) => (q.id === id ? { ...q, chosen } : q)) } }));
    void guard(() => care.chooseQuestion(pid, v.id, id, chosen)).then(() => prep.reload());
  };

  return (
    <>
      <Panel title={v.local_text} sub={[v.clinician, v.place].filter(Boolean).join(", ")}>
        <p className="text-body">{intro}</p>
      </Panel>
      {msg ? <Notice tone="good">{msg}</Notice> : null}
      {err ? <Notice>{err}</Notice> : null}
      <div className="grid gap-x-12 gap-y-6 wide:grid-cols-2">
        <Section title="Ask these first" id="ask-h">
          <p className="pb-1 text-small text-muted">Ticked questions also show on the page you share with a doctor.</p>
          <ul role="list">
            {v.questions.map((q) => (
              <TaskRow key={q.id} title={q.text} sub={q.source_label} checked={q.chosen} onChange={(c) => choose(q.id, c)} />
            ))}
            {suggested_questions.map((q) => (
              <li key={q.id} className="flex min-h-14 items-center gap-3 border-b border-line py-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body font-semibold">{q.text}</span>
                  <span className="text-small text-muted">Suggested. {q.source_label}</span>
                </span>
                <PlusButton label={`Add: ${q.text}`} onClick={() => void guard(() => care.addQuestion(pid, v.id, { text: q.text, source: q.source, chosen: true }))} />
              </li>
            ))}
          </ul>
          <form
            className="mt-4 flex items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              await guard(async () => {
                await care.addQuestion(pid, v.id, { text: text.trim(), source: "user", chosen: true });
                setText("");
              });
              setBusy(false);
            }}
          >
            <Field label="Your own question" className="flex-1" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
            <Button type="submit" kind="secondary" busy={busy} disabled={!text.trim()}>Add</Button>
          </form>
        </Section>
        <div className="flex flex-col gap-6">
          <Section title="Already packed for you" id="packed-h">
            <Rows>
              {packed.map((p) => (
                <ListRow key={p.key} icon={PACKED[p.key].icon} title={p.title} sub={p.subtitle} href={PACKED[p.key].href} />
              ))}
            </Rows>
          </Section>
          {v.after_notes ? (
            <Section title="What the doctor said" id="after-h">
              <p className="text-body whitespace-pre-line">{v.after_notes}</p>
            </Section>
          ) : null}
          <div className="flex flex-col gap-3">
            <ButtonLink full href="/share/">Share one page</ButtonLink>
            <Button kind="secondary" full onClick={() => setAfter(true)}>{v.after_notes ? "Change what the doctor said" : "Record what the doctor says"}</Button>
          </div>
        </div>
      </div>
      <Sheet open={after} onClose={() => setAfter(false)} title="What did the doctor say?">
        {after ? <After pid={pid} visit={v} onSaved={() => prep.reload()} onDone={(n) => { setAfter(false); setMsg(n ? `Saved, with ${plural(n, "reminder")}.` : "Saved."); prep.reload(); }} /> : null}
      </Sheet>
    </>
  );
}

function After({ pid, visit, onSaved, onDone }: { pid: string; visit: Visit; onSaved: () => void; onDone: (reminders: number) => void }) {
  const [notes, setNotes] = useState(visit.after_notes ?? "");
  const [rows, setRows] = useState<{ title: string; due_on: string; on: boolean }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ticked = (rows ?? []).filter((r) => r.on && r.title.trim() && r.due_on);
  const edit = (i: number, p: Partial<{ title: string; due_on: string; on: boolean }>) => setRows((l) => l!.map((r, k) => (k === i ? { ...r, ...p } : r)));

  async function run(f: () => Promise<void>) {
    setBusy(true);
    setErr(null);
    try {
      await f();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (rows) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-body">Your notes are saved. Shall we remind you about these? Change or untick anything that is not right.</p>
        {rows.map((r, i) => (
          <fieldset key={i} className="flex flex-col gap-3 rounded-card bg-tint p-4">
            <legend className="sr-only">Reminder {i + 1}</legend>
            <Checkbox label="Remind me" checked={r.on} onChange={(e) => edit(i, { on: e.target.checked })} />
            <Field label="What" maxLength={200} value={r.title} disabled={!r.on} onChange={(e) => edit(i, { title: e.target.value })} />
            <Field label="When" type="date" min={todayIso()} value={r.due_on} disabled={!r.on} onChange={(e) => edit(i, { due_on: e.target.value })} />
          </fieldset>
        ))}
        {err ? <Notice>{err}</Notice> : null}
        <Button
          full
          busy={busy}
          onClick={() =>
            run(async () => {
              if (ticked.length) await care.visitReminders(pid, visit.id, ticked.map(({ title, due_on }) => ({ title: title.trim(), due_on })));
              onDone(ticked.length);
            })
          }
        >
          {ticked.length ? `Add ${plural(ticked.length, "reminder")}` : "Finish without reminders"}
        </Button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          const v = await care.afterVisit(pid, visit.id, notes.trim());
          if (v.proposed_reminders.length) {
            onSaved();
            setRows(v.proposed_reminders.map((r) => ({ title: r.title, due_on: r.due_on, on: true })));
          } else onDone(0);
        });
      }}
    >
      <TextArea label="In your own words" required maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="For example repeat HbA1c in 3 months" help="Dates like “in 3 months” become reminders you can check." />
      {err ? <Notice>{err}</Notice> : null}
      <Button type="submit" full busy={busy} disabled={!notes.trim()}>Save notes</Button>
    </form>
  );
}

function AddVisit({ pid, onSaved }: { pid: string; onSaved: (v: Visit) => void }) {
  const [f, setF] = useState({ title: "", clinician: "", place: "", day: "", time: "10:00" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          // No time zone: the server reads it in this person's own zone.
          onSaved(await care.addVisit(pid, { title: f.title.trim(), clinician: f.clinician.trim() || null, place: f.place.trim() || null, starts_at: `${f.day}T${f.time}:00` }));
        } catch (e2) {
          setErr(errorText(e2));
          setBusy(false);
        }
      }}
    >
      <Field label="What kind of visit?" required maxLength={120} value={f.title} onChange={set("title")} placeholder="For example family doctor" />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" type="date" required value={f.day} onChange={set("day")} />
        <Field label="Time" type="time" required value={f.time} onChange={set("time")} />
      </div>
      <Field label="Doctor (optional)" maxLength={120} value={f.clinician} onChange={set("clinician")} />
      <Field label="Place (optional)" maxLength={200} value={f.place} onChange={set("place")} />
      {err ? <Notice>{err}</Notice> : null}
      <Button type="submit" full busy={busy} disabled={!f.title.trim() || !f.day || !f.time}>Add visit</Button>
    </form>
  );
}

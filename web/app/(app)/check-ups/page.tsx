"use client";

import { useState } from "react";
import { ListRow, Notice, PageHeader, Rows, Section, Sheet } from "@/components/ui";
import { Button } from "@/components/ui/Button";
import { Field, SelectField } from "@/components/ui/Field";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ForPerson } from "@/components/ui/Panels";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { errorText } from "@/lib/api";
import { care, type CheckUp } from "@/lib/care";
import { todayIso } from "@/lib/format";
import { inText } from "@/lib/insight";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

function iconFor(c: CheckUp): IconName {
  if (/vaccin/i.test(c.title)) return "drop";
  if (/mouth/i.test(c.title)) return "mood";
  if (/pressure|breast|heart/i.test(c.title)) return "heart";
  if (c.kind === "test" || /test|sugar|cholesterol/i.test(c.title)) return "results";
  return "calendar";
}

/** Check-ups (Figma 16:691): what is due, what to ask about, and what is done. */
export default function CheckUpsPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const list = useLoad(pid && `checkups:${pid}`, () => care.checkUps(pid!));
  const [open, setOpen] = useState<{ item: CheckUp; ask: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const head = <PageHeader title="Check-ups" sub={pid ? <ForPerson /> : undefined} />;
  if (!pid) return <>{head}<NoResults noPerson /></>;
  if (list.error && !list.data) return <>{head}<ErrorState message={list.error} onRetry={list.reload} /></>;
  if (!list.data) return <>{head}<Loading rows={3} /></>;
  const d = list.data;
  const group = (title: string, id: string, items: CheckUp[], ask = false) =>
    items.length ? (
      <Section title={title} id={id}>
        <Rows>
          {items.map((c) => (
            <ListRow key={c.id ?? c.title} icon={iconFor(c)} title={c.title} sub={c.subtitle} onClick={() => setOpen({ item: c, ask })} />
          ))}
        </Rows>
      </Section>
    ) : null;
  const saved = (m: string) => {
    setOpen(null);
    setAdding(false);
    setMsg(m);
    list.reload();
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-6">{head}</div>
      <p className="text-body">{d.intro}</p>
      {msg ? <Notice tone="good">{msg}</Notice> : null}
      <div className="grid gap-x-12 gap-y-6 wide:grid-cols-2">
        <div className="flex flex-col gap-6">
          {group("Due now", "due-h", d.due_now)}
          {group("Ask at your next visit", "ask-h", d.ask_next_visit, true)}
        </div>
        <div className="flex flex-col gap-6">
          {group("Coming up", "up-h", d.upcoming)}
          {d.done.length ? (
            <Section title="Done" id="done-h">
              <ul role="list" className="flex flex-col divide-y divide-line border-b border-line">
                {d.done.map((c) => (
                  <li key={c.id ?? c.title} className="flex min-h-14 items-center gap-3 py-3">
                    <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-label bg-primary text-ground">
                      <Icon name="check" size={20} />
                    </span>
                    <span className="flex flex-col">
                      <span className="text-body font-semibold text-muted">{c.title}</span>
                      <span className="text-small text-muted">{c.subtitle}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
      </div>
      <Button kind="secondary" full icon="plus" className="wide:w-auto wide:self-start" onClick={() => setAdding(true)}>Add a check-up</Button>

      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open?.item.title ?? "Check-up"}>
        {open ? <MarkDone key={open.item.id ?? open.item.title} pid={pid} item={open.item} ask={open.ask} onSaved={saved} /> : null}
      </Sheet>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a check-up">
        {adding ? <Add pid={pid} onSaved={saved} /> : null}
      </Sheet>
    </div>
  );
}

function MarkDone({ pid, item, ask, onSaved }: { pid: string; item: CheckUp; ask: boolean; onSaved: (m: string) => void }) {
  const [on, setOn] = useState(todayIso());
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run(id: string, f: () => Promise<string>) {
    setBusy(id);
    setErr(null);
    try {
      onSaved(await f());
    } catch (e) {
      setErr(errorText(e));
      setBusy(null);
    }
  }
  const done = async () => {
    if (item.source === "reminder" && item.id) await care.setReminder(pid, item.id, true);
    else if (item.id) await care.updateCheckUp(pid, item.id, { done_on: on });
    else await care.addCheckUp(pid, { title: item.title, kind: item.kind, done_on: on });
    return `${item.title} is marked as done.`;
  };
  const addToVisit = async () => {
    const visit = (await care.visits(pid)).find((v) => v.upcoming);
    if (!visit) throw new Error("There is no visit coming up. Add one in Visit prep first.");
    await care.addQuestion(pid, visit.id, { text: `Do I need this: ${inText(item.title)}?`, source: "user", chosen: true });
    return `Added to your questions for ${visit.title}.`;
  };
  return (
    <div className="flex flex-col gap-4">
      {item.subtitle ? <p className="text-body">{item.subtitle}</p> : null}
      {ask ? <Button full busy={busy === "ask"} onClick={() => run("ask", addToVisit)}>Add to my visit questions</Button> : null}
      {/* A reminder records only that it was done, so it has no date to choose. */}
      {item.source === "reminder" ? null : <Field label="When was it done?" type="date" max={todayIso()} value={on} onChange={(e) => setOn(e.target.value)} />}
      {err ? <Notice>{err}</Notice> : null}
      <Button kind={ask ? "secondary" : "primary"} full busy={busy === "done"} disabled={!on} onClick={() => run("done", done)}>Mark as done</Button>
    </div>
  );
}

function Add({ pid, onSaved }: { pid: string; onSaved: (m: string) => void }) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("test");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          await care.addCheckUp(pid, { title: title.trim(), kind, due_on: due || null });
          onSaved(`Added ${title.trim()}.`);
        } catch (e2) {
          setErr(errorText(e2));
          setBusy(false);
        }
      }}
    >
      <Field label="What" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example eye check" />
      <SelectField label="Type" value={kind} onChange={(e) => setKind(e.target.value)}>
        <option value="test">Test</option>
        <option value="visit">Visit</option>
        <option value="screening">Screening</option>
        <option value="vaccine">Vaccine</option>
        <option value="other">Something else</option>
      </SelectField>
      <Field label="Due (optional)" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      {err ? <Notice>{err}</Notice> : null}
      <Button type="submit" full busy={busy} disabled={!title.trim()}>Add check-up</Button>
    </form>
  );
}

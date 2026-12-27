"use client";

import { useState } from "react";
import { Notice, PageHeader, Section } from "@/components/ui";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Callout, ForPerson, Panel, QueuedNote } from "@/components/ui/Panels";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { errorText } from "@/lib/api";
import { care, type BpWeek } from "@/lib/care";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

/** One half-day: a tick once both readings are in, "1" after the first. */
function Cell({ day, part, count }: { day: number; part: string; count: number }) {
  const done = count >= 2;
  return (
    <span
      role="img"
      aria-label={`Day ${day}, ${part}: ${done ? "done" : `${count} of 2 readings`}`}
      className={`grid aspect-square w-full max-w-9 place-items-center rounded-label text-small ${done ? "bg-primary text-ground" : "bg-ground text-primary"}`}
    >
      {done ? <Icon name="check" size={20} /> : count || null}
    </span>
  );
}

function WeekPanel({ w }: { w: BpWeek }) {
  return (
    <Panel title={w.average ? `Your average is ${w.average.systolic}/${w.average.diastolic}` : w.started ? `Day ${w.day} of 7` : "A 7-day blood pressure week"} sub={w.average ? `From ${w.average.readings} readings, leaving out day 1. Show it to your doctor.` : w.intro}>
      <ol className="grid grid-cols-7 gap-1.5 wide:max-w-[340px]">
        {w.days.map((d) => (
          <li key={d.day} className="flex flex-col items-center gap-1">
            <Cell day={d.day} part="morning" count={d.morning} />
            <Cell day={d.day} part="evening" count={d.evening} />
            <span className="text-nav" aria-hidden>
              {d.day}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-1 text-small">
        <p>{w.grid}</p>
        {w.started && !w.average ? <p>{w.text}</p> : null}
      </div>
    </Panel>
  );
}

/** Blood pressure week (Figma 16:473). */
export default function BloodPressurePage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const week = useLoad(pid && `bpweek:${pid}`, () => care.bpWeek(pid!));
  const [top, setTop] = useState("");
  const [bottom, setBottom] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ text: string; urgent: boolean } | null>(null);
  const [queued, setQueued] = useState(false);
  const morning = new Date().getHours() < 14;
  const session = morning ? "morning" : "evening";

  if (!pid) return <><PageHeader title="Blood pressure" back="/track/" /><NoResults noPerson /></>;
  if (!week.data) return <><PageHeader title="Blood pressure" back="/track/" />{week.error ? <ErrorState message={week.error} onRetry={week.reload} /> : <Loading rows={3} />}</>;
  const w = week.data;
  const count = w.started ? (w.days[w.day - 1]?.[session] ?? 0) : 0;

  async function save() {
    const s = Number(top);
    const d = Number(bottom);
    if (!(s >= 50 && s <= 300) || !(d >= 20 && d <= 200) || s <= d) return setErr("Check both numbers. The top number is the larger one, for example 122 and 79.");
    setBusy(true);
    setErr(null);
    setSaved(null);
    try {
      const r = await care.addVital(pid!, { systolic: s, diastolic: d, bp_session: session }, "Blood pressure");
      setTop("");
      setBottom("");
      if (r.queued) return setQueued(true);
      const u = r.data.urgent;
      setSaved(u ? { text: `${u.title}. ${u.text}`, urgent: true } : { text: count === 0 ? "Saved. Wait one minute, then take the second reading." : "Saved. That is both readings for now.", urgent: false });
      week.reload();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col">
      <PageHeader title="Blood pressure" back="/track/" sub={<ForPerson />} />
      <div className="grid gap-x-12 gap-y-6 wide:grid-cols-2">
        <WeekPanel w={w} />
        <form
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Section title={morning ? "This morning" : "This evening"}>
            <p className="pb-3 text-small text-muted">{count >= 2 ? "Both readings are in. You can still add another." : `Reading ${count + 1} of 2`}</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Top number" help="Systolic" inputMode="numeric" autoComplete="off" value={top} onChange={(e) => setTop(e.target.value)} error={Boolean(err)} />
              <Field label="Bottom number" help="Diastolic" inputMode="numeric" autoComplete="off" value={bottom} onChange={(e) => setBottom(e.target.value)} error={Boolean(err)} />
            </div>
          </Section>
          <Section title="Before you measure">
            <p className="text-body">{w.how}</p>
          </Section>
          {err ? <Notice>{err}</Notice> : null}
          {queued ? <QueuedNote urgentHint /> : null}
          {saved?.urgent ? (
            <Callout tone="bad" role="alert" title="Get help if you feel unwell" action={<ButtonLink kind="secondary" href="/urgent/" className="self-start">Urgent help</ButtonLink>}>
              {saved.text}
            </Callout>
          ) : saved ? (
            <Notice tone="good">{saved.text}</Notice>
          ) : null}
          <Button type="submit" full busy={busy}>
            Save reading
          </Button>
        </form>
      </div>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ListRow, Notice, PageHeader, Rows, Section, Sheet } from "@/components/ui";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Choice } from "@/components/ui/Choice";
import { Field } from "@/components/ui/Field";
import { Callout, ForPerson, QueuedNote } from "@/components/ui/Panels";
import { NoResults } from "@/components/ui/States";
import { errorText } from "@/lib/api";
import { care, type Symptom } from "@/lib/care";
import { fmtDateLong, todayIso } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

type Severity = "mild" | "medium" | "severe";
type Started = "today" | "this_week" | "longer";

function past(s: Symptom): string {
  const ended = s.ended_on ? (s.ended_on === s.started_on ? ", gone the same day" : `, gone by ${fmtDateLong(s.ended_on)}`) : ", still there";
  return `${fmtDateLong(s.started_on)}, ${s.severity}${ended}`;
}

/** Symptoms (Figma 16:566). The server checks the words for emergencies before it saves anything. */
export default function SymptomsPage() {
  const { profile } = useProfile();
  const router = useRouter();
  const pid = profile?.id ?? null;
  const list = useLoad(pid && `symptoms:${pid}`, () => care.symptoms(pid!));
  const [text, setText] = useState("");
  const [severity, setSeverity] = useState<Severity | null>(null);
  const [started, setStarted] = useState<Started | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [state, setState] = useState<"saved" | "queued" | null>(null);
  const [open, setOpen] = useState<Symptom | null>(null);

  if (!pid) return <><PageHeader title="What are you feeling?" back="/track/" /><NoResults noPerson /></>;
  const notice = list.data?.find((s) => !s.ended_on && s.notice);

  async function save() {
    if (text.trim().length < 2) return setErr("Write what you feel in a few words, for example: tired climbing the stairs.");
    if (!severity || !started) return setErr("Choose how bad it is and when it started.");
    setBusy(true);
    setErr(null);
    setState(null);
    try {
      const r = await care.addSymptom(pid!, { description: text.trim(), severity, started, add_to_visit: true });
      if (!r.queued && r.data.urgent) return router.push("/urgent/");
      setState(r.queued ? "queued" : "saved");
      setText("");
      setSeverity(null);
      setStarted(null);
      if (!r.queued) list.reload();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function change(body: Parameters<typeof care.updateSymptom>[2]) {
    if (!open) return;
    setBusy(true);
    try {
      await care.updateSymptom(pid!, open.id, body);
      setOpen(null);
      list.reload();
    } catch (e) {
      setErr(errorText(e));
      setOpen(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-read flex-col">
      <PageHeader title="What are you feeling?" back="/track/" sub={<ForPerson />} />
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="In your own words" help="Saved in your diary. Not a diagnosis." value={text} maxLength={300} onChange={(e) => setText(e.target.value)} />
        <Choice label="How bad is it?" value={severity} onChange={setSeverity} options={[{ value: "mild", label: "Mild" }, { value: "medium", label: "Medium" }, { value: "severe", label: "Severe" }]} />
        <Choice label="When did it start?" value={started} onChange={setStarted} options={[{ value: "today", label: "Today" }, { value: "this_week", label: "This week" }, { value: "longer", label: "Longer" }]} />
        {notice?.notice ? <Callout tone="warn" title={notice.notice.title ?? "Tell your doctor about this"}>{notice.notice.text}</Callout> : null}
        {err ? <Notice>{err}</Notice> : null}
        {state === "saved" ? <Notice tone="good">Saved in your diary and added to your visit notes.</Notice> : null}
        {state === "queued" ? <QueuedNote urgentHint /> : null}
        <div className="flex flex-col gap-4">
          <Button type="submit" full busy={busy}>
            Save and add to visit notes
          </Button>
          <ButtonLink kind="secondary" full href="/urgent/">
            I need urgent help
          </ButtonLink>
        </div>
      </form>
      {list.error ? <Notice className="mt-6">{list.error}</Notice> : null}
      {list.data?.length ? (
        <Section title="Before this" className="mt-6">
          <Rows>
            {list.data.map((s) => (
              <ListRow key={s.id} icon="note" title={s.description} sub={past(s)} onClick={() => setOpen(s)} />
            ))}
          </Rows>
        </Section>
      ) : null}
      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title={open?.description ?? "Symptom"}>
        {open ? (
          <>
            <p className="text-body text-muted">{past(open)}</p>
            {!open.ended_on ? (
              <Button full busy={busy} onClick={() => change({ ended_on: todayIso() })}>
                It has gone
              </Button>
            ) : null}
            <Button kind="secondary" full busy={busy} onClick={() => change({ add_to_visit: !open.add_to_visit })}>
              {open.add_to_visit ? "Take out of my visit notes" : "Add to my visit notes"}
            </Button>
          </>
        ) : null}
      </Sheet>
    </div>
  );
}

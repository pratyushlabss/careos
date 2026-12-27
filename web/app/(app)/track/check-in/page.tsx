"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Notice, PageHeader } from "@/components/ui";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Choice } from "@/components/ui/Choice";
import { Checkbox } from "@/components/ui/Field";
import { ForPerson, QueuedNote } from "@/components/ui/Panels";
import { Loading, NoResults } from "@/components/ui/States";
import { errorText } from "@/lib/api";
import { care, type Log } from "@/lib/care";
import { todayIso } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

const SIGNS = ["Chest pain or tightness", "Fainting or severe dizziness", "Trouble breathing at rest"];

/** Daily check-in (Figma 15:347). */
export default function CheckInPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const logs = useLoad(pid && `logs:${pid}`, () => care.logs(pid!));
  const title = "How are you today?";
  if (!pid) return <><PageHeader title={title} back="/track/" /><NoResults noPerson /></>;
  return (
    <div className="flex max-w-read flex-col">
      <PageHeader title={title} back="/track/" sub={<ForPerson />} />
      {logs.data || logs.error ? <CheckIn key={pid} pid={pid} today={logs.data?.find((l) => l.date === todayIso()) ?? null} /> : <Loading rows={3} />}
    </div>
  );
}

function CheckIn({ pid, today }: { pid: string; today: Log | null }) {
  const router = useRouter();
  const [sleep, setSleep] = useState(today?.sleep_quality as "badly" | "okay" | "well" | null ?? null);
  const [energy, setEnergy] = useState(today?.energy as "low" | "okay" | "high" | null ?? null);
  const [sore, setSore] = useState(today?.soreness as "no" | "a_little" | "very" | null ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);

  async function save() {
    if (!sleep && !energy && !sore) return setErr("Answer at least one question to save your check-in.");
    setBusy(true);
    setErr(null);
    try {
      const r = await care.checkIn(pid, { sleep_quality: sleep, energy, soreness: sore, warning_signs: { chest_pain: false, fainting: false, breathing: false } });
      if (r.queued) return setQueued(true);
      router.push(r.data.urgent ? "/urgent/" : "/home/");
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (queued) {
    return (
      <div className="flex flex-col gap-4">
        <QueuedNote />
        <ButtonLink href="/home/">Back to Today</ButtonLink>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <Choice label="How did you sleep?" value={sleep} onChange={setSleep} options={[{ value: "badly", label: "Badly" }, { value: "okay", label: "Okay" }, { value: "well", label: "Well" }]} />
      <Choice label="How is your energy?" value={energy} onChange={setEnergy} options={[{ value: "low", label: "Low" }, { value: "okay", label: "Okay" }, { value: "high", label: "High" }]} />
      <Choice label="Are your muscles sore?" value={sore} onChange={setSore} options={[{ value: "no", label: "No" }, { value: "a_little", label: "A little" }, { value: "very", label: "Very" }]} />
      <fieldset className="flex flex-col gap-1">
        <legend className="pb-1 text-h2">Any of these now?</legend>
        {SIGNS.map((s) => (
          <Checkbox key={s} label={s} className="min-h-12 items-center" checked={false} onChange={() => router.push("/urgent/")} />
        ))}
        <p className="pt-1 text-small text-muted">Ticking any of these opens urgent help.</p>
      </fieldset>
      {err ? <Notice>{err}</Notice> : null}
      <Button full busy={busy} onClick={save}>
        Save check-in
      </Button>
    </div>
  );
}

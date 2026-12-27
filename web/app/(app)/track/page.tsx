"use client";

import { useState, type ReactNode } from "react";
import { PageHeader, Rows, Section } from "@/components/ui";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ForPerson, PlusButton, UrgentLink } from "@/components/ui/Panels";
import { NoResults } from "@/components/ui/States";
import { LogSheet, type LogKind } from "@/features/track/LogSheets";
import { ReadingCard } from "@/features/track/ReadingCard";
import { care, type Log, type VitalV3 } from "@/lib/care";
import { fmtDate, fmtDayMonth, todayIso } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

function when(iso: string): string {
  const day = iso.length > 10 ? new Date(iso).toLocaleDateString("en-CA") : iso;
  if (day === todayIso()) return "today";
  return day.slice(0, 4) === todayIso().slice(0, 4) ? fmtDayMonth(day) : fmtDate(day);
}
const hours = (h: number) => {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)} h ${m % 60} min`;
};
const TIMING: Record<string, string> = { fasting: "fasting", before_meal: "before food", after_meal: "after food" };

/** Figma Track row: icon, name, last value, and a 48 px "+" that logs a new one. */
function TrackRow({ icon, title, sub, children }: { icon: IconName; title: string; sub: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-h-[72px] items-center gap-4 py-3">
      <Icon name={icon} className="text-primary" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-semibold">{title}</span>
        <span className="text-small text-muted">{sub}</span>
      </span>
      {children}
    </li>
  );
}

/** Track (Figma 15:234). Every tracker is optional. */
export default function TrackPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const vitals = useLoad(pid && `v3vitals:${pid}`, () => care.vitals(pid!));
  const logs = useLoad(pid && `logs:${pid}`, () => care.logs(pid!));
  const activity = useLoad(pid && `activity:${pid}`, () => care.activity(pid!));
  const ready = useLoad(pid && `ready:${pid}`, () => care.readiness(pid!));
  const [open, setOpen] = useState<LogKind | null>(null);

  const header = <PageHeader title="Track" sub={<div className="flex flex-col gap-2"><ForPerson /><p>Log only what helps you. Each one takes a few seconds.</p></div>} actions={<UrgentLink />} />;
  if (!pid || !profile) return <><PageHeader title="Track" actions={<UrgentLink />} /><NoResults noPerson /></>;

  /** "Loading" only until the first answer; a failed load says so instead of looking empty. */
  const last = (load: { data: unknown; error: string | null }, text: string | null, none = "Not logged yet") => (load.data ? (text ?? none) : load.error ? "Could not load the last value" : "Loading");
  const lastVital = (has: (v: VitalV3) => boolean) => vitals.data?.find(has);
  const lastLog = (has: (l: Log) => boolean) => logs.data?.find(has);

  const bp = lastVital((v) => v.systolic !== null);
  const kg = lastVital((v) => v.weight_kg !== null);
  const sugar = lastVital((v) => v.blood_sugar !== null);
  const hr = lastLog((l) => l.resting_hr !== null);
  const sleep = lastLog((l) => l.sleep_hours !== null);
  const today = logs.data?.find((l) => l.date === todayIso());
  const usual = ready.data?.readiness.usual_resting_hr;
  const gap = hr?.resting_hr && usual ? Math.round(hr.resting_hr - usual) : null;
  const moodText = [today?.mood ? `${today.mood === "okay" ? "Okay" : today.mood === "low" ? "Low" : "Good"} mood` : null, today?.energy ? `${today.energy} energy` : null].filter(Boolean).join(", ");

  return (
    <div className="flex flex-col">
      {header}
      <div className="grid items-start gap-x-12 gap-y-8 wide:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-8">
          <Section title="Body">
            <Rows>
              <TrackRow icon="heart" title="Blood pressure" sub={last(vitals, bp ? `${bp.systolic}/${bp.diastolic}, ${when(bp.taken_at)}` : null)}>
                <PlusButton label="Log blood pressure" href="/track/blood-pressure/" />
              </TrackRow>
              <TrackRow icon="scale" title="Weight" sub={last(vitals, kg ? `${kg.weight_kg} kg, ${when(kg.taken_at)}` : null)}>
                <PlusButton label="Log weight" onClick={() => setOpen("weight")} />
              </TrackRow>
              <TrackRow icon="drop" title="Blood sugar" sub={last(vitals, sugar ? `${sugar.blood_sugar} mg/dL, ${TIMING[sugar.blood_sugar_timing ?? ""] ?? when(sugar.taken_at)}` : null)}>
                <PlusButton label="Log blood sugar" onClick={() => setOpen("sugar")} />
              </TrackRow>
            </Rows>
          </Section>
          <Section title="Habits">
            <Rows>
              <TrackRow icon="moon" title="Sleep" sub={last(logs, sleep ? `${hours(sleep.sleep_hours!)}${sleep.date === todayIso() ? " last night" : `, ${when(sleep.date)}`}` : null)}>
                <PlusButton label="Log sleep" onClick={() => setOpen("sleep")} />
              </TrackRow>
              <TrackRow icon="gym" title="Workouts" sub={last(activity, activity.data ? activity.data.text : null)}>
                <PlusButton label="Log a workout" onClick={() => setOpen("workout")} />
              </TrackRow>
              <TrackRow icon="mood" title="Mood and energy" sub={last(logs, moodText || null, "Not logged today")}>
                <PlusButton label="Log your mood" onClick={() => setOpen("mood")} />
              </TrackRow>
              <TrackRow icon="check" title="Daily check-in" sub={last(logs, today?.checked_in ? "Done today" : null, "Sleep, energy, soreness")}>
                <PlusButton label="Open the daily check-in" href="/track/check-in/" />
              </TrackRow>
            </Rows>
          </Section>
          <Section title="When something is wrong">
            <Rows>
              <TrackRow icon="note" title="Symptoms" sub="Write down what you feel">
                <PlusButton label="Log a symptom" href="/track/symptoms/" />
              </TrackRow>
            </Rows>
          </Section>
        </div>
        <ReadingCard
          profile={profile}
          vitals={vitals}
          resting={last(logs, hr ? `${Math.round(hr.resting_hr!)} bpm, ${gap === null ? when(hr.date) : gap === 0 ? "the usual" : `${Math.abs(gap)} ${gap > 0 ? "above" : "below"} the usual`}` : null, "none yet")}
          onResting={() => {
            logs.reload();
            ready.reload();
          }}
        />
      </div>
      <LogSheet
        kind={open}
        pid={pid}
        onClose={() => setOpen(null)}
        onSaved={() => {
          if (open === "weight" || open === "sugar") vitals.reload();
          else if (open === "workout") activity.reload();
          else logs.reload();
        }}
      />
    </div>
  );
}

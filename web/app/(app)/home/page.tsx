"use client";

import { useState } from "react";
import { DayTubeWeek } from "@/components/health/DayTube";
import { ListRow, Notice, PageHeader, Rows, Section } from "@/components/ui";
import { Button, ButtonLink } from "@/components/ui/Button";
import type { IconName } from "@/components/ui/Icon";
import { Callout, ForPerson, Panel, UrgentLink } from "@/components/ui/Panels";
import { alertVisit, dailyMedicine, nextStep } from "@/features/dashboard/data";
import { RiskRow } from "@/features/dashboard/RiskCard";
import { COLUMNS, LoadingTiles, MedicinePending, MedicineTile, MovementTile, NextStepTile, NoMedicineTile, RangeTile, SinceTile, Tiles } from "@/features/dashboard/Tiles";
import { ErrorState, NoResults, Skeleton } from "@/components/ui/States";
import { TaskLink, TaskRow } from "@/components/ui/TaskRow";
import { api, errorText } from "@/lib/api";
import { care, type Today } from "@/lib/care";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

type Task = Today["tasks"][number];
const TASK_HREF: Partial<Record<Task["kind"], string>> = {
  check_in: "/track/check-in/",
  workout: "/workout/",
  recovery: "/recovery/",
  bp_week: "/track/blood-pressure/",
};
const COMING: Record<Today["coming_up"][number]["kind"], { href: string; icon: IconName }> = {
  visit: { href: "/visit/", icon: "calendar" },
  reminder: { href: "/check-ups/", icon: "results" },
  check_up: { href: "/check-ups/", icon: "calendar" },
  emergency_card: { href: "/emergency-card/", icon: "lock" },
};

/** Today (Figma 15:100 phone, 16:1065 desktop) with the v2 dashboard tiles: what needs attention, then what to do today. */
export default function TodayPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const today = useLoad(pid && `today:${pid}`, () => care.today(pid!));
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const meds = useLoad(pid && `meds:${pid}`, () => api.listMedicines(pid!));
  const checks = useLoad(pid && `checkups:${pid}`, () => care.checkUps(pid!));
  const adult = profile?.age != null && profile.age >= 18;
  const med = meds.data ? dailyMedicine(meds.data) : null;
  const activity = useLoad(pid && adult && meds.data && !med ? `activity:${pid}` : null, () => care.activity(pid!));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!pid) {
    return (
      <>
        <PageHeader title="Today" actions={<UrgentLink />} />
        <NoResults noPerson />
      </>
    );
  }
  const t = today.data;
  const header = (
    <PageHeader
      title={t?.greeting ?? "Today"}
      sub={
        <ForPerson>
          <span className="wide:hidden">
            <UrgentLink className="min-h-11 px-3 py-2 text-small" />
          </span>
        </ForPerson>
      }
      actions={
        <>
          <span className="hidden wide:block">
            <UrgentLink />
          </span>
          <ButtonLink href="/upload/">
            <span>
              Add<span className="sr-only wide:not-sr-only"> a report</span>
            </span>
          </ButtonLink>
        </>
      }
    />
  );
  if (!t) return <>{header}{today.error ? <ErrorState message={today.error} onRetry={today.reload} /> : <TodayLoading />}</>;

  async function tick(task: Task, done: boolean) {
    if (!task.id || busy) return;
    setBusy(task.id);
    setErr(null);
    try {
      if (task.kind === "medicine") {
        await care.takeDose(pid!, task.id);
        meds.setData((list) => list.map((m) => (m.id === task.id && !m.taken_today ? { ...m, taken_today: true, adherence_7d: { ...m.adherence_7d, taken: Math.min(m.adherence_7d.taken + 1, m.adherence_7d.expected) } } : m)));
      } else await care.setReminder(pid!, task.id, done);
      today.setData((d) => ({ ...d, tasks: d.tasks.map((x) => (x.id === task.id ? { ...x, done } : x)) }));
      today.reload();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  const days = t.week.map((d) => ({ day: d.weekday, filled: d.done, steps: (d.total === 3 ? 3 : 4) as 3 | 4, current: d.is_today }));
  const urgent = t.top_alert?.level === "urgent";
  const visit = alertVisit(t);
  const step = checks.data ? nextStep(t, checks.data) : null;
  // Each thing is said once: the alert has its visit, the tile has the next step, and the rest is listed here.
  const coming = step || checks.error ? t.coming_up.filter((c) => c !== visit && !(step?.id && c.id === step.id)) : [];

  return (
    <div className="flex flex-col">
      {header}
      <div className="flex flex-col gap-6 wide:gap-8">
        {today.error ? (
          <Callout tone="warn" title="This may be out of date" role="status" action={<Button kind="secondary" onClick={today.reload} className="self-start wide:self-center">Try again</Button>}>
            {today.error}
          </Callout>
        ) : null}
        {t.top_alert ? (
          <Callout
            tone={t.top_alert.level === "watch" ? "warn" : "bad"}
            title={t.top_alert.title}
            action={
              visit ? (
                <ButtonLink kind="secondary" href="/visit/" className="self-start wide:self-center">
                  Open visit notes
                </ButtonLink>
              ) : urgent ? (
                <UrgentLink className="self-start wide:self-center" />
              ) : null
            }
          >
            {t.top_alert.text}
            {visit?.subtitle ? ` Your visit is ${visit.subtitle}.` : null}
          </Callout>
        ) : null}
        {err ? <Notice>{err}</Notice> : null}

        <Tiles>
          <RangeTile source={dash} />
          <SinceTile source={dash} />
          {!meds.data ? <MedicinePending source={meds} /> : med ? <MedicineTile medicine={med} /> : adult ? <MovementTile source={activity} /> : <NoMedicineTile />}
          <NextStepTile step={step} source={checks} />
        </Tiles>

        <div className={`grid items-start gap-y-6 wide:gap-y-8 ${COLUMNS}`}>
          <Section title="Today" id="today-h" className="min-w-0 min-[1280px]:col-span-2 min-[1280px]:pr-6">
            <ul className="flex flex-col">
              {t.tasks.map((k, i) => {
                const href = TASK_HREF[k.kind];
                return href ? (
                  <TaskLink key={`${k.kind}-${i}`} title={k.title} sub={k.subtitle} checked={k.done} href={href} />
                ) : (
                  <TaskRow
                    key={k.id ?? i}
                    title={k.title}
                    sub={k.subtitle}
                    checked={k.done}
                    disabled={busy === k.id || (k.kind === "medicine" && k.done)}
                    onChange={(on) => tick(k, on)}
                  />
                );
              })}
            </ul>
          </Section>
          <div className="flex min-w-0 flex-col gap-6 min-[1280px]:col-span-2 wide:gap-8">
            {/* The flat tubes, not the 3D ones: this is the first screen, and it must not wait for WebGL. */}
            <Panel title={t.week_text}>
              <DayTubeWeek days={days} className="mx-auto w-full max-w-[560px]" />
            </Panel>
            {coming.length ? (
              <Section title="Coming up" id="coming-h">
                <Rows>
                  {coming.map((c, i) => (
                    <ListRow key={c.id ?? i} icon={COMING[c.kind].icon} title={c.title} sub={c.subtitle} href={COMING[c.kind].href} />
                  ))}
                </Rows>
              </Section>
            ) : null}
          </div>
        </div>
        {adult ? <RiskRow /> : null}
      </div>
    </div>
  );
}

/** Today's shape before its data is here: room for an alert, the tiles and the task list. */
function TodayLoading() {
  return (
    <div className="flex flex-col gap-6 wide:gap-8">
      <div className="h-[204px] animate-shimmer rounded-card bg-tint wide:h-[84px]" aria-hidden />
      <LoadingTiles />
      <Skeleton rows={3} />
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { ResultAlert } from "@/components/health/AlertCard";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Callout, ForPerson, UrgentLink } from "@/components/ui/Panels";
import { Empty, ErrorState, Loading, NoResults } from "@/components/ui/States";
import { Chips, ListRow, Notice, PageHeader, Rows, Section, Sheet } from "@/components/ui";
import { MedicinesToday } from "@/features/medicines/MedicinesToday";
import { VitalsList } from "@/features/track/ReadingCard";
import { api, errorText } from "@/lib/api";
import { care, type S } from "@/lib/care";
import { plural } from "@/lib/format";
import { worstFirst } from "@/lib/insight";
import { useProfile } from "@/lib/profile";
import type { Alert } from "@/lib/types";
import { useHash, useLoad } from "@/lib/useApi";

type Show = "all" | "results" | "medicines" | "vitals";
const SHOW: { value: Show; label: string }[] = [
  { value: "all", label: "All" },
  { value: "results", label: "Results" },
  { value: "medicines", label: "Medicines" },
  { value: "vitals", label: "Vitals" },
];

/** "2 results crossed a written limit". A reading counts only when it is past a written urgent limit. */
function titleFor(results: number, readings: number, tested: boolean): string {
  const parts = [results ? plural(results, "result") : null, readings ? plural(readings, "reading") : null].filter(Boolean);
  if (parts.length) return `${parts.join(" and ")} crossed a written limit`;
  return tested ? "No results crossed a written limit" : "No results to check yet";
}

/**
 * Alerts (v2): results past a written limit, medicines and vitals. Check-ups and reminders live on /check-ups/,
 * doses are ticked on Today, and readings are logged on Track.
 */
export default function AlertsPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const reports = useLoad(pid && `reports:${pid}`, () => api.listReports(pid!));
  const meds = useLoad(pid && `meds:${pid}`, () => api.listMedicines(pid!));
  const checks = useLoad(pid && `checkups:${pid}`, () => care.checkUps(pid!));
  const vitals = useLoad(pid && `v3vitals:${pid}`, () => care.vitals(pid!));
  const [show, setShow] = useState<Show>("all");
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<{ pid: string; name: string } | null>(null);

  // Links such as /alerts/#medicines arrive before the rows above them have loaded.
  const hash = useHash();
  const settled = Boolean((dash.data || dash.error) && (meds.data || meds.error) && (checks.data || checks.error));
  useEffect(() => {
    if (settled && hash) document.getElementById(hash)?.scrollIntoView();
  }, [settled, hash]);

  if (!pid || !profile) return <><PageHeader title="Alerts" actions={<UrgentLink />} /><NoResults noPerson /></>;

  const alerts = (dash.data?.alerts ?? []) as (Alert & { guidance?: S["RuleRef"] })[];
  const byCode = new Map(alerts.filter((a) => a.marker_code).map((a) => [a.marker_code, a]));
  const rank = (code: string) => (byCode.get(code)?.level === "urgent" ? 0 : 1);
  const flagged = worstFirst(dash.data?.markers ?? []).filter((m) => m.latest.status !== "in_range" || byCode.has(m.code)).sort((a, b) => rank(a.code) - rank(b.code));
  const readings = alerts.filter((a) => a.level === "urgent" && !a.marker_code);
  const sources = [...new Map(alerts.flatMap((a) => (a.marker_code && a.guidance?.source_url.startsWith("http") ? [[a.guidance.source_url, a.guidance] as const] : []))).values()];
  const due = checks.data?.due_now.length ?? 0;
  const on = (s: Show) => show === "all" || show === s;

  return (
    <>
      <PageHeader
        // On phones the title always takes two lines, so the page does not move when the count arrives.
        title={<span className="block min-h-16 wide:min-h-0">{dash.data ? titleFor(flagged.length, readings.length, dash.data.markers.length > 0) : dash.error ? "Alerts" : "Checking the written limits"}</span>}
        sub={
          <div className="flex flex-col gap-2">
            <p>Alerts come only from written limits, never from an AI model.</p>
            <ForPerson />
          </div>
        }
      />
      {/* Urgent readings stay in view whichever filter is on. */}
      {readings.map((a) => (
        <div key={a.rule} className="pb-6">
          <Callout tone="bad" title={a.title} action={<ButtonLink kind="secondary" href="/urgent/" className="self-start">Urgent help</ButtonLink>}>
            {a.text}
          </Callout>
        </div>
      ))}

      <Chips look="segment" label="Show" value={show} onChange={setShow} options={SHOW} className="mb-7" />

      {on("results") ? (
        <section aria-labelledby="results" className="pb-10">
          <h2 id="results" className="sr-only">
            Results
          </h2>
          {!dash.data ? (
            dash.error ? (
              <ErrorState message={dash.error} onRetry={dash.reload} />
            ) : (
              <div className="min-h-120 border-t border-ink pt-5 lg:min-h-93">
                <Loading rows={4} />
              </div>
            )
          ) : flagged.length ? (
            <>
              <ul className="divide-y divide-line border-b border-t border-b-line border-t-ink">
                {flagged.map((m) => (
                  <ResultAlert key={m.code} marker={m} alert={byCode.get(m.code)} lab={reports.data?.find((r) => r.id === m.latest.report_id)?.lab_name} />
                ))}
              </ul>
              <p className="pt-4 text-small text-muted">
                Talk to your doctor about these.
                {sources.map((g) => (
                  <span key={g.source_url}>
                    {" "}About these limits:{" "}
                    <a href={g.source_url} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">
                      {g.source_name}
                    </a>
                    .
                  </span>
                ))}
              </p>
            </>
          ) : dash.data.markers.length ? (
            <Empty title="No results to show here">Each latest result is inside its written limits. This page cannot rule anything out, so ask your doctor if something worries you.</Empty>
          ) : (
            <Empty title="No results yet" action={<ButtonLink kind="secondary" href="/upload/">Add a report</ButtonLink>}>
              Once a report is added, any result past its limit shows here.
            </Empty>
          )}
        </section>
      ) : null}

      {show !== "results" ? (
        <div className={`grid items-start gap-x-12 gap-y-10 ${show === "all" ? "wide:grid-cols-2" : ""}`}>
          {on("medicines") ? (
            <Section title="Medicines" id="medicines" className="min-w-0">
              {added?.pid === pid ? <Notice tone="good" className="my-2">Added {added.name}.</Notice> : null}
              {!meds.data ? (
                meds.error ? (
                  <ErrorState message={meds.error} onRetry={meds.reload} />
                ) : (
                  <div className="min-h-80 pt-3">
                    <Loading rows={3} />
                  </div>
                )
              ) : (
                <MedicinesToday pid={pid} medicines={meds.data} onChange={(m) => meds.setData((l) => l.map((x) => (x.id === m.id ? m : x)))} />
              )}
              <Button kind="secondary" className="mt-5 self-start" onClick={() => setAdding(true)}>
                Add a medicine
              </Button>
            </Section>
          ) : null}

          {on("vitals") ? (
            <Section title="Vitals" id="vitals" className="min-w-0">
              {!vitals.data ? (
                vitals.error ? (
                  <ErrorState message={vitals.error} onRetry={vitals.reload} />
                ) : (
                  <div className="min-h-93 pt-3">
                    <Loading rows={3} />
                  </div>
                )
              ) : (
                <VitalsList profile={profile} vitals={vitals.data} />
              )}
              <ButtonLink kind="secondary" className="mt-5 self-start" href="/track/#readings">
                Log a reading
              </ButtonLink>
            </Section>
          ) : null}
        </div>
      ) : null}

      {show === "all" && due ? (
        <Rows className="mt-10 border-t">
          <ListRow icon="calendar" title={due === 1 ? "1 check-up is due" : `${due} check-ups are due`} sub="See check-ups and reminders" href="/check-ups/" />
        </Rows>
      ) : null}

      <MedicineSheet
        pid={pid}
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={(name) => {
          setAdding(false);
          meds.reload();
          setAdded({ pid, name });
        }}
      />
    </>
  );
}

function MedicineSheet({ pid, open, onClose, onSaved }: { pid: string; open: boolean; onClose: () => void; onSaved: (name: string) => void }) {
  const [name, setName] = useState("");
  const [dose, setDose] = useState("");
  const [schedule, setSchedule] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet open={open} onClose={onClose} title="Add a medicine">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            await api.addMedicine(pid, { name: name.trim(), dose: dose.trim() || null, schedule: schedule.trim() || null });
            onSaved(name.trim());
            setName("");
            setDose("");
            setSchedule("");
          } catch (e2) {
            setErr(errorText(e2));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="As on the prescription" />
        <Field label="Dose (optional)" maxLength={100} value={dose} onChange={(e) => setDose(e.target.value)} placeholder="For example 500 mg" />
        <Field label="When (optional)" maxLength={100} value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="For example once a day, after breakfast" />
        <p className="text-small text-muted">This is a record for you. Ask your doctor or pharmacist before you start, stop or change a medicine.</p>
        {err ? <Notice>{err}</Notice> : null}
        <Button type="submit" full busy={busy} disabled={!name.trim()}>
          Add medicine
        </Button>
      </form>
    </Sheet>
  );
}

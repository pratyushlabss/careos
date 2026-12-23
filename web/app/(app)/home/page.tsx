"use client";

import Link from "next/link";
import { AlertCard, sortAlerts } from "@/components/health/AlertCard";
import { ProfileSwitcher } from "@/components/layout/AppShell";
import { ButtonLink } from "@/components/ui/Button";
import { MarkerRow } from "@/components/health/MarkerRow";
import { MedicinesToday } from "@/features/medicines/MedicinesToday";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { TrendChart } from "@/components/health/TrendChart";
import { PageHeader, Section } from "@/components/ui";
import { api } from "@/lib/api";
import { firstName, plural } from "@/lib/format";
import { featured, headline, rowNote, summaryLine } from "@/lib/insight";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

export default function HomePage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const meds = useLoad(pid && `meds:${pid}`, () => api.listMedicines(pid!));
  const title = profile ? `${firstName(profile.name)}’s results` : "Your results";

  if (!profile) {
    return (
      <>
        <PageHeader title="Your results" />
        <NoResults title="Add a person first" />
      </>
    );
  }

  const d = dash.data;
  const alerts = d ? sortAlerts(d.alerts) : [];
  const top = featured(d?.markers ?? []);

  return (
    <>
      <PageHeader
        title={title}
        actions={
          <>
            <span className="wide:hidden">
              <ProfileSwitcher compact />
            </span>
            <span className="hidden gap-3 wide:flex">
              <ProfileSwitcher />
              <ButtonLink href="/upload/">Add a report</ButtonLink>
            </span>
          </>
        }
      />

      {dash.error ? (
        <ErrorState message={dash.error} onRetry={dash.reload} />
      ) : dash.loading || !d ? (
        <Loading />
      ) : !d.markers.length ? (
        <NoResults />
      ) : (
        <div className="flex flex-col gap-8">
          {alerts.length ? (
            <section aria-labelledby="alerts-h" className="flex flex-col gap-2">
              <h2 id="alerts-h" className="sr-only">
                Alerts
              </h2>
              <div className="grid gap-2 wide:grid-cols-2">
                {alerts.slice(0, 2).map((a, i) => (
                  <AlertCard key={`${a.rule}-${a.marker_code ?? i}`} alert={a} compact />
                ))}
              </div>
              {alerts.length > 2 ? (
                <Link href="/alerts/" className="self-start rounded-chip py-1 text-small text-primary underline-offset-4 hover:underline">
                  See all {plural(alerts.length, "alert")}
                </Link>
              ) : null}
            </section>
          ) : null}

          <div className="grid gap-x-12 gap-y-8 wide:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-6 stagger">
              {d.areas.map((area) => (
                <Section key={area} title={area} id={`area-${area}`}>
                  <ul className="flex flex-col divide-y divide-line border-b border-line">
                    {d.markers
                      .filter((m) => m.area === area)
                      .map((m) => (
                        <li key={m.code}>
                          <MarkerRow
                            code={m.code}
                            name={m.name}
                            area={m.area}
                            value={m.latest.value}
                            unit={m.latest.unit}
                            low={m.latest.ref_low}
                            high={m.latest.ref_high}
                            status={m.latest.status}
                            note={rowNote(m)}
                            href={`/result/?code=${m.code}`}
                          />
                        </li>
                      ))}
                  </ul>
                </Section>
              ))}
            </div>

            <aside className="hidden flex-col gap-10 wide:sticky wide:top-10 wide:flex wide:self-start">
              {top && top.history.length >= 2 ? (
                <Section title={headline(top)} id="feature-h">
                  <p className="pb-4 text-body text-muted">{summaryLine(top)}</p>
                  <TrendChart
                    code={top.code}
                    name={top.name}
                    unit={top.latest.unit}
                    history={top.history}
                    low={top.latest.ref_low}
                    high={top.latest.ref_high}
                    changePoints={top.trend.change_points}
                  />
                  <Link href={`/trends/?code=${top.code}`} className="mt-2 self-start rounded-chip py-1 text-small text-primary underline-offset-4 hover:underline">
                    See all {top.name} results
                  </Link>
                </Section>
              ) : null}
              <Section title="Medicines today" id="meds-h">
                {meds.data ? (
                  <MedicinesToday pid={profile.id} medicines={meds.data} onChange={(m) => meds.setData((list) => list.map((x) => (x.id === m.id ? m : x)))} />
                ) : meds.error ? (
                  <p className="py-3 text-small text-bad">{meds.error}</p>
                ) : (
                  <p className="py-3 text-small text-muted">Loading medicines</p>
                )}
              </Section>
            </aside>
          </div>
        </div>
      )}
    </>
  );
}

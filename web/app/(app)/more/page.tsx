"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { NAV_GROUPS } from "@/components/layout/Nav";
import { ListRow, PageHeader, Rows, Section } from "@/components/ui";
import { UrgentLink } from "@/components/ui/Panels";
import { countAlerts } from "@/features/search/useAlertCount";
import { api, signOut, USE_SAMPLE } from "@/lib/api";
import { care } from "@/lib/care";
import { cleanName, firstName, plural } from "@/lib/format";
import { listWords } from "@/lib/insight";
import { useProfile } from "@/lib/profile";
import { useLoad, useWide } from "@/lib/useApi";

/**
 * More (Figma 16:884). On phones: every group from the side navigation, in the same order and with the same names,
 * and what is waiting in each. From 900 px those are already beside the page, so only the last group shows.
 */
export default function MorePage() {
  const { profile, profiles } = useProfile();
  const router = useRouter();
  const names = profiles.map((p) => firstName(cleanName(p.name)));

  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-6">
        <PageHeader title="More" actions={<UrgentLink />} />
      </div>
      <Groups pid={profile?.id ?? null} />
      <div className="wide:max-w-[640px]">
        <Section title="Family and settings" id="more-h">
          <Rows>
            <ListRow icon="people" title="Family" sub={names.length ? listWords(names) : "Add a person"} href="/profiles/" />
            <ListRow icon="lock" title="Privacy and data" sub="Export or delete everything" href="/privacy/" />
            <ListRow icon="settings" title="Settings" sub="Dark mode, 3D and motion" href="/settings/" />
            <ListRow icon="watch" title="Connected apps" sub="Bring in steps and sleep" href="/connected/" />
          </Rows>
          <div className="wide:hidden">
            <Rows>
              <ListRow
                icon="signout"
                title={USE_SAMPLE ? "Back to the start" : "Sign out"}
                onClick={async () => {
                  if (await signOut()) router.push("/");
                }}
              />
            </Rows>
          </div>
        </Section>
      </div>
    </div>
  );
}

function Groups({ pid: id }: { pid: string | null }) {
  // Nothing is loaded for the groups on wide screens, where they are hidden.
  const pid = useWide() === false ? id : null;
  const goals = useLoad(pid && `goals:${pid}`, () => care.goals(pid!));
  const plans = useLoad(pid && `recovery:${pid}`, () => care.recovery(pid!));
  const checks = useLoad(pid && `checkups:${pid}`, () => care.checkUps(pid!));
  const visits = useLoad(pid && `visits:${pid}`, () => care.visits(pid!));
  const patterns = useLoad(pid && `patterns:${pid}`, () => care.patterns(pid!));
  const card = useLoad(pid && `card:${pid}`, () => care.card(pid!));
  const alerts = useLoad(pid && `alerts:${pid}`, () => api.alerts(pid!));
  const shares = useLoad(pid && `shares:${pid}`, () => api.listShares(pid!));

  const plan = plans.data?.find((p) => p.status === "active");
  const visit = visits.data?.filter((v) => v.upcoming).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const links = shares.data?.filter((s) => s.active).length;
  // The same count as the badge on the More tab.
  const count = alerts.data ? countAlerts(alerts.data.alerts) : 0;

  // Until a line has loaded, or if it cannot, the general description shows instead.
  const sub: Record<string, ReactNode> = {
    "/goals/": goals.data ? (goals.data.active_count ? `${goals.data.active_count} active` : "None yet") : "Up to three at a time",
    "/workout/": "A plan for how you feel today",
    "/recovery/": plan ? `${plan.title}, day ${plan.day} of ${plan.days}` : "Follow your clinic's sheet",
    "/check-ups/": checks.data ? (checks.data.due_now.length ? `${checks.data.due_now.length} due now` : "Nothing due now") : "What is due, and what is done",
    "/alerts/": count ? `${plural(count, "alert")}. Medicines are here too` : "Results past a limit, and medicines",
    "/visit/": visits.data ? (visit?.local_text ?? "No visit planned") : "Questions and notes for your doctor",
    "/timeline/": "Reports, visits and medicines",
    "/share/": shares.data ? (links ? plural(links, "active link") : "No active links") : "One page for your doctor",
    "/risk/": "Diabetes risk, from a few questions",
    "/patterns/": patterns.data ? (patterns.data.locked_text ? `${patterns.data.logged_days} of ${patterns.data.min_days} days logged` : patterns.data.patterns.length ? `${patterns.data.patterns.length} found` : "None found yet") : "Links in what you log",
    "/emergency-card/": card.data ? (card.data.exists ? "Ready" : "Not made yet") : "What a helper needs to know",
  };

  return (
    <div className="flex flex-col gap-6 wide:hidden">
      {NAV_GROUPS.map((g) => (
        <Section key={g.id} title={g.title} id={`${g.id}-h`}>
          <Rows>
            {g.items.map((i) => (
              <ListRow key={i.href} icon={i.icon} title={i.label} sub={sub[i.href]} href={i.href} />
            ))}
          </Rows>
        </Section>
      ))}
    </div>
  );
}

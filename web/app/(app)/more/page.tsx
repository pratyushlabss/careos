"use client";

import { useRouter } from "next/navigation";
import { ListRow, PageHeader, Rows } from "@/components/ui";
import { api, signOut, USE_SAMPLE } from "@/lib/api";
import { cleanName, firstName, plural } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

/** Figma More (5:100): the screens behind the fifth tab on phones. */
export default function MorePage() {
  const { profile, profiles } = useProfile();
  const router = useRouter();
  const pid = profile?.id ?? null;
  const alerts = useLoad(pid && `alerts:${pid}`, () => api.alerts(pid!));
  const meds = useLoad(pid && `meds:${pid}`, () => api.listMedicines(pid!));
  const shares = useLoad(pid && `shares:${pid}`, () => api.listShares(pid!));

  const nAlerts = alerts.data?.alerts.length;
  const due = meds.data?.filter((m) => m.active && !m.taken_today).length;
  const activeLinks = shares.data?.filter((s) => s.active).length;
  const alertsSub =
    nAlerts === undefined || due === undefined
      ? "Alerts, reminders, medicines and readings"
      : `${nAlerts ? plural(nAlerts, "alert") : "No alerts"}, ${due ? `${plural(due, "dose")} due today` : "all doses taken"}`;
  const names = profiles.map((p) => firstName(cleanName(p.name)));

  return (
    <div className="flex max-w-read flex-col">
      <PageHeader title="More" />
      <Rows>
        <ListRow icon="alert" title="Alerts and medicines" sub={alertsSub} href="/alerts/" />
        <ListRow icon="calendar" title="Timeline" sub="Reports, visits and medicines" href="/timeline/" />
        <ListRow
          icon="share"
          title="Share with a doctor"
          sub={activeLinks === undefined ? "A read-only summary link" : activeLinks ? `${plural(activeLinks, "active link")}` : "No active links"}
          href="/share/"
        />
        <ListRow icon="people" title="Family profiles" sub={names.length ? names.join(" and ").replace(/ and (?=.* and )/g, ", ") : "Add a person"} href="/profiles/" />
        <ListRow icon="lock" title="Privacy and data" sub="Export or delete everything" href="/privacy/" />
        <ListRow
          icon="signout"
          title={USE_SAMPLE ? "Back to the start" : "Sign out"}
          sub={USE_SAMPLE ? "Leave the sample" : "You can open the demo again any time"}
          onClick={async () => {
            await signOut();
            router.push("/");
          }}
        />
      </Rows>
    </div>
  );
}

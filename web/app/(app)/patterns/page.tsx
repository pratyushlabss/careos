"use client";

import { PageHeader, Section } from "@/components/ui";
import { ButtonLink } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Callout, ForPerson, Panel } from "@/components/ui/Panels";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { care, type S } from "@/lib/care";
import { useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

const ICON: Record<S["Pattern"]["kind"], IconName> = { walking_sleep: "walk", sleep_resting_hr: "heart", time_of_day_missed_doses: "pill" };

/** Your patterns (Figma 16:779): links found in the person's own logs, always with "not a cause". */
export default function PatternsPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const data = useLoad(pid && `patterns:${pid}`, () => care.patterns(pid!));
  const review = useLoad(pid && `review:${pid}`, () => care.review(pid!));

  const head = <PageHeader title="Your patterns" back="/more/" sub={pid ? <ForPerson /> : undefined} />;
  if (!pid) return <>{head}<NoResults noPerson /></>;
  if (data.error && !data.data) return <>{head}<ErrorState message={data.error} onRetry={data.reload} /></>;
  if (!data.data) return <>{head}<Loading rows={2} /></>;
  const { patterns, locked_text, footer, logged_days } = data.data;
  const [first, ...rest] = patterns;
  const tip = review.data?.suggestion;

  return (
    <div className="flex max-w-read flex-col gap-6">
      <div className="-mb-6">{head}</div>
      {locked_text ? (
        <Panel tone="tint" title={locked_text}>
          <ButtonLink href="/track/check-in/" className="self-start">Check in today</ButtonLink>
        </Panel>
      ) : first ? (
        <Panel title={first.title}>
          <Bars groups={first.groups} />
          <p className="text-small">{first.text}</p>
          {first.detail ? <p className="text-small">{first.detail}</p> : null}
        </Panel>
      ) : (
        <Panel tone="tint" title="No clear pattern yet" sub={`You have logged ${logged_days} days. Nothing in them stands out, which is common.`} />
      )}
      {rest.length ? (
        <Section title="Also noticed" id="also-h">
          <ul role="list" className="flex flex-col divide-y divide-line border-b border-line">
            {rest.map((p) => (
              <li key={p.kind} className="flex gap-4 py-4">
                <Icon name={ICON[p.kind]} className="text-primary" />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-body font-semibold">{p.title}</span>
                  <span className="text-small">{p.groups.map((g) => `${g.label}: ${g.average_text}`).join(". ")}.</span>
                  <span className="text-small text-muted">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {tip ? <Callout tone="tint" title="Try one change">{tip.text}</Callout> : null}
      <p className="text-small text-muted">{footer}</p>
    </div>
  );
}

function Bars({ groups }: { groups: S["PatternGroup"][] }) {
  const max = Math.max(...groups.map((g) => g.average), 1e-6);
  return (
    <ul role="list" className="flex flex-col gap-3">
      {groups.map((g, i) => (
        <li key={g.label} className="flex flex-col gap-1.5">
          <span className="flex justify-between gap-3 text-small">
            <span>{g.label}</span>
            <span className="font-semibold tabular-nums">{g.average_text}</span>
          </span>
          <span aria-hidden className={`h-5 rounded-label ${i === 0 ? "bg-primary" : "bg-cap-grey"}`} style={{ width: `${(g.average / max) * 100}%` }} />
        </li>
      ))}
    </ul>
  );
}

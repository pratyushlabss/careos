import type { ReactNode } from "react";
import type { Alert, MarkerSummary } from "@/lib/types";
import { StatusLabel } from "@/components/health/StatusLabel";
import { ButtonLink } from "@/components/ui/Button";
import { changeNote, fmtDate } from "@/lib/format";
import { withUnit } from "@/lib/insight";

/** "11.4 is below the usual range for women (12.0 to 15.5 g/dL)." without the value, which has its own line. */
const ruleOnly = (rule: string) => rule.replace(/^[\d.,]+ is (\S)/, (_, c: string) => c.toUpperCase()).replace(/\.$/, "");

/** One result outside its written limit (v2 Alerts): what it was, which limit, and which report it came from. */
export function ResultAlert({ marker, alert, lab }: { marker: MarkerSummary; alert?: Alert; lab?: string | null }) {
  const { code, name, latest } = marker;
  const { value, unit, status, ref_low, ref_high } = latest;
  const word = status === "borderline" ? "borderline" : ref_low !== null && value < ref_low ? "low" : ref_high !== null && value > ref_high ? "high" : "out of range";
  const urgent = alert?.level === "urgent";
  const line = (label: string, children: ReactNode) => (
    <div className="contents">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 wrap-anywhere tabular-nums">{children}</dd>
    </div>
  );
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-3 py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] lg:grid-rows-[auto_1fr] lg:gap-x-8">
      <h3 className="text-h2">
        {name} is {word}
      </h3>
      <StatusLabel status={status} label={urgent ? "Urgent" : undefined} className="justify-self-end lg:col-start-1 lg:row-start-2 lg:justify-self-start" />
      <div className="col-span-2 flex flex-col gap-3 wide:col-span-1 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {urgent ? <p className="rounded-card bg-bad-tint px-4 py-3 text-small">{alert.text}</p> : null}
      <dl className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-small">
        {line("Result", <b className="font-semibold">{withUnit(code, value, unit)}</b>)}
        {line("Rule", ruleOnly(latest.rule))}
        {alert?.rule === "borderline_worsening" ? line("Change", changeNote(code, marker.history)) : null}
        {line("Source", [lab, fmtDate(latest.taken_on)].filter(Boolean).join(", "))}
      </dl>
      </div>
      <ButtonLink kind="secondary" href={`/trends/?code=${encodeURIComponent(code)}`} aria-label={`See the trend for ${name}`} className="col-span-2 justify-self-start wide:col-span-1 wide:self-end wide:justify-self-end lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:self-center">
        See the trend
      </ButtonLink>
    </li>
  );
}

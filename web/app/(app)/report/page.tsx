"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { RangeBar } from "@/components/health/RangeBar";
import { ErrorState, Loading } from "@/components/ui/States";
import { StatusLabel } from "@/components/health/StatusLabel";
import { Tube } from "@/components/health/Tube";
import { Notice, PageHeader } from "@/components/ui";
import { api, errorText, openBlob } from "@/lib/api";
import { fmtDateLong, plural, rangeText } from "@/lib/format";
import { capFor, fmtValue } from "@/lib/markers";
import { useProfile } from "@/lib/profile";
import { useLoad, useSearchParam } from "@/lib/useApi";

/** /report?id= : every value in one report, its range, the rule that decided it, change since last time, and the file. */
export default function ReportPage() {
  const id = useSearchParam("id");
  const saved = useSearchParam("saved") === "1";
  const { profile } = useProfile();
  const router = useRouter();
  const pid = profile?.id ?? null;
  const rep = useLoad(pid && id ? `report:${pid}:${id}` : null, () => api.getReport(pid!, id!));
  const [err, setErr] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  if (id === null) return <ErrorState title="No report chosen" message="Open a report from the timeline." />;
  if (rep.error) return <ErrorState message={rep.error} onRetry={rep.reload} />;
  if (!rep.data || !pid) return <Loading rows={3} />;
  const r = rep.data;
  if (r.status === "needs_review") {
    return (
      <div className="flex max-w-read flex-col gap-4">
        <PageHeader title="This report is not checked yet" back="/timeline/" />
        <p className="text-body">Nothing from it is in your results until you check and confirm the values.</p>
        <ButtonLink href={`/upload/check/?id=${r.id}`}>Check the values</ButtonLink>
      </div>
    );
  }
  const rows = r.rows ?? [];

  return (
    <div className="flex flex-col">
      <PageHeader
        title={r.lab_name ?? "Lab report"}
        back="/timeline/"
        sub={`${fmtDateLong(r.taken_on)} · ${plural(rows.length, "result")}${r.out_of_range_count ? `, ${r.out_of_range_count} out of range` : ""}`}
        actions={
          r.has_file ? (
            <Button kind="secondary" icon="file" className="max-wide:hidden" onClick={() => openBlob(() => api.reportFile(pid, r.id)).catch((e) => setErr(errorText(e)))}>
              Open the original report
            </Button>
          ) : null
        }
      />
      {saved ? <Notice tone="good" className="mb-6">Saved. These results are now in your trends and timeline.</Notice> : null}
      {err ? <Notice className="mb-6">{err}</Notice> : null}

      <ul className="grid gap-4 wide:grid-cols-2 stagger">
        {rows.map((x) => (
          <li key={x.id} className="flex flex-col gap-3 rounded-card border border-line p-4">
            <div className="flex items-center gap-3">
              <Tube cap={capFor(x.marker_code, x.area)} />
              <span className="min-w-0 flex-1 text-body font-semibold">{x.name ?? x.raw_name}</span>
              <span className="text-value whitespace-nowrap">
                {x.value !== null ? fmtValue(x.marker_code, x.value) : x.raw_value} <span>{x.unit ?? x.raw_unit}</span>
              </span>
            </div>
            {x.value !== null && x.status ? (
              <RangeBar code={x.marker_code} name={x.name ?? x.raw_name} value={x.value} unit={x.unit} low={x.ref_low} high={x.ref_high} status={x.status} />
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              {x.status ? <StatusLabel status={x.status} /> : null}
              <span className="text-small text-muted">Usual {rangeText(x.marker_code, x.ref_low, x.ref_high, x.unit)}</span>
            </div>
            <dl className="grid gap-2 text-small">
              {x.rule ? (
                <div>
                  <dt className="text-muted">Why</dt>
                  <dd>{x.rule}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-muted">Since last time</dt>
                <dd>{x.previous ? `${x.previous.change_text} (was ${fmtValue(x.marker_code, x.previous.value)} ${x.unit ?? ""})` : "First result for this test"}</dd>
              </div>
              {x.about ? (
                <div>
                  <dt className="text-muted">What it measures</dt>
                  <dd>{x.about}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-muted">Printed as</dt>
                <dd>
                  “{x.raw_name}” {x.raw_value} {x.raw_unit ?? ""}
                  {x.raw_range ? `, range ${x.raw_range}` : ""}
                </dd>
              </div>
            </dl>
            {x.marker_code ? (
              <Link href={`/result/?code=${x.marker_code}`} className="self-start rounded-chip py-1 text-small text-primary underline-offset-4 hover:underline">
                More about {x.name}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-col gap-3 wide:flex-row">
        {r.has_file ? (
          <Button kind="secondary" icon="file" className="wide:hidden" full onClick={() => openBlob(() => api.reportFile(pid, r.id)).catch((e) => setErr(errorText(e)))}>
            Open the original report
          </Button>
        ) : null}
        <Button
          kind="danger"
          icon="trash"
          busy={deleting}
          onClick={async () => {
            if (!window.confirm("Delete this report and its file? Its results will be removed from your trends.")) return;
            setDeleting(true);
            try {
              await api.deleteReport(pid, r.id);
              router.push("/timeline/");
            } catch (e) {
              setErr(errorText(e));
              setDeleting(false);
            }
          }}
        >
          Delete this report
        </Button>
      </div>
    </div>
  );
}

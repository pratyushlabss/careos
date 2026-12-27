"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { RangeBar } from "@/components/health/RangeBar";
import { ErrorState, Loading } from "@/components/ui/States";
import { StatusLabel } from "@/components/health/StatusLabel";
import { Tube } from "@/components/health/Tube";
import { Notice, PageHeader, Rows, Section } from "@/components/ui";
import { Icon } from "@/components/ui/Icon";
import { Callout, Panel, PlusButton } from "@/components/ui/Panels";
import { api, errorText, openBlob } from "@/lib/api";
import { care } from "@/lib/care";
import { fmtDateLong, plural, rangeText } from "@/lib/format";
import { capFor, fmtValue } from "@/lib/markers";
import { useProfile } from "@/lib/profile";
import { useLoad, useSearchParam } from "@/lib/useApi";

/** One question for the doctor, with a "+" that adds it to the next visit. */
function Question({ text, added, onAdd }: { text: string; added: boolean; onAdd: () => void }) {
  return (
    <li className="flex min-h-[72px] items-center gap-3 py-3">
      <Icon name="note" className="text-primary" />
      <span className="min-w-0 flex-1 text-body font-semibold">{text}</span>
      <PlusButton label={`Add to my visit notes: ${text}`} done={added} onClick={onAdd} />
    </li>
  );
}

/** Figma 15:503: the report in plain words. Every value is one tap further down. */
function Explained({ pid, rid }: { pid: string; rid: string }) {
  const ex = useLoad(`explained:${pid}:${rid}`, () => care.explained(pid, rid));
  const visits = useLoad(`visits:${pid}`, () => care.visits(pid));
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  if (ex.error && !ex.data) return <ErrorState title="We could not explain this report" message={ex.error} onRetry={ex.reload} />;
  if (!ex.data) return <Loading rows={3} />;
  const x = ex.data;
  const visit = visits.data?.find((v) => v.upcoming);
  const inNotes = (q: string) => added.includes(q) || Boolean(visit?.questions.some((k) => k.text === q));
  const left = x.questions.filter((q) => !inNotes(q));

  async function add(list: string[]) {
    if (!visit) return router.push("/visit/");
    setBusy(true);
    setErr(null);
    try {
      for (const text of list) {
        await care.addQuestion(pid, visit.id, { text, source: "report", chosen: true });
        setAdded((a) => [...a, text]);
      }
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-x-12 gap-y-6 wide:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-6">
        {x.three_things.length ? (
          <Panel title={x.three_things.length === 3 ? "Three things to know" : "What to know"}>
            <ol className="flex flex-col gap-4">
              {x.three_things.map((t, i) => (
                <li key={t.code} className="flex items-start gap-3">
                  <span className="text-value tabular-nums text-primary" aria-hidden>
                    {i + 1}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-body font-semibold">{t.headline}</span>
                    <span className="text-small">{t.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        ) : null}
        <Section title="What can affect these">
          <p className="text-body">{x.affect}</p>
        </Section>
        {x.different_lab ? <Callout tone="warn" title="Different labs">{x.different_lab.text}</Callout> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        {x.questions.length ? (
          <Section title="Good questions to ask">
            <Rows>
              {x.questions.map((q) => (
                <Question key={q} text={q} added={inNotes(q)} onAdd={() => add([q])} />
              ))}
            </Rows>
          </Section>
        ) : null}
        {err ? <Notice>{err}</Notice> : null}
        {left.length || !x.questions.length ? (
          <Button full busy={busy} disabled={!x.questions.length || !visits.data} onClick={() => add(left)}>
            {visits.data && !visit ? "Add a visit for these" : "Add to my visit notes"}
          </Button>
        ) : (
          <ButtonLink full href="/visit/">
            Open my visit notes
          </ButtonLink>
        )}
        {x.derived.length ? (
          <Section title="Worked out from these">
            <Rows>
              {x.derived.map((d) => (
                <li key={d.name} className="flex flex-col gap-1 py-4">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-body font-semibold">{d.name}</span>
                    <span className="whitespace-nowrap text-body font-semibold tabular-nums">
                      {d.value} {d.unit}
                    </span>
                  </span>
                  <span className="text-small text-muted">
                    {d.formula}. {d.label}
                  </span>
                </li>
              ))}
            </Rows>
          </Section>
        ) : null}
      </div>
    </div>
  );
}

/** /report?id= : the report explained, then every value with its range, the rule that decided it, and the file. */
export default function ReportPage() {
  const id = useSearchParam("id");
  const saved = useSearchParam("saved") === "1";
  const { profile } = useProfile();
  const router = useRouter();
  const pid = profile?.id ?? null;
  const rep = useLoad(pid && id ? `report:${pid}:${id}` : null, () => api.getReport(pid!, id!));
  const [err, setErr] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [all, setAll] = useState(false);
  const every = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (all) every.current?.focus();
  }, [all]);

  if (id === null) return <ErrorState title="No report chosen" message="Open a report from the timeline." />;
  if (rep.error) return <ErrorState message={rep.error} onRetry={rep.reload} />;
  if (!rep.data || !pid) return <Loading rows={3} />;
  const r = rep.data;
  if (r.status === "needs_review") {
    return (
      <div className="flex max-w-read flex-col gap-4">
        <PageHeader title="This report is not checked yet" back="/results/" />
        <p className="text-body">Nothing from it is in your results until you check and confirm the values.</p>
        <ButtonLink href={`/upload/check/?id=${r.id}`}>Check the values</ButtonLink>
      </div>
    );
  }
  const rows = r.rows ?? [];

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Your report, explained"
        back="/results/"
        sub={`${r.lab_name ?? "Lab report"}, ${fmtDateLong(r.taken_on)} · ${plural(rows.length, "result")}${r.out_of_range_count ? `, ${r.out_of_range_count} out of range` : ""}`}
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

      <Explained pid={pid} rid={r.id} />

      {!all ? (
        <Button kind="secondary" full className="mt-6 wide:w-auto wide:self-start" onClick={() => setAll(true)}>
          See every result
        </Button>
      ) : null}
      {all ? (
        <h2 ref={every} tabIndex={-1} className="mb-3 mt-8 scroll-mt-6 text-h2 outline-none">
          Every result
        </h2>
      ) : null}
      <ul className={all ? "grid gap-4 stagger wide:grid-cols-2" : "hidden"}>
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
              router.push("/results/");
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

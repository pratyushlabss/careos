"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { ScanScene } from "@/components/three/Scenes";
import { Icon } from "@/components/ui/Icon";
import { ErrorState, Loading } from "@/components/ui/States";
import { Card, Notice, PageHeader, Section } from "@/components/ui";
import { api, ApiError, errorText } from "@/lib/api";
import { cleanName, fmtDate, fmtDateLong, plural, todayIso } from "@/lib/format";
import { scanRow } from "@/lib/insight";
import { useProfile } from "@/lib/profile";
import type { CatalogMarker, Report } from "@/lib/types";
import { useLoad, useSearchParam } from "@/lib/useApi";

interface Row {
  key: string;
  raw_name: string;
  raw_value: string;
  raw_unit: string;
  raw_range: string;
  marker_code: string | null;
  name: string | null;
  issue: string | null;
  open: boolean;
}

let n = 0;
const blank = (): Row => ({ key: `new-${++n}`, raw_name: "", raw_value: "", raw_unit: "", raw_range: "", marker_code: null, name: null, issue: "Add the test name, value and unit.", open: true });

function fromReport(r: Report): Row[] {
  return (r.rows ?? []).map((x) => ({
    key: x.id,
    raw_name: x.raw_name,
    raw_value: x.raw_value,
    raw_unit: x.raw_unit ?? "",
    raw_range: x.raw_range ?? "",
    marker_code: x.marker_code,
    name: x.name,
    issue: x.issue,
    open: Boolean(x.issue),
  }));
}

export default function CheckReportPage() {
  const id = useSearchParam("id");
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const rep = useLoad(pid && id ? `rep:${pid}:${id}` : null, () => api.getReport(pid!, id!));
  const cat = useLoad(pid ? "markers" : null, () => api.markers());

  if (id === null) return <ErrorState title="No report chosen" message="Open a report from Add a report or the timeline." />;
  if (rep.error) return <ErrorState message={rep.error} onRetry={rep.reload} />;
  if (!rep.data || !pid) return <Loading rows={3} />;
  if (rep.data.status === "confirmed") return <AlreadyConfirmed id={rep.data.id} />;
  return <Review key={rep.data.id} pid={pid} person={cleanName(profile?.name ?? "")} report={rep.data} catalog={cat.data ?? []} />;
}

function AlreadyConfirmed({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => router.replace(`/report/?id=${id}`), [id, router]);
  return <Loading rows={2} />;
}

function Review({ pid, person, report, catalog }: { pid: string; person: string; report: Report; catalog: CatalogMarker[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => {
    const r = fromReport(report);
    return r.length ? r : [blank()];
  });
  const [takenOn, setTakenOn] = useState(report.taken_on ?? todayIso());
  const [lab, setLab] = useState(report.lab_name ?? "");
  const [editMeta, setEditMeta] = useState(!report.taken_on || !report.lab_name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const listId = useId();

  const byCode = useMemo(() => new Map(catalog.map((c) => [c.code, c])), [catalog]);
  const issues = rows.filter((r) => r.issue || r.open);
  const ready = rows.filter((r) => !r.issue && !r.open);
  const needHelp = rows.filter((r) => r.issue).length;
  const [scanning, setScanning] = useState(true);

  // The scene shows up to four rows. One that needs help goes last, where it waits above its tube.
  const read = useMemo(() => {
    const byId = new Map((report.rows ?? []).map((x) => [x.id, x]));
    const flagged = new Set((report.rows ?? []).filter((x) => x.issue).map((x) => x.id));
    const named = rows.filter((r) => r.raw_name && r.raw_value);
    const help = named.find((r) => r.issue) ?? named.find((r) => flagged.has(r.key));
    const list = [...named.filter((r) => r !== help).slice(0, help ? 3 : 4), ...(help ? [help] : [])];
    return list.map((r) => {
      const x = byId.get(r.key);
      return scanRow({ name: r.name || r.raw_name, text: `${r.raw_value} ${r.raw_unit}`.trim(), code: r.marker_code, area: x?.area, value: x?.value ?? null, low: x?.ref_low ?? null, high: x?.ref_high ?? null });
    });
  }, [rows, report.rows]);

  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: string) => setRows((rs) => rs.filter((r) => r.key !== key));

  async function confirm() {
    setBusy(true);
    setErr(null);
    try {
      const done = await api.confirmReport(pid, report.id, {
        taken_on: takenOn,
        lab_name: lab.trim() || null,
        rows: rows.map((r) => ({ raw_name: r.raw_name, raw_value: r.raw_value, raw_unit: r.raw_unit || null, raw_range: r.raw_range || null, marker_code: r.marker_code })),
      });
      router.push(`/report/?id=${done.id}&saved=1`);
    } catch (e) {
      if (e instanceof ApiError && e.issues?.length) {
        const byRow = new Map(e.issues.map((i) => [i.row, i.issue]));
        setRows((rs) => rs.map((r, i) => (byRow.has(i + 1) ? { ...r, issue: byRow.get(i + 1)!, open: true } : r)));
        setErr(`${plural(e.issues.length, "row")} still ${e.issues.length === 1 ? "needs" : "need"} your help. They are at the top.`);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function discard() {
    if (!window.confirm("Delete this upload? Nothing from it has been saved yet.")) return;
    try {
      await api.deleteReport(pid, report.id);
      router.push("/upload/");
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <div className="flex max-w-read flex-col">
      <PageHeader title={needHelp ? `${plural(needHelp, "result")} ${needHelp === 1 ? "needs" : "need"} your help` : "Check every result, then save"} back="/upload/" />
      {report.rows?.length && read.length ? (
        <ScanScene
          className="mb-6"
          lab={report.lab_name ?? "Lab report"}
          line={[person, report.taken_on ? fmtDate(report.taken_on) : null].filter(Boolean).join(", ")}
          rows={read}
          play={scanning}
          fixed={!needHelp}
          onDone={() => setScanning(false)}
          text={needHelp ? "The report was read into tubes. One result waits above an empty tube until you fix it." : "The report was read into tubes, one for each result shown."}
        />
      ) : null}

      <datalist id={listId}>
        {catalog.map((c) => (
          <option key={c.code} value={c.name} />
        ))}
      </datalist>

      {editMeta ? (
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          <Field label="Lab name" value={lab} onChange={(e) => setLab(e.target.value)} placeholder="As printed on the report" />
          <Field label="Test date" type="date" value={takenOn} max={todayIso()} onChange={(e) => setTakenOn(e.target.value)} help="The date the blood was taken" />
        </div>
      ) : (
        <div className="mb-6 flex items-start gap-3">
          <div className="flex-1">
            <p className="text-body font-semibold">
              {lab || "Lab"}, {fmtDateLong(takenOn)}
            </p>
            <p className="text-body text-muted">
              We read {plural(rows.length, "test")}.{needHelp ? ` ${needHelp} ${needHelp === 1 ? "needs" : "need"} your help.` : " All look complete."}
            </p>
          </div>
          <button type="button" onClick={() => setEditMeta(true)} className="min-h-11 rounded-card px-3 text-small text-primary hover:bg-tint">
            Change
          </button>
        </div>
      )}

      {report.message ? <Notice tone="warn" className="mb-4">{report.message}</Notice> : null}
      {err ? <Notice className="mb-4">{err}</Notice> : null}

      {issues.length ? (
        <div className="flex flex-col gap-4">
          {issues.map((r) => {
            const unitList = r.marker_code ? byCode.get(r.marker_code)?.units : undefined;
            const title = r.issue ? r.issue.split(".")[0] : r.name || r.raw_name || "New test";
            return (
              <Card key={r.key} tone={r.issue ? "warn" : "tint"} className="flex animate-rise flex-col gap-4">
                <div className="flex items-start gap-2">
                  <h2 className="flex-1 text-h2">{title}</h2>
                  <button type="button" onClick={() => remove(r.key)} className="-mr-2 -mt-2 grid size-11 place-items-center rounded-card text-muted hover:bg-ground hover:text-bad" aria-label={`Remove ${r.raw_name || "this row"}`}>
                    <Icon name="trash" size={20} />
                  </button>
                </div>
                <Field
                  label="Test name"
                  value={r.raw_name}
                  list={listId}
                  onChange={(e) => {
                    const match = catalog.find((c) => c.name.toLowerCase() === e.target.value.toLowerCase());
                    // A name picked from the list fixes the test; anything else is matched by the server.
                    update(r.key, { raw_name: e.target.value, marker_code: match?.code ?? null, name: match?.name ?? null, issue: null });
                  }}
                  help={r.name && r.name !== r.raw_name ? `We read this as ${r.name}` : "As printed on the report"}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Value" inputMode="decimal" value={r.raw_value} onChange={(e) => update(r.key, { raw_value: e.target.value, issue: null })} help={r.raw_name ? `Printed as “${r.raw_name}”` : undefined} />
                  <Field
                    label="Unit"
                    value={r.raw_unit}
                    placeholder="Choose a unit"
                    list={unitList ? `${listId}-u-${r.key}` : undefined}
                    needsFix={Boolean(r.issue && /unit/i.test(r.issue))}
                    help={r.issue && /unit/i.test(r.issue) ? r.issue.split(".").slice(1).join(".").trim() || "Look beside the value" : "As printed on the report"}
                    onChange={(e) => update(r.key, { raw_unit: e.target.value, issue: null })}
                  />
                  {unitList ? (
                    <datalist id={`${listId}-u-${r.key}`}>
                      {unitList.map((u) => (
                        <option key={u} value={u} />
                      ))}
                    </datalist>
                  ) : null}
                </div>
                {r.issue && !/unit/i.test(r.issue) ? <p className="text-small text-warn">{r.issue}</p> : null}
                {!r.issue ? (
                  <Button kind="secondary" onClick={() => update(r.key, { open: false })} disabled={!r.raw_name || !r.raw_value}>
                    Done
                  </Button>
                ) : null}
              </Card>
            );
          })}
        </div>
      ) : null}

      {ready.length ? (
        <Section title="Ready to save" className="mt-6" id="ready-h">
          <ul className="flex flex-col divide-y divide-line border-b border-line">
            {ready.map((r) => (
              <li key={r.key}>
                <button type="button" onClick={() => update(r.key, { open: true })} className="group -mx-3 flex w-[calc(100%+24px)] items-center gap-3 rounded-card px-3 py-3 text-left hover:bg-tint">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-body font-semibold">{r.name || r.raw_name}</span>
                    <span className="truncate text-small text-muted">Printed as “{r.raw_name}”</span>
                  </span>
                  <span className="text-body font-semibold whitespace-nowrap">
                    {r.raw_value} {r.raw_unit}
                  </span>
                  <span className="text-small text-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">Edit</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <div className="mt-8 flex flex-col gap-3">
        <Button full busy={busy} onClick={confirm} disabled={!rows.length}>
          Confirm results
        </Button>
        <Button kind="secondary" full icon="plus" onClick={() => setRows((rs) => [...rs, blank()])}>
          Add a missing test
        </Button>
        <button type="button" onClick={discard} className="mt-2 min-h-11 self-center rounded-card px-3 text-small text-muted hover:text-bad">
          Delete this upload
        </button>
      </div>
      <p className="mt-4 text-small text-muted">Nothing is added to your results until you confirm.</p>
    </div>
  );
}

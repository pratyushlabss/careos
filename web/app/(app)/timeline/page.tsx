"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { RingScene } from "@/components/three/Scenes";
import { Button } from "@/components/ui/Button";
import { Field, SelectField, TextArea } from "@/components/ui/Field";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Callout } from "@/components/ui/Panels";
import { Empty, ErrorState, Loading } from "@/components/ui/States";
import { Chips, Notice, PageHeader, Sheet } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { fmtDate, todayIso } from "@/lib/format";
import { withUnit, worstFirst } from "@/lib/insight";
import { useProfile } from "@/lib/profile";
import type { RingItem } from "@/lib/three/v2/timeline";
import type { CareEvent, MarkerSummary, TimelineItem } from "@/lib/types";
import { useLoad } from "@/lib/useApi";

type Kind = "" | RingItem["type"];
const KINDS: { value: Kind; label: string }[] = [
  { value: "", label: "All" },
  { value: "report", label: "Reports" },
  { value: "visit", label: "Visits" },
  { value: "medicine", label: "Medicines" },
  { value: "note", label: "Notes" },
];
const ICON: Record<RingItem["type"], IconName> = { report: "file", visit: "calendar", medicine: "pill", note: "note" };
const typeOf = (i: TimelineItem): RingItem["type"] => (i.kind === "prescription" ? "medicine" : i.kind);
/** The ring holds this many cards; older records stay in the list. */
const RING = 24;

/** The report's own results that matter most, from the history of every test. */
function reportLines(markers: MarkerSummary[], id: string | null): string[][] {
  return worstFirst(markers)
    .flatMap((m) => {
      const h = m.history.find((x) => x.report_id === id);
      return h ? [[m.name, withUnit(m.code, h.value, m.latest.unit)]] : [];
    })
    .slice(0, 3);
}

/** Timeline (MyCareOS v2): records stand in a ring, newest first, with the same records in a list below. */
export default function TimelinePage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const tl = useLoad(pid && `tl:${pid}`, () => api.timeline(pid!));
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const [kind, setKind] = useState<Kind>("");
  const [year, setYear] = useState("");
  const [picked, setPicked] = useState(0);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const all = useMemo(() => tl.data ?? [], [tl.data]);
  const years = useMemo(() => Array.from(new Set(all.map((i) => i.date.slice(0, 4)))), [all]);
  // Reports wait for their results, so the ring is built once with the right cards.
  const ready = Boolean(tl.data && (dash.data || dash.error));
  const ring = useMemo<RingItem[]>(
    () =>
      ready
        ? all.slice(0, RING).map((i) => {
            const lines = i.kind === "report" ? reportLines(dash.data?.markers ?? [], i.report_id) : [];
            return { type: typeOf(i), date: fmtDate(i.date), title: i.title, lines: lines.length ? lines : i.detail ? i.detail.split(/(?<=\.) |, /).slice(0, 3).map((s) => [s]) : [] };
          })
        : [],
    [ready, all, dash.data],
  );
  const list = useMemo(() => all.map((_, i) => i).filter((i) => (!kind || typeOf(all[i]) === kind) && (!year || all[i].date.startsWith(year))), [all, kind, year]);
  const inRing = useMemo(() => list.filter((i) => i < RING), [list]);
  const sel = list.includes(picked) ? picked : (list[0] ?? 0);
  const at = list.indexOf(sel);
  const now = all[sel];
  const kinds = KINDS.filter((k) => !k.value || all.some((i) => typeOf(i) === k.value));

  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-6">
        <PageHeader
          title="Timeline"
          sub="Reports, visits and medicines, newest first."
          actions={
            <Button kind="secondary" icon="plus" onClick={() => setAdding(true)}>
              Add<span className="sr-only wide:not-sr-only">a visit or note</span>
            </Button>
          }
        />
      </div>
      {saved ? <Notice tone="good">{saved}</Notice> : null}

      {tl.error ? (
        <ErrorState message={tl.error} onRetry={tl.reload} />
      ) : !tl.data ? (
        <Loading rows={3} />
      ) : !all.length ? (
        <Empty title="Nothing here yet">Confirmed reports, visits, notes and medicines appear here, newest first.</Empty>
      ) : (
        <>
          <div className="flex flex-wrap justify-between gap-3">
            <Chips look="segment" label="Type of record" options={kinds} value={kind} onChange={setKind} />
            {years.length > 1 ? <Chips look="segment" label="Year" options={[{ value: "", label: "All years" }, ...years.map((y) => ({ value: y, label: y }))]} value={year} onChange={setYear} /> : null}
          </div>
          {!list.length ? (
            <Callout tone="tint" title="No records match both filters" action={<Button kind="secondary" className="self-start" onClick={() => { setKind(""); setYear(""); }}>Clear filters</Button>} />
          ) : (
            <>
              <div className="flex flex-col gap-4">
                {ready && inRing.length ? <RingScene items={ring} sel={Math.min(sel, RING - 1)} list={inRing} onPick={setPicked} text={`Records standing in a ring. Showing ${fmtDate(now.date)}, ${now.title}.`} /> : <div className="h-[300px] rounded-panel bg-mist wide:h-[460px]" aria-hidden />}
                <div className="flex items-center justify-between gap-3">
                  <Button kind="secondary" disabled={at <= 0} onClick={() => setPicked(list[at - 1])}>Newer</Button>
                  <p role="status" className="flex flex-col items-center text-body font-semibold wide:flex-row wide:gap-2">
                    {fmtDate(now.date)}
                    <span className="text-small text-muted">{at + 1} of {list.length}</span>
                  </p>
                  <Button kind="secondary" disabled={at >= list.length - 1} onClick={() => setPicked(list[at + 1])}>Older</Button>
                </div>
              </div>
              <ol role="list" className="ml-3 flex flex-col border-l-2 border-lavender">
                {list.map((i) => {
                  const x = all[i];
                  const on = i === sel;
                  const href = x.report_id ? `/report/?id=${x.report_id}` : x.kind === "medicine" ? "/alerts/#medicines" : null;
                  return (
                    <li key={`${x.kind}-${x.id}`} className="relative pl-5">
                      <span aria-hidden className="absolute top-3 -left-[13px] grid size-6 place-items-center rounded-full bg-ground text-primary ring-2 ring-lavender">
                        <Icon name={ICON[typeOf(x)]} size={14} />
                      </span>
                      <div className={`rounded-card ${on ? "bg-tint ring-[1.5px] ring-primary ring-inset" : ""}`}>
                        <button type="button" aria-pressed={on} onClick={() => setPicked(i)} className="grid min-h-12 w-full gap-x-4 rounded-card px-3 py-3 text-left hover:bg-tint wide:grid-cols-[116px_1fr]">
                          <span className="text-body text-muted">{fmtDate(x.date)}</span>
                          <span className="text-body font-semibold">{x.title}</span>
                          {x.detail ? <span className="text-small wide:col-start-2">{x.detail}</span> : null}
                        </button>
                        {on && href ? (
                          <Link href={href} className="ml-3 inline-flex min-h-11 items-center rounded-chip pb-1 text-small font-semibold text-primary underline-offset-4 hover:underline wide:ml-[144px]">
                            {x.report_id ? "Open this report" : "See your medicines"}
                          </Link>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </>
      )}

      {pid ? (
        <AddEvent
          pid={pid}
          open={adding}
          onClose={() => setAdding(false)}
          onSaved={(e) => {
            setAdding(false);
            setSaved(`Added “${e.title}”.`);
            tl.reload();
          }}
        />
      ) : null}
    </div>
  );
}

function AddEvent({ pid, open, onClose, onSaved }: { pid: string; open: boolean; onClose: () => void; onSaved: (e: CareEvent) => void }) {
  const [kind, setKind] = useState<CareEvent["kind"]>("visit");
  const [title, setTitle] = useState("");
  const [on, setOn] = useState(todayIso());
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <Sheet open={open} onClose={onClose} title="Add a visit or note">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (ev) => {
          ev.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            const e = await api.addEvent(pid, { kind, title: title.trim(), on, notes: notes.trim() || null });
            setTitle("");
            setNotes("");
            onSaved(e);
          } catch (e) {
            setErr(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <SelectField label="Type" value={kind} onChange={(e) => setKind(e.target.value as CareEvent["kind"])}>
          <option value="visit">Doctor visit</option>
          <option value="prescription">Prescription</option>
          <option value="note">Note</option>
        </SelectField>
        <Field label="Title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === "visit" ? "Family doctor visit" : "What happened"} />
        <Field label="Date" type="date" required max={todayIso()} value={on} onChange={(e) => setOn(e.target.value)} />
        <TextArea label="Notes (optional)" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        {err ? <Notice>{err}</Notice> : null}
        <Button type="submit" full busy={busy} disabled={!title.trim()}>
          Save
        </Button>
      </form>
    </Sheet>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, SelectField, TextArea } from "@/components/ui/Field";
import type { IconName } from "@/components/ui/Icon";
import { Empty, ErrorState, Loading } from "@/components/ui/States";
import { Chips, ListRow, Notice, PageHeader, Rows, Sheet } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { fmtDayMonth, fmtMonthYear, todayIso } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import type { CareEvent, TimelineItem } from "@/lib/types";
import { useLoad } from "@/lib/useApi";

type Filter = "all" | "report" | "visit" | "medicine" | "note";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "report", label: "Reports" },
  { value: "visit", label: "Visits" },
  { value: "medicine", label: "Medicines" },
  { value: "note", label: "Notes" },
];
const ICON: Record<TimelineItem["kind"], IconName> = { report: "file", visit: "calendar", prescription: "pill", medicine: "pill", note: "file" };

export default function TimelinePage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const tl = useLoad(pid && `tl:${pid}`, () => api.timeline(pid!));
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const items = (tl.data ?? []).filter((i) => filter === "all" || i.kind === filter || (filter === "medicine" && i.kind === "prescription"));
  const groups: { month: string; items: TimelineItem[] }[] = [];
  for (const i of items) {
    const month = fmtMonthYear(i.date);
    const g = groups[groups.length - 1];
    if (g && g.month === month) g.items.push(i);
    else groups.push({ month, items: [i] });
  }

  return (
    <div className="flex max-w-[760px] flex-col">
      <PageHeader
        title="Timeline"
        actions={
          <Button kind="secondary" icon="plus" className="max-wide:hidden" onClick={() => setAdding(true)}>
            Add a visit or note
          </Button>
        }
      />
      <Chips label="Show" options={FILTERS} value={filter} onChange={setFilter} className="pb-6" />
      {saved ? <Notice tone="good" className="mb-4">{saved}</Notice> : null}

      {tl.error ? (
        <ErrorState message={tl.error} onRetry={tl.reload} />
      ) : !tl.data ? (
        <Loading rows={3} />
      ) : !items.length ? (
        <Empty title={filter === "all" ? "Nothing here yet" : "Nothing of this type yet"}>Confirmed reports, visits, notes and medicines appear here, newest first.</Empty>
      ) : (
        <div className="flex flex-col gap-6 stagger">
          {groups.map((g) => (
            <section key={g.month} aria-label={g.month}>
              <h2 className="text-h2">{g.month}</h2>
              <Rows>
                {g.items.map((i) => (
                  <ListRow
                    key={`${i.kind}-${i.id}`}
                    icon={ICON[i.kind]}
                    title={i.title}
                    sub={[fmtDayMonth(i.date), i.detail].filter(Boolean).join(", ")}
                    href={i.report_id ? `/report/?id=${i.report_id}` : i.kind === "medicine" ? "/alerts/#medicines" : undefined}
                  />
                ))}
              </Rows>
            </section>
          ))}
        </div>
      )}

      <Button kind="secondary" full className="mt-6 wide:hidden" icon="plus" onClick={() => setAdding(true)}>
        Add a visit or note
      </Button>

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

"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { MarkerRow } from "@/components/health/MarkerRow";
import { StatusLabel } from "@/components/health/StatusLabel";
import { BodyScene } from "@/components/three/Scenes";
import { Chips, ListRow, PageHeader, Rows, Section } from "@/components/ui";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Callout, ForPerson } from "@/components/ui/Panels";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { api } from "@/lib/api";
import { care } from "@/lib/care";
import { STATUS_WORDS } from "@/lib/format";
import { bodyRow, rowNote, summary3, worstFirst } from "@/lib/insight";
import { useProfile } from "@/lib/profile";
import type { MarkerSummary } from "@/lib/types";
import { useLoad } from "@/lib/useApi";

type Only = "" | "flag" | "in";
const ONLY: { value: Only; label: string }[] = [
  { value: "", label: "Any" },
  { value: "flag", label: "Needs attention" },
  { value: "in", label: "In range" },
];
/** The stack has room for four areas with two pins each. */
const LAYERS = 4;
const PINS = 2;

const TWO_COLUMNS = "(min-width: 1080px)";
function onColumns(cb: () => void) {
  const m = matchMedia(TWO_COLUMNS);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}

/** Each area goes to the shorter column, so both end near the same place. The first areas stay at the top. */
function balance(areas: string[], rows: (area: string) => number): string[][] {
  const columns: string[][] = [[], []];
  const height = [0, 0];
  for (const a of areas) {
    const c = height[1] < height[0] ? 1 : 0;
    columns[c].push(a);
    height[c] += rows(a) + 0.5; // the heading and gap are about half a row
  }
  return columns;
}

/** Results (Figma 16:358 and MyCareOS v2 Home): the three-part summary, the figure as a menu, and results by area. The only full list; reports are on Timeline. */
export default function ResultsPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const reports = useLoad(pid && `reports:${pid}`, () => api.listReports(pid!));
  const latest = reports.data?.find((r) => r.status === "confirmed");
  const explained = useLoad(pid && latest ? `explained:${pid}:${latest.id}` : null, () => care.explained(pid!, latest!.id));
  const [area, setArea] = useState("");
  const [only, setOnly] = useState<Only>("");
  const twoColumns = useSyncExternalStore(onColumns, () => matchMedia(TWO_COLUMNS).matches, () => false);

  // Areas in the order of their worst result, so what needs attention is always at the top.
  const markers = useMemo(() => worstFirst(dash.data?.markers ?? []), [dash.data]);
  const areas = useMemo(() => Array.from(new Set(markers.map((m) => m.area))), [markers]);
  const layers = useMemo(() => areas.slice(0, LAYERS), [areas]);
  const pins = useMemo(() => layers.flatMap((a) => markers.filter((m) => m.area === a).slice(0, PINS).map(bodyRow)), [layers, markers]);

  // With nothing to show yet, the page body has the "Add a report" button instead.
  const header = (
    <PageHeader
      title="Results"
      sub={pid ? <ForPerson /> : undefined}
      actions={
        !pid || (dash.data && !markers.length) ? null : (
          <ButtonLink kind="secondary" href="/upload/">
            <span>
              Add<span className="sr-only wide:not-sr-only"> a report</span>
            </span>
          </ButtonLink>
        )
      }
    />
  );
  if (!pid) return <>{header}<NoResults noPerson /></>;
  if (dash.error && !dash.data) return <>{header}<ErrorState message={dash.error} onRetry={dash.reload} /></>;
  if (!dash.data) return <>{header}<Loading /></>;

  const flagged = new Set(markers.filter((m) => m.latest.status !== "in_range").map((m) => m.name));
  const notices = explained.data?.repeat_notices ?? [];
  // The test people are most likely to repeat is one that needs attention.
  const repeat = notices.find((n) => [...flagged].some((name) => n.text.includes(name))) ?? notices[0];
  const waiting = reports.data?.filter((r) => r.status === "needs_review") ?? [];
  const fits = (m: MarkerSummary) => (!area || m.area === area) && (!only || (only === "in") === (m.latest.status === "in_range"));
  const shown = markers.filter(fits);
  const shownAreas = areas.filter((a) => shown.some((m) => m.area === a));
  const split = twoColumns && shownAreas.length > 1;

  return (
    <div className="flex flex-col gap-6 wide:gap-8">
      <div className="-mb-6 wide:-mb-8">{header}</div>
      {waiting.length ? (
        <Callout tone="warn" title="A report is waiting for you" action={<ButtonLink kind="secondary" href={`/upload/check/?id=${waiting[0].id}`} className="self-start">Check the values</ButtonLink>}>
          Nothing from it is in your results until you check it.
        </Callout>
      ) : null}
      {!markers.length ? (
        <NoResults />
      ) : (
        <>
          <Summary markers={markers} />

          <div className="flex flex-col gap-3">
            <BodyScene
              names={layers}
              rows={pins}
              area={area}
              only={only}
              onPick={(a) => setArea((x) => (x === a ? "" : a))}
              text={`A figure linked to ${layers.length} glass layers, one for each body area: ${layers.join(", ")}. Pins show where results sit on their range. The buttons below choose an area.`}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Chips label="Body area" value={area} onChange={setArea} options={[{ value: "", label: "All areas" }, ...areas.map((a) => ({ value: a, label: a }))]} />
              <Chips look="segment" label="Status" value={only} onChange={setOnly} options={ONLY} />
            </div>
            <p className="text-small text-muted">
              The figure is a menu. It doesn&rsquo;t show where a problem is.{areas.length > layers.length ? ` It has room for ${layers.length} areas; the list below has every result.` : ""}
            </p>
            <p role="status" className="sr-only">
              Showing {shown.length} of {markers.length} results
            </p>
          </div>

          {shown.length ? (
            <div className="flex gap-x-12">
              {(split ? balance(shownAreas, (a) => shown.filter((m) => m.area === a).length) : [shownAreas]).map((column, c) => (
                <div key={c} className="flex min-w-0 flex-1 flex-col gap-8">
                  {column.map((a) => (
                    <Section key={a} title={a} id={`area-${a.replace(/\W+/g, "-")}`}>
                      <ul className={twoColumns && !split ? "grid grid-cols-2 gap-x-12" : "flex flex-col"}>
                        {shown.filter((m) => m.area === a).map((m) => (
                          <li key={m.code} className="border-b border-line">
                            <MarkerRow code={m.code} name={m.name} area={m.area} value={m.latest.value} unit={m.latest.unit} low={m.latest.ref_low} high={m.latest.ref_high} status={m.latest.status} note={rowNote(m)} history={m.history} href={`/result/?code=${m.code}`} />
                          </li>
                        ))}
                      </ul>
                    </Section>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <Callout tone="tint" title="No results match both filters" action={<Button kind="secondary" className="self-start" onClick={() => { setArea(""); setOnly(""); }}>Clear filters</Button>} />
          )}
        </>
      )}
      {repeat && markers.length ? <Callout tone="tint" title={repeat.title ?? "Save a repeat test"}>{repeat.text}</Callout> : null}
      {markers.length ? (
        <Rows>
          <ListRow icon="trends" title="Trends" sub="One test over time, or two reports compared" href="/trends/" />
          <ListRow icon="file" title="All reports" sub="With visits and notes, by date" href="/timeline/" />
        </Rows>
      ) : null}
    </div>
  );
}

function Summary({ markers }: { markers: MarkerSummary[] }) {
  const s = summary3(markers);
  const part = "flex flex-col items-start gap-2";
  return (
    <section aria-label="Summary" className="grid gap-x-9 gap-y-7 rounded-panel bg-lavender p-5 min-[1080px]:grid-cols-[1.25fr_1fr_1fr] wide:p-8">
      <div className={part}>
        <h2 className="text-small">What needs attention?</h2>
        <p className="text-h1 font-bold text-balance wide:text-h1-lg wide:font-bold">{s.attention.title}</p>
        <p className="text-body">{s.attention.text}</p>
        <StatusLabel status={s.attention.status} label={s.attention.status === "in_range" ? "All in range" : STATUS_WORDS[s.attention.status]} />
      </div>
      <div className={part}>
        <h2 className="text-small">What changed?</h2>
        <p className="text-value font-bold text-balance">{s.changed.title}</p>
        <p className="text-body">{s.changed.text}</p>
        {s.changed.marker ? <StatusLabel status={s.changed.marker.latest.status} /> : null}
      </div>
      <div className={part}>
        <h2 className="text-small">What should I do next?</h2>
        <p className="text-value font-bold text-balance">{s.next.title}</p>
        <p className="text-body">{s.next.text}</p>
        {s.next.share ? <ButtonLink href="/share/" className="mt-1">Share with a doctor</ButtonLink> : null}
      </div>
    </section>
  );
}

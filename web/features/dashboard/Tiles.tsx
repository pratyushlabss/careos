"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Donut } from "@/components/health/Donut";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { S } from "@/lib/care";
import { fmtMonthShort } from "@/lib/format";
import type { MarkerSummary, Medicine, Status } from "@/lib/types";
import { sincePrevious, type NextStep } from "./data";

type Look = "shell" | "tint" | "warn" | "good";
const LOOK: Record<Look, { box: string; quiet: string }> = {
  shell: { box: "bg-shell text-shell-ink", quiet: "text-shell-soft" },
  tint: { box: "bg-tint", quiet: "text-muted" },
  warn: { box: "bg-warn-tint", quiet: "text-warn" },
  good: { box: "bg-good-tint", quiet: "text-good" },
};
const LINK = "inline-flex min-h-11 items-center text-left font-semibold underline underline-offset-4";
const ON: Record<"shell" | "ground", string> = { shell: "text-shell-ink", ground: "text-primary hover:text-primary-deep" };

/** Today's columns from 1280 px (v2 `.tiles`). The lists below use the same ones, so left edges line up. */
export const COLUMNS = "gap-3 min-[1280px]:grid-cols-[1.25fr_1fr_1fr_1.1fr]";

/** Four in a row from 1280 px, two by two below. On phones the first and last take the full width. */
export function Tiles({ children }: { children: ReactNode }) {
  return (
    <section aria-label="At a glance" className={`grid grid-cols-2 ${COLUMNS}`}>
      {children}
    </section>
  );
}

/**
 * One tile on four shared rows (subgrid): heading, figure, words, link. Tiles side by side have the same
 * height and their parts line up. The rows keep their size while a tile loads, so nothing jumps.
 */
function Tile({ title, look = "tint", full, children, link }: { title: string; look?: Look; full?: boolean; children: ReactNode; link?: ReactNode }) {
  return (
    <section className={`row-span-4 grid min-w-0 grid-rows-subgrid gap-y-1.5 rounded-panel p-4 pb-1.5 text-small wide:px-[18px] wide:pt-[18px] ${LOOK[look].box} ${full ? "col-span-2 min-[480px]:col-span-1" : ""}`}>
      <h2 className={`truncate text-small ${LOOK[look].quiet}`}>{title}</h2>
      {children}
      <div className="flex min-h-11 items-end">{link}</div>
    </section>
  );
}

/** Content that needs the figure and words rows together. */
const Both = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div className={`row-span-2 min-h-24 min-w-0 ${className}`}>{children}</div>;

/** The words under a figure: two lines, or three on phones, are always reserved. */
const Words = ({ children }: { children?: ReactNode }) => <div className="min-h-[60px] text-balance min-[480px]:min-h-[42px]">{children}</div>;

/** What a tile needs from a request: its data, or why it is not here yet. */
export interface Source<T> {
  data: T | null;
  error: string | null;
  reload: () => void;
}

const Retry = ({ source, on = "ground" }: { source: Source<unknown>; on?: "shell" | "ground" }) =>
  source.error ? (
    <button type="button" onClick={source.reload} className={`${LINK} ${ON[on]}`}>
      Try again
    </button>
  ) : null;

/** A tile whose data is not here yet, or could not be loaded, so one slow request never hides the others. */
function PendingTile({ title, source, look = "tint", full }: { title: string; source: Source<unknown>; look?: "shell" | "tint"; full?: boolean }) {
  const bar = look === "shell" ? "bg-shell-soft/30" : "bg-line";
  return (
    <Tile title={title} look={look} full={full} link={<Retry source={source} on={look === "shell" ? "shell" : "ground"} />}>
      {source.error ? (
        <Both>
          <p role="alert" className="flex items-start gap-1.5">
            <Icon name="out-of-range" size={20} />
            We could not load this.
          </p>
        </Both>
      ) : (
        <Both className="flex animate-shimmer flex-col gap-3 pt-1">
          <span className="sr-only">Loading</span>
          <span className={`h-9 w-20 max-w-full rounded-chip ${bar}`} aria-hidden />
          <span className={`h-4 w-full rounded-chip ${bar}`} aria-hidden />
        </Both>
      )}
    </Tile>
  );
}

/** All four tiles before anything has loaded. */
export function LoadingTiles() {
  const source = { data: null, error: null, reload: () => {} };
  return (
    <Tiles>
      <PendingTile title="Results in range" source={source} look="shell" full />
      <PendingTile title="Since the last report" source={source} />
      <PendingTile title="This week" source={source} />
      <PendingTile title="Next step" source={source} full />
    </Tiles>
  );
}

function Figure({ value, unit }: { value: number; unit: string }) {
  return (
    <p className="text-figure whitespace-nowrap tabular-nums">
      {value}{" "}
      <span className="-ml-1 text-small font-semibold tracking-normal wide:text-body">{unit}</span>
    </p>
  );
}

const COUNTS: { status: Status; icon: IconName; words: string; stroke: string; colour: string }[] = [
  { status: "out_of_range", icon: "out-of-range", words: "out of range", stroke: "stroke-shell-bad", colour: "text-shell-bad" },
  { status: "borderline", icon: "alert", words: "borderline", stroke: "stroke-shell-warn", colour: "text-shell-warn" },
  { status: "in_range", icon: "check", words: "in range", stroke: "stroke-shell-good", colour: "text-shell-good" },
];

export function RangeTile({ source }: { source: Source<{ markers: MarkerSummary[] }> }) {
  const markers = source.data?.markers;
  if (!markers) return <PendingTile title="Results in range" source={source} look="shell" full />;
  const counts = COUNTS.map((c) => ({ ...c, n: markers.filter((m) => m.latest.status === c.status).length }));
  const good = counts[2].n;
  return (
    <Tile title="Results in range" look="shell" full link={markers.length ? <Link href="/results/" className={`${LINK} ${ON.shell}`}>See all results</Link> : null}>
      {markers.length ? (
        <Both className="flex items-center gap-x-3.5">
          <Donut parts={[...counts].reverse().map((c) => ({ value: c.n, stroke: c.stroke }))} text={`${good}/${markers.length}`} label={`${good} of ${markers.length} results in range`} className="min-[1280px]:max-[1400px]:size-20" />
          <ul className="flex flex-col gap-1.5">
            {counts.filter((c) => c.n).map((c) => (
              <li key={c.status} className="flex items-center gap-1.5 whitespace-nowrap">
                <Icon name={c.icon} size={18} className={c.colour} />
                {c.n} {c.words}
              </li>
            ))}
          </ul>
        </Both>
      ) : (
        <Both>No results yet. Add a report to see them here.</Both>
      )}
    </Tile>
  );
}

export function SinceTile({ source }: { source: Source<{ markers: MarkerSummary[] }> }) {
  if (!source.data) return <PendingTile title="Since the last report" source={source} />;
  const s = sincePrevious(source.data.markers);
  if (!s) return <Tile title="Since the last report"><Both>Changes show here once the same test is in two reports.</Both></Tile>;
  return (
    <Tile title={`Since ${fmtMonthShort(s.since)}`} link={<Link href="/trends/#compare" className={`${LINK} ${ON.ground}`}>Compare reports</Link>}>
      <Figure value={s.closer} unit={`of ${s.total}`} />
      <Words>{s.total === 1 ? "test" : "tests"} moved closer to a limit, or further past it</Words>
    </Tile>
  );
}

/**
 * Days taken of the last 7. Doses are ticked in the task list on the same page, so there is no button here.
 * The API gives the count, not which days, so the marks are filled from the left.
 */
export function MedicineTile({ medicine: m }: { medicine: Medicine }) {
  const { taken, expected } = m.adherence_7d;
  const days = expected === 1 ? "day" : "days";
  return (
    <Tile title={m.name} link={<Link href="/alerts/#medicines" className={`${LINK} ${ON.ground}`}>All medicines</Link>}>
      <Figure value={taken} unit={`of ${expected} ${days}`} />
      <Words>
        <div role="img" aria-label={`Taken on ${taken} of the last ${expected} ${days}`} className="flex flex-wrap gap-0.5 pt-0.5 min-[480px]:gap-[3px]">
          {Array.from({ length: expected }, (_, i) => (
            <span key={i} className={`grid size-4 place-items-center rounded-full min-[480px]:size-5 ${i < taken ? "bg-primary text-ground" : "border-2 border-muted"}`}>
              {i < taken ? <Icon name="check" size={12} /> : <span className="h-0.5 w-1.5 rounded-full bg-muted" />}
            </span>
          ))}
        </div>
      </Words>
    </Tile>
  );
}

/** Shown in place of the medicine when there is no daily one. */
export function MovementTile({ source }: { source: Source<S["ActivityOut"]> }) {
  const a = source.data;
  if (!a) return <PendingTile title="Movement this week" source={source} />;
  return (
    <Tile title="Movement this week" link={<Link href="/workout/" className={`${LINK} ${ON.ground}`}>Open workouts</Link>}>
      <Figure value={a.counted_minutes} unit={`of ${a.target_minutes} min`} />
      <Words>
        Strength on {a.strength_days} of {a.strength_target} days
      </Words>
    </Tile>
  );
}

/** For children: the weekly movement target above is for adults. */
export function NoMedicineTile() {
  return (
    <Tile title="Medicines" link={<Link href="/alerts/#medicines" className={`${LINK} ${ON.ground}`}>Add a medicine</Link>}>
      <Both>No daily medicine added.</Both>
    </Tile>
  );
}

/** Holds the third place while the medicine list loads or if it fails. */
export function MedicinePending({ source }: { source: Source<unknown> }) {
  return <PendingTile title="Medicines" source={source} />;
}

const STEP_ICON: Record<NextStep["tone"], IconName> = { warn: "alert", tint: "calendar", good: "check" };

export function NextStepTile({ step: n, source }: { step: NextStep | null; source: Source<unknown> }) {
  if (!n) return <PendingTile title="Next step" source={source} full />;
  return (
    <Tile title="Next step" look={n.tone} full link={n.href ? <Link href={n.href} className={`${LINK} ${ON.ground}`}>{n.link}</Link> : null}>
      <Both className="flex flex-col gap-1.5 pt-1">
        <p className="text-h2 font-bold text-balance break-words">{n.title}</p>
        <p className={`flex items-start gap-1.5 ${LOOK[n.tone].quiet}`}>
          <Icon name={STEP_ICON[n.tone]} size={18} className="mt-px" />
          {n.text}
        </p>
      </Both>
    </Tile>
  );
}

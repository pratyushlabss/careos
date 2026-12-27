"use client";

import { useEffect, useRef } from "react";
import type { HeroTubes as Hero } from "@/lib/three/v2/tubes";
import { useScene3D } from "./Scene3D";

export interface HeroTest {
  values: number[];
  limit: number;
  min: number;
  max: number;
  cap: "purple" | "gold" | "grey";
}

const TAG = {
  in: "text-ink hover:bg-ground",
  bo: "bg-warn text-ground",
  out: "bg-bad text-ground",
};
const WORD = { in: "in range", bo: "borderline", out: "out of range" };

/**
 * The rack of tubes at the top of the marketing page (MyCareOS v2). The four values are real buttons
 * that the scene keeps above its tubes; without 3D the same buttons carry flat tubes.
 */
export function HeroTubes({ test, dates, show, full, status, limitText, view, focus, onPick }: {
  test: HeroTest;
  dates: string[];
  /** Short text on the tag, and the full value for screen readers. */
  show: (v: number) => string;
  full: (v: number) => string;
  status: (v: number) => "in" | "bo" | "out";
  limitText: string;
  view: number;
  focus: number | null;
  onPick: (i: number) => void;
}) {
  const tags = useRef<(HTMLButtonElement | null)[]>([]);
  const limitTag = useRef<HTMLSpanElement>(null);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  });
  const { hostRef, handle, status: state } = useScene3D<Hero>(
    async (el, env) => {
      const { create } = await import("@/lib/three/v2/tubes");
      return create(el, { dates, tags: tags.current.filter((t) => t !== null), limitTag: limitTag.current!, background: env.colour("--color-lavender", "#d8c7f1"), reduced: env.reduced, onPick: (i) => pick.current(i) });
    },
    { onTheme: () => false },
  );
  useEffect(() => handle?.set(test), [handle, test]);
  useEffect(() => handle?.view(view), [handle, view]);
  useEffect(() => handle?.focus(focus), [handle, focus]);

  const flat = state === "flat";
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - test.min) / (test.max - test.min)) * 100));
  return (
    <>
      {flat ? null : (
        <div
          ref={hostRef}
          role="group"
          tabIndex={0}
          aria-label="3D blood tubes. Use the left and right arrow keys to turn them."
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            handle?.turn(e.key === "ArrowLeft" ? -0.3 : 0.3);
          }}
          className="absolute inset-0 cursor-grab touch-pan-y select-none focus-visible:-outline-offset-4 active:cursor-grabbing"
        />
      )}
      <div className={flat ? "absolute inset-x-5 top-6 flex h-[38%] items-end gap-[4%] wide:inset-x-auto wide:top-auto wide:right-[5vw] wide:bottom-[20%] wide:h-[58%] wide:w-[min(520px,48vw)]" : `pointer-events-none absolute inset-0 overflow-hidden ${state === "ready" ? "" : "invisible"}`}>
        {test.values.map((v, i) => {
          const s = status(v);
          return (
            <button
              key={dates[i]}
              ref={(el) => {
                tags.current[i] = el;
              }}
              type="button"
              aria-pressed={focus === i}
              aria-label={`${dates[i]}: ${full(v)}, ${WORD[s]}. Look closer`}
              onClick={() => onPick(i)}
              className={
                flat
                  ? "flex h-full flex-1 flex-col items-center justify-end gap-1.5 rounded-chip text-small"
                  : `pointer-events-auto absolute top-0 left-0 z-10 min-h-11 min-w-11 rounded-chip px-2.5 py-1.5 text-h2 font-bold whitespace-nowrap tabular-nums wide:text-value ${TAG[s]} aria-pressed:outline-3 aria-pressed:outline-offset-2 aria-pressed:outline-ink`
              }
            >
              {flat ? (
                <>
                  <span className={`rounded-chip px-2 py-0.5 text-h2 font-bold ${TAG[s]}`}>{show(v)}</span>
                  <span className="relative flex h-[76%] w-full max-w-16 items-end overflow-hidden rounded-b-full border-2 border-t-[18px] border-primary-deep bg-ground">
                    <span className="w-full bg-bad" style={{ height: `${pct(v)}%` }} />
                    <span className="absolute inset-x-0 h-1.5 bg-good-zone" style={{ bottom: `${pct(test.limit)}%` }} />
                  </span>
                  <span>{dates[i]}</span>
                </>
              ) : (
                show(v)
              )}
            </button>
          );
        })}
        <span ref={limitTag} aria-hidden className={flat ? "hidden" : "absolute top-0 left-0 rounded-chip bg-good px-2 py-1 text-small font-semibold whitespace-nowrap text-ground transition-opacity"}>
          {limitText}
        </span>
      </div>
    </>
  );
}

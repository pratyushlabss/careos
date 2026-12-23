"use client";

import { useEffect, useMemo, useRef } from "react";
import type { TubeMarker, TubesHandle } from "@/lib/three/tubes";
import { TubeRack } from "./TubeRack";
import { Scene3DFrame, useScene3D } from "./Scene3D";

export interface TubeRack3DProps {
  /** Oldest first, "Mon YYYY" dates. The 3D rack always has 4 tubes, so it is used only with exactly 4
   *  (the last 4 are taken if more are given); with fewer the flat rack is shown.
   *  Optional when `marker` and `dates` are given. */
  tubes?: { value: number; date: string }[];
  /** The exact object tubes.js set() takes (as in docs/prototype/app.js). Overrides limit, limitLabel,
   *  min, max, status and the tag text. Use with `dates`. */
  marker?: TubeMarker;
  /** Label texts for the 4 tubes, "Mon YYYY". Used with `marker` (or instead of tubes[].date). */
  dates?: string[];
  limit?: number;
  /** e.g. "Normal up to 5.6%". */
  limitLabel?: string;
  unit?: string;
  decimals?: number;
  cap?: "purple" | "gold" | "grey";
  /** "above": over the limit is out of range. "below": under it is. Used for the default status and the flat rack. */
  flag?: "above" | "below";
  /** Scale for liquid height. Default: worked out from the values and the limit. */
  min?: number;
  max?: number;
  /** Tag colour per value: "in" plain, "bo" amber, "out" red. Default: past the limit is "out". */
  status?: (v: number) => "in" | "bo" | "out";
  /** CSS colour for the scene; defaults to the --color-lavender token (follows light and dark). */
  background?: string;
  /** Drag and arrow keys to turn. Default true. */
  interactive?: boolean;
  /** Camera, continuous 0..2 (0 overview, 1 straight on, 2 turned), e.g. driven by scroll. Default 0. */
  view?: number;
  className?: string;
}

const fmt = (v: number, d: number) => v.toFixed(d);

/** Scoped styles for the value tags that tubes.js adds to its container. */
const TAG_CSS = `
.mc-rack3d{touch-action:pan-y;cursor:grab;user-select:none}
.mc-rack3d.held{cursor:grabbing}
.mc-rack3d .tag{position:absolute;left:0;top:0;z-index:2;font-weight:700;font-size:clamp(16px,2vw,24px);line-height:1.1;white-space:nowrap;pointer-events:none;padding:4px 8px;border-radius:8px;color:var(--color-ink);font-variant-numeric:tabular-nums}
.mc-rack3d .tag[data-status=out]{background:var(--color-bad);color:var(--color-ground)}
.mc-rack3d .tag[data-status=bo]{background:var(--color-warn);color:var(--color-ground)}
.mc-rack3d .tag.limit{font-size:15px;font-weight:600;background:var(--color-good);color:var(--color-ground);transition:opacity .25s}
`;

const WORDS = { in: "in range", bo: "borderline", out: "out of range" } as const;

export function TubeRack3D({
  tubes = [],
  marker: markerProp,
  dates: datesProp,
  limit: limitProp,
  limitLabel: limitLabelProp,
  unit = "",
  decimals = 1,
  cap = "purple",
  flag = "above",
  min: minProp,
  max: maxProp,
  status: statusProp,
  background,
  interactive = true,
  view = 0,
  className = "",
}: TubeRack3DProps) {
  // One resolved list of {value, date}, from marker + dates or from tubes.
  const four = (
    markerProp
      ? markerProp.values.map((value, i) => ({ value, date: datesProp?.[i] ?? tubes[i]?.date ?? "" }))
      : tubes.map((t, i) => ({ value: t.value, date: datesProp?.[i] ?? t.date }))
  ).slice(-4);
  const limit = markerProp?.limit ?? limitProp ?? NaN;
  const limitLabel = markerProp?.limitText ?? limitLabelProp ?? (Number.isFinite(limit) ? `Normal ${flag === "below" ? "from" : "up to"} ${limit}${unit.trim()}` : "");
  const usable = four.length === 4 && four.every((t) => Number.isFinite(t.value)) && Number.isFinite(limit);
  const dates = four.map((t) => t.date);
  const datesKey = dates.join("|");
  const fourKey = JSON.stringify(four);
  const defaultStatus = (v: number): "in" | "bo" | "out" => ((flag === "below" ? v < limit : v > limit) ? "out" : "in");
  const statusOf = markerProp?.status ?? statusProp ?? defaultStatus;
  const showOf = markerProp?.show ?? ((v: number) => `${fmt(v, decimals)}${unit.trim() === "%" ? "%" : ""}`);

  const statusRef = useRef(statusOf);
  const showRef = useRef(showOf);
  useEffect(() => {
    statusRef.current = statusOf;
    showRef.current = showOf;
  });

  const marker = useMemo<TubeMarker | null>(() => {
    if (!usable) return null;
    if (markerProp) return markerProp;
    const values = four.map((t) => t.value);
    const lo = Math.min(...values, limit);
    const hi = Math.max(...values, limit);
    const span = hi - lo || Math.abs(hi) * 0.1 || 1;
    return {
      values,
      show: (v: number) => showRef.current(v),
      limit,
      min: minProp ?? lo - span * 0.6,
      max: maxProp ?? hi + span * 0.35,
      cap,
      limitText: limitLabel,
      status: (v: number) => statusRef.current(v),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usable, markerProp, fourKey, limit, limitLabel, minProp, maxProp, cap, statusProp, decimals, unit, flag]);

  const { hostRef, handle, status } = useScene3D<TubesHandle>(
    async (el, env) => {
      const { createTubes } = await import("@/lib/three/tubes");
      return createTubes(el, { dates, reduced: env.reduced, background: background ?? env.colour("--color-lavender", "#d8c7f1") });
    },
    {
      enabled: usable,
      // tubes.js paints the date labels once, so new dates rebuild the scene.
      rebuildKey: datesKey,
      // tubes.js has no way to change its background, so a theme change rebuilds it (rare and cheap enough).
      onTheme: () => (background ? undefined : false),
    },
  );

  useEffect(() => {
    if (handle && marker) handle.set(marker);
  }, [handle, marker]);
  useEffect(() => {
    handle?.view(view);
  }, [handle, view]);

  const valueText = (v: number) => `${fmt(v, decimals)}${unit}`;
  const summary = `${limitLabel}. ${four.map((t) => `${t.date}: ${valueText(t.value)}, ${WORDS[statusOf(t.value)]}`).join("; ")}.`;
  const text = (
    <>
      <p>Results, oldest first. {limitLabel}.</p>
      <ul>
        {four.map((t, i) => (
          <li key={`${t.date}-${i}`}>
            {t.date}: {valueText(t.value)}, {WORDS[statusOf(t.value)]}
          </li>
        ))}
      </ul>
    </>
  );

  const flat = (
    <TubeRack
      tubes={four.map((t) => {
        const [month, year = ""] = t.date.split(" ");
        return { value: t.value, month, year };
      })}
      limit={limit}
      unit={unit}
      yaw={0.35}
      decimals={decimals}
      title={summary}
      flag={flag}
      className="h-full [&>svg]:h-full! [&>svg]:w-full!"
    />
  );

  return (
    <>
      <style>{TAG_CSS}</style>
      <Scene3DFrame
        hostRef={hostRef}
        status={status}
        flat={flat}
        text={text}
        label={`3D blood tubes. ${summary} Use the left and right arrow keys to turn them.`}
        onKeyTurn={interactive ? (d) => handle?.turn(d * 0.3) : undefined}
        className={`min-h-[360px] ${className}`}
        style={{ background: background ?? "var(--color-lavender)" }}
        hostClassName={`mc-rack3d ${interactive ? "" : "pointer-events-none"}`}
      />
    </>
  );
}

"use client";

import { useEffect } from "react";
import type { ScorePart, ScoreScene as Score } from "@/lib/three/v2/score";
import { Scene3DFrame, useScene3D } from "./Scene3D";

const FILL = ["bg-primary-deep", "bg-primary", "bg-cap-gold", "bg-cap-grey"];
const REBUILD = () => false;

/**
 * The risk score as blocks stacked in a glass column out of 100, with rings at 30 and 60. The points
 * are also in `text` for screen readers. `parts` must keep its identity between renders (useMemo).
 */
export function ScoreScene({ parts, text, className = "" }: { parts: ScorePart[]; text: string; className?: string }) {
  const { hostRef, handle, status } = useScene3D<Score>(
    async (el, env) => {
      const { create } = await import("@/lib/three/v2/score");
      return create(el, { background: env.colour("--color-mist", "#e6dbf6"), reduced: env.reduced });
    },
    { onTheme: REBUILD },
  );
  useEffect(() => handle?.set({ parts }), [handle, parts]);
  return (
    <Scene3DFrame
      hostRef={hostRef}
      status={status}
      text={<p>{text}</p>}
      className={`overflow-hidden rounded-panel bg-mist select-none ${className}`}
      hostClassName="touch-pan-y"
      flat={<FlatScore parts={parts} />}
    />
  );
}

/** The same score as one bar from 0 to 100. */
function FlatScore({ parts }: { parts: ScorePart[] }) {
  return (
    <div className="absolute inset-0 grid place-items-center p-5">
      <div className="flex w-full max-w-[420px] flex-col gap-2 text-small">
        <div className="relative h-14 overflow-hidden rounded-card bg-ground">
          <div className="flex h-full">
            {parts.map((p, i) => (p.points ? <span key={p.name} className={`border-r-2 border-ground ${FILL[i]}`} style={{ width: `${p.points}%` }} /> : null))}
          </div>
          <span className="absolute inset-y-0 left-[30%] w-0.5 bg-warn" />
          <span className="absolute inset-y-0 left-[60%] w-0.5 bg-bad" />
        </div>
        <div className="relative h-10 leading-5">
          <span className="absolute left-0">0</span>
          <span className="absolute left-[30%] -translate-x-1/2 text-center font-semibold">30<br />Moderate</span>
          <span className="absolute left-[60%] -translate-x-1/2 text-center font-semibold">60<br />High</span>
          <span className="absolute right-0">100</span>
        </div>
        <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
          {parts.map((p, i) => (
            <li key={p.name} className="flex items-center gap-2">
              <span className={`size-3 rounded-full ${FILL[i]}`} />
              {p.name} {p.points}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

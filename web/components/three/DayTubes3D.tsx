"use client";

import { useEffect, useMemo } from "react";
import { DayTubeWeek, dayTubeLabel } from "@/components/health/DayTube";
import type { DayTubeDay, DayTubesHandle } from "@/lib/three/dayTubes";
import { Scene3DFrame, useScene3D } from "./Scene3D";

export interface DayTubes3DDay {
  /** Short day name: Mon, Tue ... */
  label: string;
  /** 4, or 3 when no medicine is due that day. */
  steps: 3 | 4;
  filled: number;
  current?: boolean;
}

const LABEL_CSS = `
.mc-daytubes .daylabel{position:absolute;left:0;top:0;z-index:2;pointer-events:none;font-size:14px;line-height:1;color:var(--color-ink);white-space:nowrap}
.mc-daytubes .daylabel[data-current=true]{font-weight:600}
`;

/**
 * The week of day tubes for desktop Today. Shows logging, not health. 3D when allowed, otherwise the
 * flat DayTubeWeek. Phones should use DayTubeWeek directly (battery); this component does not check width.
 */
export function DayTubes3D({ days, className = "" }: { days: DayTubes3DDay[]; className?: string }) {
  const key = JSON.stringify(days);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo<DayTubeDay[]>(() => days.map((d) => ({ ...d })), [key]);
  const colours = () => {
    const cs = getComputedStyle(document.documentElement);
    return [cs.getPropertyValue("--color-lavender").trim() || "#d8c7f1", cs.getPropertyValue("--color-ground").trim() || "#ffffff"];
  };
  const { hostRef, handle, status } = useScene3D<DayTubesHandle>(
    async (el, env) => {
      const { createDayTubes } = await import("@/lib/three/dayTubes");
      return createDayTubes(el, {
        days: list,
        reduced: env.reduced,
        background: env.colour("--color-lavender", "#d8c7f1"),
        card: env.colour("--color-ground", "#ffffff"),
      });
    },
    {
      onTheme: (h) => {
        const [bg, card] = colours();
        h.setColours(bg, card);
      },
    },
  );

  useEffect(() => {
    handle?.set(list);
  }, [handle, list]);

  return (
    <>
      <style>{LABEL_CSS}</style>
      <Scene3DFrame
        hostRef={hostRef}
        status={status}
        flat={
          <DayTubeWeek
            days={days.map((d) => ({ day: d.label, filled: d.filled, steps: d.steps, current: d.current }))}
          />
        }
        text={
          <ul>
            {days.map((d) => (
              <li key={d.label}>
                {dayTubeLabel(d.label, d.filled, d.steps)}
                {d.current ? ", today" : ""}
              </li>
            ))}
          </ul>
        }
        className={`min-h-[132px] ${className}`}
        hostClassName="mc-daytubes"
      />
    </>
  );
}

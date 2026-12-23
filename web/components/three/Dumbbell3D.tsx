"use client";

import { useEffect } from "react";
import type { DumbbellHandle } from "@/lib/three/dumbbell";
import { platesFor } from "@/lib/three/plates";
import { Scene3DFrame, useScene3D } from "./Scene3D";

const fmtKg = (kg: number) => `${Number.isInteger(kg) ? kg : kg.toFixed(1)} kg`;

/** Flat dumbbell, side on, drawn with token fills. Same plate rule as the 3D one. */
export function DumbbellFlat({ weightKg, className = "" }: { weightKg: number; className?: string }) {
  const S = 40; // px per scene unit
  const plates = platesFor(weightKg);
  const grip = 0.85;
  const stack = plates.reduce((s, p) => s + p[2] + 0.01, 0);
  const sleeve = Math.max(0.55, stack + 0.3);
  const half = (grip + 0.05 + sleeve) * S;
  const bars: React.ReactNode[] = [];
  for (const s of [-1, 1]) {
    let x = (grip + 0.1) * S;
    bars.push(<rect key={`c${s}`} x={s > 0 ? grip * S : -(grip + 0.1) * S} y={-12} width={0.1 * S} height={24} rx={2} className="fill-muted" />);
    plates.forEach(([, r, t], i) => {
      const w = t * S;
      const h = r * 2 * S;
      bars.push(
        <rect key={`p${s}${i}`} x={s > 0 ? x : -x - w} y={-h / 2} width={w} height={h} rx={Math.min(4, w / 2)} className="fill-primary" />,
      );
      x += w + 0.4;
    });
    bars.push(<rect key={`k${s}`} x={s > 0 ? x : -x - 0.16 * S} y={-9.6} width={0.16 * S} height={19.2} rx={2} className="fill-muted" />);
  }
  const W = half + 8;
  return (
    <svg viewBox={`${-W} -56 ${W * 2} 116`} className={`block h-full w-full ${className}`} aria-hidden>
      <ellipse cx={0} cy={50} rx={half * 0.85} ry={5} className="fill-primary-deep" fillOpacity={0.15} />
      <rect x={-half} y={-6.4} width={half * 2} height={12.8} rx={6.4} className="fill-line" />
      <rect x={-grip * S} y={-4.8} width={grip * 2 * S} height={9.6} rx={4.8} className="fill-muted" />
      {bars}
    </svg>
  );
}

/** Workout dumbbell. 3D when allowed, otherwise the flat drawing. The weight is always shown as text. */
export function Dumbbell3D({
  weightKg,
  background,
  showWeight = false,
  className = "",
}: {
  weightKg: number;
  /** CSS colour; defaults to the --color-lavender token (follows light and dark). */
  background?: string;
  /** Also print the weight visibly under the drawing (it is always in the screen-reader text). */
  showWeight?: boolean;
  className?: string;
}) {
  const bgToken = () => background ?? getComputedStyle(document.documentElement).getPropertyValue("--color-lavender").trim();
  const { hostRef, handle, status } = useScene3D<DumbbellHandle>(
    async (el, env) => {
      const { createDumbbell } = await import("@/lib/three/dumbbell");
      return createDumbbell(el, { weightKg, reduced: env.reduced, background: background ?? env.colour("--color-lavender", "#d8c7f1") });
    },
    { onTheme: (h) => h.setBackground(bgToken() || "#d8c7f1") },
  );

  useEffect(() => {
    handle?.set(weightKg);
  }, [handle, weightKg]);
  useEffect(() => {
    if (handle && background) handle.setBackground(background);
  }, [handle, background]);

  const label = `Dumbbell, ${fmtKg(weightKg)}`;
  return (
    <Scene3DFrame
      hostRef={hostRef}
      status={status}
      flat={<DumbbellFlat weightKg={weightKg} />}
      text={<p>{label}</p>}
      label={`3D ${label.toLowerCase()}. Use the left and right arrow keys to turn it.`}
      onKeyTurn={(d) => handle?.turn(d * 0.35)}
      className={`aspect-[16/9] w-full overflow-hidden rounded-card bg-lavender ${className}`}
      hostClassName="touch-pan-y cursor-grab select-none [&.held]:cursor-grabbing"
    >
      {showWeight ? (
        <p className="absolute bottom-2 left-0 right-0 text-center font-semibold tabular-nums text-ink" aria-hidden>
          {fmtKg(weightKg)}
        </p>
      ) : null}
    </Scene3DFrame>
  );
}

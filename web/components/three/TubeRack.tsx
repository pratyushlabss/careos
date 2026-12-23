"use client";

import { useEffect, useRef } from "react";
// tubes.js is plain JavaScript (see the note at its top); it only builds SVG strings from numbers.
import { animateRack, rackSvg } from "@/lib/three/flatTubes";

export interface RackTube {
  value: number;
  month: string;
  year: string;
}

/**
 * The 3D tube rack from the marketing story. `yaw` turns it: 0 straight on, 0.35 overview, 1 turned.
 * Changing yaw animates (skipped for reduced motion). Text alternative comes from `title`.
 */
export function TubeRack({
  tubes,
  limit,
  unit,
  yaw,
  decimals = 1,
  title,
  flag = "above",
  className = "",
}: {
  tubes: RackTube[];
  limit: number;
  unit: string;
  yaw: number;
  decimals?: number;
  title: string;
  flag?: "above" | "below";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const yawNow = useRef<number | null>(null);
  const key = JSON.stringify({ tubes, limit, unit, decimals, title, flag });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const opts = { tubes, limit, unit, decimals, title, flag };
    if (yawNow.current === null) {
      el.innerHTML = rackSvg({ ...opts, yaw });
      yawNow.current = yaw;
      return;
    }
    const from = yawNow.current;
    yawNow.current = yaw;
    return animateRack(el, opts, from, yaw);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yaw, key]);

  return <div ref={ref} className={className} />;
}

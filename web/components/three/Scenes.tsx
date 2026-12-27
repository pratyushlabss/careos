"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import type { BodyRow, BodyScene as Body } from "@/lib/three/v2/body";
import type { LayersScene as Layers, LayerTest } from "@/lib/three/v2/layers";
import type { RingItem, RingScene as Ring } from "@/lib/three/v2/timeline";
import type { ScanRow, ScanScene as Scan } from "@/lib/three/v2/scan";
import type { ShareScene as Share } from "@/lib/three/v2/share";
import { Scene3DFrame, useScene3D, type SceneEnv } from "./Scene3D";

/**
 * The MyCareOS v2 scenes: body, layers, timeline ring, scan and share. Each one is a picture of
 * controls and lists that are also on the page, so nothing depends on 3D. The scene is hidden from
 * screen readers, `text` says what it shows, and `flat` stands in when 3D is off or unavailable.
 */
const mist = (env: SceneEnv) => env.colour("--color-mist", "#e6dbf6");
const FRAME = "overflow-hidden rounded-panel bg-mist select-none";
const DRAG = "cursor-grab touch-pan-y active:cursor-grabbing";
// New colours need a new scene; themes change rarely.
const REBUILD = () => false;

/** Always the latest callback, without rebuilding the scene when it changes. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

const Flat = ({ children }: { children: ReactNode }) => <div className="grid h-full place-items-center p-5">{children}</div>;

const SPOTS: Record<string, [number, number]> = {
  Thyroid: [100, 68], Heart: [108, 104], Liver: [84, 130], Diabetes: [100, 148], Blood: [146, 136], Kidneys: [86, 162], Inflammation: [54, 136], "Salts and minerals": [113, 236], Vitamins: [87, 236],
};

export function BodyScene({ names, rows, area, only, onPick, text, className = "" }: {
  /** Up to four areas, one glass layer each. */
  names: string[];
  rows: BodyRow[];
  area: string;
  only: "" | "flag" | "in";
  onPick: (area: string) => void;
  text: string;
  className?: string;
}) {
  const pick = useLatest(onPick);
  const { hostRef, handle, status } = useScene3D<Body>(
    async (el, env) => {
      const { create } = await import("@/lib/three/v2/body");
      const labels = names.map((n) => {
        const s = document.createElement("span");
        s.className = "mc-lab";
        s.textContent = n;
        el.append(s);
        return s;
      });
      const scene = create(el, { names, labels, background: mist(env), reduced: env.reduced, onPick: (n) => pick.current(n) });
      return {
        set(m) {
          labels.forEach((l) => l.classList.toggle("on", l.textContent === m.area));
          scene.set(m);
        },
        dispose() {
          labels.forEach((l) => l.remove());
          scene.dispose();
        },
      };
    },
    { onTheme: REBUILD, rebuildKey: names.join("|") },
  );
  useEffect(() => handle?.set({ area, only, rows }), [handle, area, only, rows]);
  return (
    <Scene3DFrame
      hostRef={hostRef}
      status={status}
      text={<p>{text}</p>}
      className={`${FRAME} h-[560px] wide:h-[500px] ${className}`}
      hostClassName={DRAG}
      flat={
        <Flat>
          <svg viewBox="0 0 200 320" className="h-full max-h-[460px]">
            <g className="fill-primary" fillOpacity={0.55}>
              <ellipse cx="100" cy="36" rx="22" ry="27" />
              <path d="M66 78q34-14 68 0l-8 92H74z" />
              <path d="M62 82l14 6-14 98-14-2zM138 82l-14 6 14 98 14-2zM76 176h22l-4 130H82zM102 176h22l-6 130h-12z" />
            </g>
            {names.map((n) =>
              SPOTS[n] ? (
                <circle key={n} cx={SPOTS[n][0]} cy={SPOTS[n][1]} r={area === n ? 13 : 9} strokeWidth={4} className={area === n ? "fill-primary-deep stroke-ground" : "fill-ground stroke-primary-deep"} />
              ) : null,
            )}
          </svg>
        </Flat>
      }
    />
  );
}

export function LayersScene({ tests, dates, on, sel, onPick, text, className = "" }: { tests: LayerTest[]; dates: string[]; on: string[]; sel: string; onPick: (key: string) => void; text: string; className?: string }) {
  const pick = useLatest(onPick);
  const { hostRef, handle, status } = useScene3D<Layers>(
    async (el, env) => {
      const { create } = await import("@/lib/three/v2/layers");
      return create(el, { tests, dates, background: mist(env), reduced: env.reduced, onPick: (k) => pick.current(k) });
    },
    { onTheme: REBUILD, rebuildKey: JSON.stringify([tests, dates]) },
  );
  useEffect(() => handle?.set({ on, sel }), [handle, on, sel]);
  const X = (i: number) => 20 + (i * 260) / Math.max(1, dates.length - 1);
  const Y = (r: number) => 190 - Math.min(1.9, r) * 95;
  return (
    <Scene3DFrame
      hostRef={hostRef}
      status={status}
      text={<p>{text}</p>}
      className={`${FRAME} h-[330px] wide:h-[460px] ${className}`}
      hostClassName={DRAG}
      flat={
        <Flat>
          <svg viewBox="0 0 300 200" className="h-full w-full">
            <rect x={10} y={Y(1)} width={280} height={2.5} className="fill-good" />
            {tests.filter((t) => on.includes(t.key)).map((t) => (
              <polyline key={t.key} fill="none" stroke={t.color} strokeWidth={t.key === sel ? 5 : 2.5} strokeLinejoin="round" points={t.rel.map((r, i) => `${X(i)},${Y(r)}`).join(" ")} />
            ))}
          </svg>
        </Flat>
      }
    />
  );
}

export function RingScene({ items, sel, list, onPick, text, className = "" }: { items: RingItem[]; sel: number; list: number[]; onPick: (i: number) => void; text: string; className?: string }) {
  const pick = useLatest(onPick);
  const { hostRef, handle, status } = useScene3D<Ring>(
    async (el, env) => {
      const { create } = await import("@/lib/three/v2/timeline");
      return create(el, { items, background: mist(env), reduced: env.reduced, onPick: (i) => pick.current(i) });
    },
    { onTheme: REBUILD, rebuildKey: JSON.stringify(items) },
  );
  useEffect(() => handle?.set({ sel, list }), [handle, sel, list]);
  const it = items[sel];
  return (
    <Scene3DFrame
      hostRef={hostRef}
      status={status}
      text={<p>{text}</p>}
      className={`${FRAME} h-[300px] wide:h-[460px] ${className}`}
      hostClassName={DRAG}
      flat={
        <Flat>
          {it ? (
            <div className="flex flex-col items-center gap-2 rounded-card bg-ground px-8 py-6 text-center">
              <span className="text-body font-semibold text-primary">{it.title}</span>
              <span className="text-display">{it.date}</span>
            </div>
          ) : null}
        </Flat>
      }
    />
  );
}

export function ScanScene({ lab, line, rows, play, fixed, onDone, text, className = "" }: { lab: string; line: string; rows: ScanRow[]; play: boolean; fixed: boolean; onDone?: () => void; text: string; className?: string }) {
  const done = useLatest(onDone);
  const { hostRef, handle, status } = useScene3D<Scan>(
    async (el, env) => {
      const { create } = await import("@/lib/three/v2/scan");
      return create(el, { lab, line, background: mist(env), reduced: env.reduced, onDone: () => done.current?.() });
    },
    { onTheme: REBUILD, rebuildKey: `${lab}|${line}` },
  );
  useEffect(() => handle?.set({ rows, play, fixed }), [handle, rows, play, fixed]);
  return (
    <Scene3DFrame
      hostRef={hostRef}
      status={status}
      text={<p>{text}</p>}
      className={`${FRAME} h-[340px] ${className}`}
      hostClassName="touch-pan-y"
      flat={
        <Flat>
          <div className="flex flex-wrap justify-center gap-4">
            {rows.map((r, i) => {
              const wait = !fixed && i === rows.length - 1;
              return (
                <div key={`${r.name}-${i}`} className="flex w-[72px] flex-col items-center gap-2 text-center text-nav">
                  <span className={`flex h-[110px] w-10 items-end overflow-hidden rounded-b-full border-2 border-primary-deep ${wait ? "border-t-2" : "border-t-[14px]"} bg-ground`}>
                    <span className="w-full bg-bad" style={{ height: wait ? 0 : `${Math.max(8, r.level * 100)}%` }} />
                  </span>
                  <span className="font-semibold">{r.name}</span>
                  <span>{wait ? "Needs your help" : r.text}</span>
                </div>
              );
            })}
          </div>
        </Flat>
      }
    />
  );
}

export function ShareScene({ name, line, rows, joined, on, text, className = "" }: { name: string; line: string; rows: { name: string; text: string }[]; joined: boolean; on: boolean; text: string; className?: string }) {
  const { hostRef, handle, status } = useScene3D<Share>(
    async (el, env) => {
      const { create } = await import("@/lib/three/v2/share");
      return create(el, { name, line, background: mist(env), reduced: env.reduced });
    },
    { onTheme: REBUILD, rebuildKey: `${name}|${line}` },
  );
  useEffect(() => handle?.set({ rows, joined, on }), [handle, rows, joined, on]);
  return (
    <Scene3DFrame
      hostRef={hostRef}
      status={status}
      text={<p>{text}</p>}
      className={`${FRAME} h-[300px] wide:h-[400px] ${className}`}
      hostClassName="touch-pan-y"
      flat={
        <Flat>
          <div className="flex flex-col items-center gap-3">
            <span className={`grid size-24 place-items-center rounded-full text-ground ${on ? "bg-good" : "bg-muted"}`}>
              <Icon name={on ? "check" : "close"} size={40} />
            </span>
            <span className="text-body font-semibold">{on ? "Link is on" : "Link is off"}</span>
          </div>
        </Flat>
      }
    />
  );
}

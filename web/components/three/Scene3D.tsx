"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { motionReduced, useSettings } from "@/lib/settings";

/** Anything a scene factory returns. */
export interface SceneHandle {
  dispose(): void;
}

export interface SceneEnv {
  reduced: boolean;
  /** Reads a colour token now, e.g. colour("--color-lavender", "#d8c7f1"). Follows light and dark. */
  colour: (name: string, fallback: string) => string;
}

export type Scene3DStatus = "loading" | "ready" | "flat";

function cssVar(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** WebGL works, and the device is not slow or saving data. */
export function canUse3D(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if ((nav.hardwareConcurrency || 4) <= 2) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory <= 2) return false;
  if (nav.connection?.saveData) return false;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return false;
    (gl as WebGLRenderingContext).getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** Calls `cb` whenever the light/dark theme may have changed (Settings or the phone's setting). */
function useThemeChange(cb: () => void) {
  const ref = useRef(cb);
  useEffect(() => {
    ref.current = cb;
  });
  useEffect(() => {
    const bump = () => ref.current();
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", bump);
    return () => {
      mo.disconnect();
      mq.removeEventListener("change", bump);
    };
  }, []);
}

/**
 * Loads a 3D scene into `hostRef` after first paint, only when Settings > 3D is on, WebGL works and the
 * device is not slow. Any failure (import, WebGL, creation) gives status "flat". Disposes on unmount.
 *
 * `create` should dynamic-import the scene module, so three.js stays in a lazy chunk.
 * `onTheme` is called with the scene when the theme changes; return false to rebuild the scene instead.
 */
export function useScene3D<H extends SceneHandle>(
  create: (el: HTMLDivElement, env: SceneEnv) => Promise<H>,
  {
    enabled = true,
    onTheme,
    rebuildKey = "",
  }: {
    enabled?: boolean;
    onTheme?: (h: H, env: SceneEnv) => boolean | void;
    /** Change it to rebuild the scene (for options the scene cannot update in place). */
    rebuildKey?: string;
  } = {},
): { hostRef: RefObject<HTMLDivElement | null>; handle: H | null; status: Scene3DStatus } {
  const { threeD, reduceMotion } = useSettings();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const createRef = useRef(create);
  const themeRef = useRef(onTheme);
  useEffect(() => {
    createRef.current = create;
    themeRef.current = onTheme;
  });
  const [rebuild, setRebuild] = useState(0);
  const on = enabled && threeD;
  const runKey = `${on}|${reduceMotion}|${rebuild}|${rebuildKey}`;
  // Results are tagged with the run they belong to, so a new run reads as "loading" without a sync setState.
  const [result, setResult] = useState<{ key: string; handle: H | null; ok: boolean } | null>(null);
  const current = result?.key === runKey ? result : null;
  const status: Scene3DStatus = !on ? "flat" : current ? (current.ok ? "ready" : "flat") : "loading";
  const handle = current?.handle ?? null;
  const handleRef = useRef<H | null>(null);
  useEffect(() => {
    handleRef.current = handle;
  });

  useThemeChange(() => {
    const h = handleRef.current;
    if (!h) return;
    const ok = themeRef.current?.(h, { reduced: motionReduced(), colour: cssVar });
    if (ok === false) setRebuild((n) => n + 1);
  });

  useEffect(() => {
    if (!on) return;
    let off = false;
    let made: H | null = null;
    const key = runKey;
    // Wait for first paint: two animation frames, then an idle moment if the browser offers one.
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
        if (w.requestIdleCallback) w.requestIdleCallback(start, { timeout: 600 });
        else setTimeout(start, 0);
      });
    });
    async function start() {
      const el = hostRef.current;
      if (off || !el) return;
      if (!canUse3D()) {
        setResult({ key, handle: null, ok: false });
        return;
      }
      try {
        const h = await createRef.current(el, { reduced: motionReduced(), colour: cssVar });
        if (off) {
          h.dispose();
          return;
        }
        made = h;
        // The browser can take the graphics away (too many tabs, sleep): show the flat version instead.
        el.querySelector("canvas")?.addEventListener("webglcontextlost", () => {
          if (off) return;
          made = null;
          h.dispose();
          setResult({ key, handle: null, ok: false });
        });
        setResult({ key, handle: h, ok: true });
      } catch (err) {
        console.warn("3D view unavailable, showing the flat version", err);
        el.replaceChildren();
        if (!off) setResult({ key, handle: null, ok: false });
      }
    }
    return () => {
      off = true;
      cancelAnimationFrame(raf);
      made?.dispose();
    };
  }, [on, runKey]);

  return { hostRef, handle, status };
}

/**
 * Layout for a 3D scene: the flat version shows (and holds the size) until the scene is ready, and
 * stays if 3D is off or fails. `text` is always rendered for screen readers.
 */
export function Scene3DFrame({
  hostRef,
  status,
  flat,
  text,
  label,
  onKeyTurn,
  className = "",
  hostClassName = "",
  style,
  children,
}: {
  hostRef: RefObject<HTMLDivElement | null>;
  status: Scene3DStatus;
  flat: ReactNode;
  text: ReactNode;
  /** Accessible name of the 3D group when it is interactive. */
  label?: string;
  onKeyTurn?: (dir: -1 | 1) => void;
  className?: string;
  hostClassName?: string;
  style?: React.CSSProperties;
  children?: ReactNode;
}) {
  const ready = status === "ready";
  const interactive = ready && !!onKeyTurn;
  return (
    <div className={`relative ${className}`} style={style}>
      {status !== "flat" ? (
        <div
          ref={hostRef}
          aria-hidden={!interactive}
          role={interactive ? "group" : undefined}
          aria-label={interactive ? label : undefined}
          tabIndex={interactive ? 0 : undefined}
          onKeyDown={
            interactive
              ? (e) => {
                  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                    e.preventDefault();
                    onKeyTurn?.(e.key === "ArrowLeft" ? -1 : 1);
                  }
                }
              : undefined
          }
          className={`absolute inset-0 overflow-hidden rounded-[inherit] ${ready ? "" : "invisible"} ${hostClassName}`}
        />
      ) : null}
      {ready ? null : (
        <div aria-hidden className="h-full w-full">
          {flat}
        </div>
      )}
      <div className="sr-only">{text}</div>
      {children}
    </div>
  );
}

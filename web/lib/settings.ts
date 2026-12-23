"use client";

import { useSyncExternalStore } from "react";

/** Device settings, kept in localStorage. Never holds health data. */
export type Theme = "light" | "dark" | "system";
export type Settings = { theme: Theme; threeD: boolean; reduceMotion: boolean };

const KEY = "mycareos.settings";
const DEFAULTS: Settings = { theme: "system", threeD: true, reduceMotion: false };
const listeners = new Set<() => void>();
let cache: Settings | null = null;

function read(): Settings {
  if (cache) return cache;
  if (typeof window === "undefined") return DEFAULTS;
  try {
    cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    cache = DEFAULTS;
  }
  return cache!;
}

export function applySettings(s: Settings = read()) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = s.theme;
  root.dataset.motion = s.reduceMotion ? "reduce" : "full";
}

export function saveSettings(patch: Partial<Settings>) {
  cache = { ...read(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(cache));
  applySettings(cache);
  listeners.forEach((l) => l());
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => DEFAULTS,
  );
}

/** True when motion should be skipped: the system setting or the app's own switch. */
export function motionReduced(): boolean {
  if (typeof window === "undefined") return true;
  return read().reduceMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;
}

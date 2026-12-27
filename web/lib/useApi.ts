"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { errorText, isWaking, subscribeWaking } from "./api";
import { peek, remember } from "./cache";

interface State<T> {
  key: string | null;
  data: T | null;
  error: string | null;
}

/**
 * Load data for a key. Data for a different key is never shown while the new one loads.
 * `key` null means "not ready yet" (for example no profile chosen).
 * Going back to a screen shows its last data at once and refreshes it behind the scenes.
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [tick, setTick] = useState(0);
  const full = key ? `${key}#${tick}` : null;
  const [state, setState] = useState<State<T>>({ key: null, data: null, error: null });
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!full) return;
    let live = true;
    loader
      .current()
      .then((d) => {
        if (!live) return;
        remember(key!, d);
        setState({ key: full, data: d, error: null });
      })
      .catch((e) => live && setState((s) => ({ key: full, data: s.key?.split("#")[0] === key ? s.data : null, error: errorText(e) })));
    return () => {
      live = false;
    };
  }, [full, key]);

  const setData = useCallback(
    (fn: (d: T) => T) =>
      setState((s) => {
        if (s.data === null) return s;
        const data = fn(s.data);
        if (s.key) remember(s.key.split("#")[0], data);
        return { ...s, data };
      }),
    [],
  );
  const sameKey = state.key?.split("#")[0] === key;
  return {
    data: sameKey ? (state.data ?? (key ? peek<T>(key) : null)) : key ? peek<T>(key) : null,
    error: state.key === full ? state.error : null,
    loading: Boolean(full) && state.key !== full,
    reload,
    setData,
  };
}

/** True while any request has taken longer than 4 seconds. */
export function useWaking(): boolean {
  return useSyncExternalStore(subscribeWaking, isWaking, () => false);
}

const noop = () => () => {};

/** A query-string value, read in the browser only (static export has no server). Undefined during prerender. */
export function useSearchParam(name: string): string | null | undefined {
  return useSyncExternalStore(
    noop,
    () => new URLSearchParams(window.location.search).get(name),
    () => undefined,
  );
}

function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

/** The #fragment, without the #. Undefined during prerender. */
export function useHash(): string | undefined {
  return useSyncExternalStore(subscribeHash, () => window.location.hash.slice(1), () => undefined);
}

const mq = (q: string) => ({
  sub: (cb: () => void) => {
    const m = window.matchMedia(q);
    m.addEventListener("change", cb);
    return () => m.removeEventListener("change", cb);
  },
  get: () => window.matchMedia(q).matches,
});
const reduced = mq("(prefers-reduced-motion: reduce)");

export function useReducedMotion(): boolean {
  return useSyncExternalStore(reduced.sub, reduced.get, () => true);
}

const wideQ = mq("(min-width: 900px)");

/** True from 900 px (the side-navigation layout). Undefined before hydration, so pages can avoid mounting both layouts. */
export function useWide(): boolean | undefined {
  return useSyncExternalStore(wideQ.sub, wideQ.get, () => undefined);
}

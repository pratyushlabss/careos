"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { peek, remember } from "@/lib/cache";
import { useProfile } from "@/lib/profile";
import type { Alert } from "@/lib/types";

/** Ask again after a minute, or sooner after a screen that can change the alerts. */
const FRESH = 60_000;
const CHANGES = /^\/(upload|track|check-ups)/;
/** These screens load the alerts themselves, so the badge only reads what they loaded. */
const LOADS = /^\/(alerts|more)/;

const idle = (run: () => void) => (typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 3000 }) : (run(), 0));

/** The number the Alerts page lists. Overdue reminders are left out: they are on Check-ups. */
export const countAlerts = (alerts: Alert[]) => alerts.filter((a) => a.rule !== "reminder_overdue").length;

/**
 * How many alerts there are, for the navigation badge.
 * It waits until the screen has loaded and the browser is idle, uses the shared cache where it can,
 * and stays quiet if it fails.
 */
export function useAlertCount(): number {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const path = usePathname();
  const last = useRef({ pid: "", at: 0, path: "" });
  const [state, setState] = useState({ pid: "", n: 0 });

  useEffect(() => {
    if (!pid) return;
    let live = true;
    const key = `alerts:${pid}`;
    const show = (alerts: Alert[]) => live && setState({ pid, n: countAlerts(alerts) });
    const was = last.current;
    const stale = was.pid !== pid || Date.now() - was.at > FRESH || CHANGES.test(was.path);
    last.current = { ...was, path };
    const timer = setTimeout(() => {
      idle(() => {
        if (!live) return;
        const known = peek<{ alerts: Alert[] }>(key);
        if (known) show(known.alerts);
        if (known && (!stale || LOADS.test(path))) return;
        api
          .alerts(pid)
          .then((d) => {
            remember(key, d);
            last.current = { ...last.current, pid, at: Date.now() };
            show(d.alerts);
          })
          .catch(() => {});
      });
    }, 1500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [pid, path]);

  return state.pid === pid ? state.n : 0;
}

"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { motionReduced } from "@/lib/settings";

/** Figma prototype transitions: tabs dissolve 150 ms, opening a screen pushes left 250 ms, back pushes right 250 ms, ease-out. */
const TABS = ["/home", "/results", "/track", "/ask", "/more"];
const EASE = "cubic-bezier(0, 0, 0.58, 1)";
const isTab = (p: string) => TABS.includes(p.replace(/\/$/, "") || "/");

export function RouteTransition({ children }: { children: ReactNode }) {
  const path = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef(path);
  const back = useRef(false);

  useEffect(() => {
    const onPop = () => (back.current = true);
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const from = prev.current;
    prev.current = path;
    const wasBack = back.current;
    back.current = false;
    const el = ref.current;
    if (!el || from === path || motionReduced()) return;
    if (isTab(from) && isTab(path)) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: EASE });
    } else {
      const dx = wasBack ? -32 : 32;
      el.animate([{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: "none" }], { duration: 250, easing: EASE });
    }
  }, [path]);

  return (
    <div ref={ref} className="flex flex-1 flex-col">
      {children}
    </div>
  );
}

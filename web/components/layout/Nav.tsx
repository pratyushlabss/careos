"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import { openSearch } from "@/features/search/open";
import { plural } from "@/lib/format";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Every route this item stays active on. Each route belongs to exactly one item. */
  match: string[];
}

/** The four main tabs. Adding a report is a button on Today and Results, and Trends opens from Results. */
const MAIN: NavItem[] = [
  { href: "/home/", label: "Today", icon: "home", match: ["/home"] },
  { href: "/results/", label: "Results", icon: "results", match: ["/results", "/result", "/report", "/trends", "/upload"] },
  { href: "/track/", label: "Track", icon: "track", match: ["/track"] },
  { href: "/ask/", label: "Ask", icon: "ask", match: ["/ask"] },
];

/** The rest, grouped. The side navigation and the phone's More screen share this list, so names and order always agree. */
export const NAV_GROUPS: { title: string; id: string; items: NavItem[] }[] = [
  {
    title: "Plan",
    id: "plan",
    items: [
      { href: "/goals/", label: "Goals", icon: "target", match: ["/goals"] },
      { href: "/workout/", label: "Workouts", icon: "gym", match: ["/workout"] },
      { href: "/recovery/", label: "Recovery", icon: "recovery", match: ["/recovery"] },
      { href: "/check-ups/", label: "Check-ups", icon: "calendar", match: ["/check-ups"] },
    ],
  },
  {
    title: "Doctor",
    id: "doctor",
    items: [
      { href: "/alerts/", label: "Alerts", icon: "bell", match: ["/alerts"] },
      { href: "/visit/", label: "Visit prep", icon: "note", match: ["/visit"] },
      { href: "/timeline/", label: "Timeline", icon: "clock", match: ["/timeline"] },
      { href: "/share/", label: "Share", icon: "share", match: ["/share"] },
    ],
  },
  {
    title: "You",
    id: "you",
    items: [
      { href: "/risk/", label: "Risk score", icon: "risk", match: ["/risk"] },
      { href: "/patterns/", label: "Your patterns", icon: "idea", match: ["/patterns"] },
      { href: "/emergency-card/", label: "Emergency card", icon: "card", match: ["/emergency-card"] },
    ],
  },
];

/** Screens that are only listed inside More. */
const MORE_ONLY = ["/more", "/profiles", "/privacy", "/settings", "/connected"];
const SIDE_MORE: NavItem = { href: "/more/", label: "More", icon: "more", match: MORE_ONLY };
/** On phones the More tab also covers every group above. */
const BOTTOM: NavItem[] = [...MAIN, { ...SIDE_MORE, match: [...MORE_ONLY, ...NAV_GROUPS.flatMap((g) => g.items.flatMap((i) => i.match))] }];

function isOn(path: string, item: NavItem) {
  return item.match.some((m) => path === m || path.startsWith(`${m}/`));
}

/** On the deep purple shell the focus ring uses the light shell colour, which shows in both themes. */
const RING = "[&_:focus-visible]:outline-shell-on";
export const HOVER = "hover:bg-shell-on/15 active:bg-shell-on/25";

/** One row of the side navigation, also used by Search and Sign out. */
export const SIDE_ROW = "flex min-h-10 w-full items-center gap-3 rounded-card px-3 text-small font-semibold transition-colors duration-150 pointer-coarse:min-h-11";

/** Alerts that need attention, as a number with words for screen readers. Nothing is shown at zero. */
function Badge({ count, on, className = "" }: { count: number; on: boolean; className?: string }) {
  if (!count) return null;
  return (
    <span className={`grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-nav font-bold ${on ? "bg-shell-on-ink text-shell-on" : "bg-shell-ink text-shell"} ${className}`}>
      <span aria-hidden>{count > 99 ? "99+" : count}</span>
      <span className="sr-only">, {plural(count, "alert")}</span>
    </span>
  );
}

/**
 * Figma 14:352 in the v2 shell colours: 72 px, padding 8 / 8 / 12. Five equal items, icon 24 + Nav label,
 * gap 4, radius 12. Active: light purple with dark icon and label.
 */
export function BottomNav({ alerts = 0 }: { alerts?: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className={`no-print fixed inset-x-0 bottom-0 z-30 bg-shell text-shell-ink wide:hidden ${RING}`}>
      <ul className="mx-auto flex min-h-[72px] max-w-[560px] items-stretch gap-1 px-2 pt-2" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        {BOTTOM.map((item) => {
          const on = isOn(path, item);
          return (
            <li key={item.href} className="flex min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={`relative flex min-h-[52px] flex-1 flex-col items-center justify-center gap-1 rounded-card text-nav transition-colors duration-150 ${
                  on ? "bg-shell-on text-shell-on-ink" : HOVER
                }`}
              >
                <Icon name={item.icon} />
                {item.label}
                {item.href === "/more/" ? <Badge count={alerts} on={on} className="absolute left-1/2 top-0 ml-2" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Slim bar above every screen on phones: the name, and search. Pages keep their own header buttons. */
export function TopBar({ badge }: { badge?: React.ReactNode }) {
  return (
    <div className={`no-print bg-shell pt-[env(safe-area-inset-top)] text-shell-ink wide:hidden ${RING}`}>
      <div className="flex min-h-13 items-center gap-3 pl-4 pr-2">
        <span className="text-h2">MyCareOS</span>
        {badge}
        <button type="button" onClick={openSearch} aria-haspopup="dialog" aria-label="Search" className={`ml-auto grid size-11 place-items-center rounded-card transition-colors duration-150 ${HOVER}`}>
          <Icon name="search" />
        </button>
      </div>
    </div>
  );
}

/**
 * Deep purple column from 900 px. The name and search stay on top and More at the bottom. The grouped list between
 * them fits a 900 px high window and scrolls in a shorter one. Rows are 40 px for a mouse and 44 px for touch.
 */
export function SideNav({ footer, badge, alerts = 0 }: { footer?: React.ReactNode; badge?: React.ReactNode; alerts?: number }) {
  const path = usePathname();
  const list = useRef<HTMLDivElement>(null);
  // Keep the open screen's item in view when the list is taller than the window.
  useEffect(() => {
    const box = list.current;
    const el = box?.querySelector<HTMLElement>("[aria-current=page]");
    if (!box || !el) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop) box.scrollTop = top - 8;
    else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight + 8;
  }, [path]);
  const link = (item: NavItem) => {
    const on = isOn(path, item);
    return (
      <li key={item.href}>
        <Link href={item.href} aria-current={on ? "page" : undefined} className={`${SIDE_ROW} ${on ? "bg-shell-on text-shell-on-ink" : HOVER}`}>
          <Icon name={item.icon} size={20} />
          <span className="flex-1">{item.label}</span>
          {item.href === "/alerts/" ? <Badge count={alerts} on={on} /> : null}
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label="Main" className={`no-print sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col bg-shell pb-2 pt-4 text-shell-ink wide:flex ${RING}`}>
      <div className="flex flex-col gap-2 px-4 pb-1.5">
        <div className="flex items-center justify-between gap-2 px-3">
          <span className="text-h2">MyCareOS</span>
          {badge}
        </div>
        <button type="button" onClick={openSearch} aria-haspopup="dialog" aria-keyshortcuts="/ Control+K Meta+K" className={`${SIDE_ROW} border-[1.5px] border-shell-soft/50 text-left ${HOVER}`}>
          <Icon name="search" size={20} />
          <span className="flex-1">Search</span>
          <kbd aria-hidden className="grid size-6 place-items-center rounded-label bg-shell-on/15 font-sans text-nav text-shell-soft">
            /
          </kbd>
        </button>
      </div>
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-1 [scrollbar-color:var(--color-shell-soft)_transparent] [scrollbar-width:thin]">
        <ul>{MAIN.map(link)}</ul>
        {NAV_GROUPS.map((g) => (
          <div key={g.id}>
            <h2 id={`nav-${g.id}`} className="px-3 pb-0.5 pt-2 text-nav font-semibold text-shell-soft">
              {g.title}
            </h2>
            <ul aria-labelledby={`nav-${g.id}`}>{g.items.map(link)}</ul>
          </div>
        ))}
      </div>
      <div className="mx-4 border-t border-shell-soft/30 pt-1.5">
        <ul>{link(SIDE_MORE)}</ul>
        {footer}
      </div>
    </nav>
  );
}

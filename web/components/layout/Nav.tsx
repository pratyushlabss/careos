"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/Icon";

interface Item {
  href: string;
  label: string;
  icon: IconName;
  match: string[];
}

/** Screens reached from the More menu on phones. The More tab stays active on them. */
const MORE_ROUTES = [
  "/more",
  "/goals",
  "/workout",
  "/recovery",
  "/check-ups",
  "/visit",
  "/patterns",
  "/emergency-card",
  "/timeline",
  "/alerts",
  "/share",
  "/profiles",
  "/privacy",
  "/settings",
  "/connected",
];

/**
 * Phone navigation v3 (Figma Bottom navigation v3, 14:352): Today, Results, Track, Ask, More.
 * Adding a report is a button on Today and Results, not a tab.
 */
const BOTTOM: Item[] = [
  { href: "/home/", label: "Today", icon: "home", match: ["/home"] },
  { href: "/results/", label: "Results", icon: "results", match: ["/results", "/result", "/report", "/trends", "/upload"] },
  { href: "/track/", label: "Track", icon: "track", match: ["/track"] },
  { href: "/ask/", label: "Ask", icon: "ask", match: ["/ask"] },
  { href: "/more/", label: "More", icon: "more", match: MORE_ROUTES },
];

/** Side navigation from 900 px, 248 px wide (Figma Today desktop 16:1065). */
const SIDE: Item[] = [
  { href: "/home/", label: "Today", icon: "home", match: ["/home"] },
  { href: "/results/", label: "Results", icon: "results", match: ["/results", "/result", "/report", "/trends", "/upload"] },
  { href: "/track/", label: "Track", icon: "track", match: ["/track"] },
  { href: "/ask/", label: "Ask", icon: "ask", match: ["/ask"] },
  { href: "/goals/", label: "Goals", icon: "target", match: ["/goals"] },
  { href: "/workout/", label: "Workouts", icon: "gym", match: ["/workout"] },
  { href: "/recovery/", label: "Recovery", icon: "recovery", match: ["/recovery"] },
  { href: "/check-ups/", label: "Check-ups", icon: "calendar", match: ["/check-ups"] },
  { href: "/visit/", label: "Visit prep", icon: "note", match: ["/visit"] },
  { href: "/patterns/", label: "Your patterns", icon: "idea", match: ["/patterns"] },
  { href: "/emergency-card/", label: "Emergency card", icon: "lock", match: ["/emergency-card"] },
];

const SIDE_LOWER: Item[] = [
  {
    href: "/more/",
    label: "More",
    icon: "more",
    match: ["/more", "/timeline", "/alerts", "/share", "/profiles", "/privacy", "/settings", "/connected"],
  },
];

function isOn(path: string, item: Item) {
  return item.match.some((m) => path === m || path.startsWith(`${m}/`));
}

/**
 * Figma 14:352: 72 px, ground, 1 px line on top, padding 8 / 8 / 12. Five equal items, icon 24 + Nav
 * label, gap 4, radius 12. Active: tint bg, primary icon and label. Inactive: muted icon and label.
 */
export function BottomNav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ground wide:hidden">
      <ul className="mx-auto flex h-[72px] max-w-[560px] items-stretch px-2 pb-3 pt-2" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        {BOTTOM.map((item) => {
          const on = isOn(path, item);
          return (
            <li key={item.href} className="flex flex-1">
              <Link
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={`flex flex-1 flex-col items-center justify-center gap-1 rounded-card text-nav transition-colors duration-150 ${
                  on ? "bg-tint text-primary" : "text-muted hover:bg-tint hover:text-ink active:bg-lavender"
                }`}
              >
                <Icon name={item.icon} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Active: primary bg, ground text, radius 12. Inactive: ink on tint; hover lavender. */
export function SideNav({ footer }: { footer?: React.ReactNode }) {
  const path = usePathname();
  const link = (item: Item) => {
    const on = isOn(path, item);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={on ? "page" : undefined}
          className={`flex min-h-11 items-center gap-3 rounded-card px-3 text-small transition-colors duration-150 ${
            on ? "bg-primary text-ground" : "text-ink hover:bg-lavender active:bg-lavender active:inset-shadow-pressed"
          }`}
        >
          <Icon name={item.icon} size={22} />
          {item.label}
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label="Main" className="no-print sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col gap-6 overflow-y-auto bg-tint px-4 py-7 wide:flex">
      <Link href="/home/" className="px-3 text-h2 text-primary-deep">
        MyCareOS
      </Link>
      <ul className="flex flex-col gap-1">{SIDE.map(link)}</ul>
      <ul className="mt-auto flex flex-col gap-1 border-t border-line pt-4">{SIDE_LOWER.map(link)}</ul>
      {footer}
    </nav>
  );
}

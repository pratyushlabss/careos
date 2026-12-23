"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./Icon";

interface Item {
  href: string;
  label: string;
  icon: IconName;
  match: string[];
}

/** Phone navigation, five items (Figma Bottom navigation 2:450). "More" covers the screens behind the menu. */
const BOTTOM: Item[] = [
  { href: "/home/", label: "Home", icon: "home", match: ["/home", "/result", "/report"] },
  { href: "/upload/", label: "Upload", icon: "upload", match: ["/upload"] },
  { href: "/trends/", label: "Trends", icon: "trends", match: ["/trends"] },
  { href: "/ask/", label: "Ask", icon: "ask", match: ["/ask"] },
  { href: "/more/", label: "More", icon: "more", match: ["/more", "/timeline", "/alerts", "/share", "/profiles", "/privacy"] },
];

/** Side navigation from 900 px (Figma Home desktop 5:339). */
const SIDE: Item[] = [
  { href: "/home/", label: "Home", icon: "home", match: ["/home", "/result", "/report"] },
  { href: "/upload/", label: "Add a report", icon: "upload", match: ["/upload"] },
  { href: "/trends/", label: "Trends", icon: "trends", match: ["/trends"] },
  { href: "/timeline/", label: "Timeline", icon: "calendar", match: ["/timeline"] },
  { href: "/ask/", label: "Ask", icon: "ask", match: ["/ask"] },
  { href: "/alerts/", label: "Alerts and medicines", icon: "alert", match: ["/alerts"] },
  { href: "/share/", label: "Share", icon: "share", match: ["/share"] },
];

const SIDE_LOWER: Item[] = [
  { href: "/profiles/", label: "Family profiles", icon: "people", match: ["/profiles"] },
  { href: "/privacy/", label: "Privacy and data", icon: "lock", match: ["/privacy"] },
];

function isOn(path: string, item: Item) {
  return item.match.some((m) => path === m || path.startsWith(`${m}/`));
}

export function BottomNav() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ground/95 backdrop-blur wide:hidden">
      <ul className="mx-auto flex h-[72px] max-w-[560px] items-stretch px-2 pb-3 pt-2" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        {BOTTOM.map((item) => {
          const on = isOn(path, item);
          return (
            <li key={item.href} className="flex flex-1">
              <Link
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={`flex flex-1 flex-col items-center justify-center gap-1 rounded-card text-nav transition-colors ${
                  on ? "bg-tint text-primary" : "text-muted hover:bg-tint hover:text-ink active:bg-tint-hover"
                }`}
              >
                <Icon name={item.icon} className={on ? "text-primary" : "text-ink"} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SideNav({ footer }: { footer?: React.ReactNode }) {
  const path = usePathname();
  const link = (item: Item) => {
    const on = isOn(path, item);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          aria-current={on ? "page" : undefined}
          className={`flex min-h-11 items-center gap-3 rounded-card px-3 text-small transition-colors ${
            on ? "bg-primary text-ground" : "text-ink hover:bg-tint-hover active:bg-lavender"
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

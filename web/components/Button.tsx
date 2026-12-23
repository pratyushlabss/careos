import Link from "next/link";
import type { ComponentProps } from "react";
import { Icon, type IconName } from "./Icon";

export type ButtonKind = "primary" | "secondary" | "on-colour" | "quiet" | "danger";

const KIND: Record<ButtonKind, string> = {
  primary: "bg-primary text-ground hover:bg-primary-hover active:bg-primary-deep",
  secondary: "bg-ground text-primary border-[1.5px] border-primary hover:bg-tint active:bg-tint-hover",
  "on-colour": "bg-ink text-ground hover:bg-primary-deep active:bg-primary-deep",
  quiet: "bg-tint text-primary hover:bg-tint-hover active:bg-lavender",
  danger: "bg-ground text-bad border-[1.5px] border-bad hover:bg-bad-tint active:bg-bad-tint",
};

/**
 * Figma Button (2:222): padding 12 / 20, radius 12, Body strong, at least 48 px tall.
 * One primary button per screen. Hover, pressed, focus and disabled states added.
 */
export function buttonClass(kind: ButtonKind = "primary", full = false) {
  return [
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-card px-5 py-3 text-body font-semibold",
    "transition-[background-color,transform,box-shadow] duration-150 active:scale-[0.98]",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45",
    full ? "w-full" : "",
    KIND[kind],
  ].join(" ");
}

type Common = { kind?: ButtonKind; full?: boolean; icon?: IconName; busy?: boolean };

export function Button({ kind = "primary", full, icon, busy, children, className = "", disabled, ...rest }: Common & ComponentProps<"button">) {
  return (
    <button type="button" className={`${buttonClass(kind, full)} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <Spinner /> : icon ? <Icon name={icon} size={20} /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({ kind = "primary", full, icon, children, className = "", ...rest }: Common & ComponentProps<typeof Link>) {
  return (
    <Link className={`${buttonClass(kind, full)} ${className}`} {...rest}>
      {icon ? <Icon name={icon} size={20} /> : null}
      {children}
    </Link>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg className={`size-5 animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".3" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

import Link from "next/link";
import { useId, type ComponentProps, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";

export type ButtonKind = "primary" | "secondary" | "on-colour" | "quiet" | "danger";

/**
 * Figma Button (2:222), 3 types x 5 states (Default, Hover, Pressed, Focus, Disabled):
 *   Primary    primary bg, ground text. Hover primary-deep. Pressed primary-deep + inner shadow.
 *   Secondary  ground bg, 1.5 px primary border, primary text. Hover tint. Pressed lavender + inner shadow.
 *   On colour  ink bg, ground text. Hover primary-deep. Pressed primary-deep + inner shadow.
 *   Disabled   every type: line bg, muted text, no border. Write the reason beside it (`reason`).
 * "quiet" (tint chip-style) and "danger" are app additions that follow the Secondary pattern.
 * Focus is the global 3 px primary outline with a 2 px gap (see figma-notes.md for why not lavender).
 */
const KIND: Record<ButtonKind, string> = {
  primary: "border-primary bg-primary text-ground hover:border-primary-deep hover:bg-primary-deep active:border-primary-deep active:bg-primary-deep",
  secondary: "border-primary bg-ground text-primary hover:bg-tint active:bg-lavender",
  "on-colour": "border-ink bg-ink text-ground hover:border-primary-deep hover:bg-primary-deep active:border-primary-deep active:bg-primary-deep",
  quiet: "border-tint bg-tint text-primary hover:border-lavender hover:bg-lavender active:border-lavender active:bg-lavender",
  danger: "border-bad bg-ground text-bad hover:bg-bad-tint active:bg-bad-tint",
};

// While loading (aria-busy) the button is disabled for clicks but keeps its colours and shows a spinner.
const DISABLED =
  "disabled:pointer-events-none disabled:not-aria-busy:border-line disabled:not-aria-busy:bg-line disabled:not-aria-busy:text-muted disabled:inset-shadow-none " +
  "aria-disabled:pointer-events-none aria-disabled:border-line aria-disabled:bg-line aria-disabled:text-muted";

export function buttonClass(kind: ButtonKind = "primary", full = false) {
  return [
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-card border-[1.5px] px-5 py-3 text-body font-semibold",
    "transition-colors duration-150 ease-out active:inset-shadow-pressed aria-busy:cursor-progress",
    DISABLED,
    full ? "w-full" : "",
    KIND[kind],
  ].join(" ");
}

type Common = { kind?: ButtonKind; full?: boolean; icon?: IconName; busy?: boolean };

/** Disabled reason written beside the control, linked with aria-describedby. */
function WithReason({ id, reason, full, children }: { id: string; reason: ReactNode; full?: boolean; children: ReactNode }) {
  return (
    <span className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${full ? "w-full" : ""}`}>
      {children}
      <span id={id} className="text-small text-muted">
        {reason}
      </span>
    </span>
  );
}

export function Button({
  kind = "primary",
  full,
  icon,
  busy,
  reason,
  children,
  className = "",
  disabled,
  ...rest
}: Common & { reason?: ReactNode } & ComponentProps<"button">) {
  const id = useId();
  const showReason = disabled && reason;
  const btn = (
    <button
      type="button"
      className={`${buttonClass(kind, full)} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
      aria-describedby={showReason ? `${id}-reason` : rest["aria-describedby"]}
    >
      {busy ? <Spinner /> : icon ? <Icon name={icon} size={20} /> : null}
      {children}
    </button>
  );
  return showReason ? (
    <WithReason id={`${id}-reason`} reason={reason} full={full}>
      {btn}
    </WithReason>
  ) : (
    btn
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

/** Loading state: a spinner in the current text colour. Hidden from screen readers (the button has aria-busy). */
export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg className={`size-5 animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".3" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

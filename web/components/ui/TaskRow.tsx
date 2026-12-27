import Link from "next/link";
import { useId, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { TickBox } from "@/components/ui/Field";

/**
 * Figma Task row (14:206), State = To do | Done. "A thing to do today. The whole row is the target,
 * at least 48 px tall." Padding 12 top and bottom, gap 12, 1 px line under the row.
 * Tick 28 px, radius 6: To do = 1.5 px muted border; Done = primary fill, ground tick.
 * Title Body strong (ink; muted when done, never struck through or red), subtitle Small muted.
 * Use inside a plain <ul>; each row renders its own <li>.
 */
export function TaskRow({
  title,
  sub,
  checked,
  onChange,
  disabled,
  reason,
  className = "",
}: {
  title: ReactNode;
  sub?: ReactNode;
  checked: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  /** Why the row cannot be ticked, shown in place of the subtitle when disabled. */
  reason?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const subText = disabled && reason ? reason : sub;
  return (
    <li className={`border-b border-line ${className}`}>
      <label
        htmlFor={id}
        className={`-mx-3 flex min-h-12 items-center gap-3 rounded-card px-3 py-3 transition-colors duration-150 ${
          disabled ? "cursor-not-allowed" : "cursor-pointer hover:bg-tint active:bg-lavender"
        }`}
      >
        <TickBox
          id={id}
          size={28}
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange?.(e.target.checked)}
          aria-describedby={subText ? `${id}-sub` : undefined}
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`text-body font-semibold ${checked || disabled ? "text-muted" : "text-ink"}`}>{title}</span>
          {subText ? (
            <span id={`${id}-sub`} className="text-small text-muted">
              {subText}
            </span>
          ) : null}
        </span>
      </label>
    </li>
  );
}

/** A Task row for something done on another screen (a check-in, a workout): the whole row opens it. */
export function TaskLink({ title, sub, checked, href }: { title: ReactNode; sub?: ReactNode; checked: boolean; href: string }) {
  return (
    <li className="border-b border-line">
      <Link href={href} className="-mx-3 flex min-h-12 items-center gap-3 rounded-card px-3 py-3 transition-colors duration-150 hover:bg-tint active:bg-lavender">
        <span
          aria-hidden
          className={`grid size-7 shrink-0 place-items-center rounded-label border-[1.5px] ${checked ? "border-primary bg-primary text-ground" : "border-muted bg-ground"}`}
        >
          {checked ? <Icon name="check" size={20} /> : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`text-body font-semibold ${checked ? "text-muted" : "text-ink"}`}>
            {title}
            <span className="sr-only">{checked ? ", done" : ", to do"}</span>
          </span>
          {sub ? <span className="text-small text-muted">{sub}</span> : null}
        </span>
      </Link>
    </li>
  );
}

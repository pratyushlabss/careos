"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";

/** Page title (Heading 1), optional back arrow and actions. Actions sit right on wide screens. */
export function PageHeader({
  title,
  back,
  actions,
  sub,
}: {
  title: ReactNode;
  back?: string | true;
  actions?: ReactNode;
  sub?: ReactNode;
}) {
  const router = useRouter();
  return (
    <header className="flex flex-col gap-2 pb-6">
      <div className="flex min-h-11 items-center gap-2">
        {back ? (
          back === true ? (
            <button type="button" onClick={() => router.back()} className="-ml-2 grid size-11 place-items-center rounded-card hover:bg-tint" aria-label="Go back">
              <Icon name="back" />
            </button>
          ) : (
            <Link href={back} className="-ml-2 grid size-11 place-items-center rounded-card hover:bg-tint" aria-label="Go back">
              <Icon name="back" />
            </Link>
          )
        ) : null}
        <h1 className="min-w-0 flex-1 text-h1 wide:text-h1-lg">{title}</h1>
        {actions ? <div className="flex shrink-0 items-center gap-3">{actions}</div> : null}
      </div>
      {sub ? <div className="text-body text-muted">{sub}</div> : null}
    </header>
  );
}

export function Section({ title, children, className = "", action, id }: { title?: ReactNode; children: ReactNode; className?: string; action?: ReactNode; id?: string }) {
  return (
    <section className={`flex flex-col ${className}`} aria-labelledby={id}>
      {title ? (
        <div className="flex items-baseline justify-between gap-3 pb-1">
          <h2 id={id} className="text-h2">
            {title}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** A list of rows separated by 1 px lines (Figma rows). */
export function Rows({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <ul className={`flex flex-col divide-y divide-line border-b border-line ${className}`}>{children}</ul>;
}

/** Figma list row: icon, title, subtitle, chevron. A link, a button, or plain. */
export function ListRow({
  icon,
  title,
  sub,
  href,
  onClick,
  trailing,
}: {
  icon?: IconName;
  title: ReactNode;
  sub?: ReactNode;
  href?: string;
  onClick?: () => void;
  trailing?: ReactNode;
}) {
  const inner = (
    <>
      {icon ? <Icon name={icon} className="text-primary" /> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-semibold">{title}</span>
        {sub ? <span className="text-small text-muted">{sub}</span> : null}
      </span>
      {trailing}
      {href || onClick ? <Icon name="next" className="text-ink transition-transform group-hover:translate-x-0.5" /> : null}
    </>
  );
  const cls = "group -mx-3 flex min-h-[76px] items-center gap-4 rounded-card px-3 py-4 text-left transition-colors";
  return (
    <li>
      {href ? (
        <Link href={href} className={`${cls} hover:bg-tint active:bg-lavender`}>
          {inner}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={`${cls} w-[calc(100%+24px)] hover:bg-tint active:bg-lavender`}>
          {inner}
        </button>
      ) : (
        <div className={cls}>{inner}</div>
      )}
    </li>
  );
}

/** Figma chips (Trends 3:368): radio-style choice, 44 px tall. */
export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
  look = "chips",
  className = "",
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  /** "segment" is the v2 filter: one tinted bar with the choice raised. For short, fixed sets. */
  look?: "chips" | "segment";
  className?: string;
}) {
  const segment = look === "segment";
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number) => {
    const n = (i + options.length) % options.length;
    onChange(options[n].value);
    refs.current[n]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={`flex ${segment ? "w-fit max-w-full overflow-x-auto rounded-card bg-tint p-1 [scrollbar-width:none]" : `gap-2 ${className.includes("flex-nowrap") ? "" : "flex-wrap"}`} ${className}`}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                move(i + 1);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                move(i - 1);
              }
            }}
            className={`min-h-11 shrink-0 whitespace-nowrap px-3.5 text-small transition-colors ${segment ? "rounded-chip font-semibold focus-visible:-outline-offset-3" : "rounded-card"} ${
              segment ? (on ? "bg-ground text-ink ring-1 ring-line" : "text-primary hover:bg-lavender") : on ? "bg-primary text-ground" : "bg-tint text-primary hover:bg-lavender active:bg-lavender active:inset-shadow-pressed"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Card({ children, className = "", tone = "tint" }: { children: ReactNode; className?: string; tone?: "tint" | "line" | "lavender" | "warn" | "bad" }) {
  const t = { tint: "bg-tint", line: "border border-ink bg-ground", lavender: "bg-lavender", warn: "bg-warn-tint", bad: "bg-bad-tint" }[tone];
  return <div className={`rounded-card p-4 ${t} ${className}`}>{children}</div>;
}

/** Small "Sample data" label shown whenever the app runs on made-up data. */
export function SampleBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-label border border-primary/30 bg-tint px-2 py-0.5 text-nav text-primary ${className}`} title="Made-up data for a sample person">
      <span className="size-1.5 rounded-full bg-primary" aria-hidden />
      Sample data
    </span>
  );
}

/** A modal sheet built on <dialog>: focus is trapped and Escape closes it. Slides up on phones. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="sheet-title"
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-panel bg-ground p-0 text-ink backdrop:bg-scrim open:animate-rise wide:m-auto wide:max-w-[480px] wide:rounded-panel"
    >
      <div className="flex flex-col gap-4 p-5 pb-8">
        <div className="flex items-center gap-3">
          <h2 id="sheet-title" className="flex-1 text-h2">
            {title}
          </h2>
          <button type="button" onClick={onClose} className="grid size-11 place-items-center rounded-card hover:bg-tint" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Inline notice for errors or confirmations from an action. Announced to screen readers. */
export function Notice({ tone = "bad", children, className = "" }: { tone?: "bad" | "good" | "warn"; children: ReactNode; className?: string }) {
  const t = { bad: "bg-bad-tint text-bad", good: "bg-good-tint text-good", warn: "bg-warn-tint text-warn" }[tone];
  const icon: IconName = tone === "good" ? "check" : tone === "warn" ? "alert" : "out-of-range";
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={`flex animate-rise items-start gap-2 rounded-card px-4 py-3 text-small ${t} ${className}`}>
      <Icon name={icon} size={20} className="mt-px" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export const DISCLAIMER = "MyCareOS explains results. It does not diagnose.";

export function Disclaimer({ className = "" }: { className?: string }) {
  return <p className={`text-small text-muted ${className}`}>{DISCLAIMER}</p>;
}

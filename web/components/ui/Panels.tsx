"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ProfileSwitcher } from "@/components/layout/AppShell";
import { resend } from "@/lib/care";
import { cleanName, plural } from "@/lib/format";
import { flushOutbox, useOutbox } from "@/lib/offline";
import { useProfile } from "@/lib/profile";

/** Figma Alert (15:493): tinted card, 24 px icon, bold title, Small text. `action` sits right on wide screens. */
export function Callout({ tone, icon, title, children, action, role }: {
  tone: "bad" | "warn" | "tint";
  icon?: IconName;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  role?: "alert" | "status";
}) {
  const bg = { bad: "bg-bad-tint", warn: "bg-warn-tint", tint: "bg-tint" }[tone];
  const fg = { bad: "text-bad", warn: "text-warn", tint: "text-primary" }[tone];
  return (
    <div role={role} className={`flex flex-col gap-3 rounded-card p-4 wide:flex-row wide:items-center ${bg}`}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Icon name={icon ?? (tone === "tint" ? "idea" : "alert")} className={fg} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-body font-semibold">{title}</p>
          {children ? <div className="text-small">{children}</div> : null}
        </div>
      </div>
      {action}
    </div>
  );
}

/** Figma lavender panel: radius 20, padding 20 / 16. */
export function Panel({ title, sub, tone = "lavender", children, className = "" }: { title: ReactNode; sub?: ReactNode; tone?: "lavender" | "tint"; children?: ReactNode; className?: string }) {
  return (
    <section className={`flex flex-col gap-4 rounded-panel px-4 py-5 wide:p-6 ${tone === "lavender" ? "bg-lavender" : "bg-tint"} ${className}`}>
      <div className="flex flex-col gap-1">
        <h2 className="text-h2">{title}</h2>
        {sub ? <p className="text-small">{sub}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** The 48 px tint "+" button at the end of a row (Track, Report explained). */
export function PlusButton({ label, onClick, href, done, disabled }: { label: string; onClick?: () => void; href?: string; done?: boolean; disabled?: boolean }) {
  const cls = "grid size-12 shrink-0 place-items-center rounded-card bg-tint text-primary transition-colors hover:bg-lavender active:bg-lavender active:inset-shadow-pressed disabled:cursor-default";
  if (href) return <Link href={href} aria-label={label} className={cls}><Icon name="plus" /></Link>;
  return (
    <button type="button" aria-label={done ? `${label}: added` : label} onClick={onClick} disabled={done || disabled} className={cls}>
      <Icon name={done ? "check" : "plus"} />
    </button>
  );
}

/** Whose record this is. Shown on every screen that saves something, so nothing is logged for the wrong person. */
export function ForPerson({ children }: { children?: ReactNode }) {
  const { profile, profiles } = useProfile();
  if (!profile) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-small text-muted">
      <span>
        For <span className="font-semibold text-ink">{cleanName(profile.name)}</span>
      </span>
      <span className="flex items-center gap-2">
        {profiles.length > 1 ? <ProfileSwitcher compact /> : null}
        {children}
      </span>
    </div>
  );
}

export function UrgentLink({ className = "" }: { className?: string }) {
  return (
    <ButtonLink kind="secondary" href="/urgent/" className={className}>
      Urgent help
    </ButtonLink>
  );
}

/** Shown after a log is kept on the phone because there is no connection. */
export function QueuedNote({ urgentHint = false }: { urgentHint?: boolean }) {
  return (
    <Callout tone="tint" icon="phone" title="Saved on this phone" role="status">
      You are offline. It will be sent when you are back online.
      {urgentHint ? (
        <>
          {" "}We have not checked it yet. If this could be an emergency,{" "}
          <Link href="/urgent/" className="text-primary underline underline-offset-4">
            open urgent help
          </Link>
          .
        </>
      ) : null}
    </Callout>
  );
}

/** Sends waiting logs when the app opens and whenever the connection returns. */
export function OutboxSync() {
  const waiting = useOutbox();
  const [urgent, setUrgent] = useState(false);
  const count = waiting.length;
  useEffect(() => {
    if (!count) return;
    const run = () =>
      void flushOutbox(async (q) => {
        const r = await resend(q);
        if (r?.urgent) setUrgent(true);
      });
    run();
    window.addEventListener("online", run);
    const timer = setInterval(run, 60_000);
    return () => {
      window.removeEventListener("online", run);
      clearInterval(timer);
    };
  }, [count]);

  if (!count && !urgent) return null;
  return (
    <div className="no-print flex flex-col gap-3 pb-4">
      {urgent ? (
        <Callout tone="bad" title="Something you logged may need urgent help" role="alert" action={<ButtonLink href="/urgent/">Get help now</ButtonLink>}>
          A log you wrote while offline described a warning sign, or a reading outside safe limits.
        </Callout>
      ) : null}
      {count ? <p role="status" className="text-small text-muted">{plural(count, "log")} waiting to be sent. Kept on this phone until then.</p> : null}
    </div>
  );
}

"use client";

import type { ReactNode } from "react";
import { useWaking } from "@/lib/useApi";
import { ButtonLink, Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { EmptyTube } from "@/components/health/Tube";

/** Skeleton rows (Figma Waking server 4:610): 140 x 16, full x 10, 90 x 16, repeated. */
export function Skeleton({ rows = 4, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div className="flex flex-col gap-10" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex animate-shimmer flex-col gap-3" style={{ animationDelay: `${i * 120}ms` }} aria-hidden>
          <span className="h-4 w-[140px] rounded-chip bg-line" />
          <span className="h-2.5 w-full rounded-chip bg-line" />
          <span className="h-4 w-[90px] rounded-chip bg-line" />
        </div>
      ))}
    </div>
  );
}

/** "Waking the server" card, shown after 4 seconds without a reply (BUILD.md Phase 3). */
export function WakingCard() {
  return (
    <div className="flex animate-rise flex-col gap-1 rounded-card bg-tint p-4" role="status" aria-live="polite">
      <h2 className="text-h2">Still loading</h2>
      <p className="text-body">This is taking longer than usual. Your results will appear here.</p>
    </div>
  );
}

/** Loading state for a screen: skeleton, plus the waking card once a request is slow. */
export function Loading({ rows = 4 }: { rows?: number }) {
  const waking = useWaking();
  return (
    <div className="flex flex-col gap-8">
      {waking ? <WakingCard /> : null}
      <Skeleton rows={rows} label={waking ? "This is taking longer than usual. Please wait." : "Loading"} />
    </div>
  );
}

/** Small banner for slow background requests (actions, not page loads). */
export function WakingBanner() {
  const waking = useWaking();
  if (!waking) return null;
  return (
    <div role="status" className="no-print fixed inset-x-4 top-4 z-50 mx-auto flex max-w-md animate-rise items-center gap-3 rounded-card bg-ink px-4 py-3 text-small text-ground">
      <span className="size-2 animate-shimmer rounded-full bg-lavender" aria-hidden />
      This is taking longer than usual. Please wait.
    </div>
  );
}

export function ErrorState({ message, onRetry, title = "We could not load this" }: { message: string; onRetry?: () => void; title?: string }) {
  return (
    <div role="alert" className="flex animate-rise flex-col items-start gap-3 rounded-card bg-bad-tint p-4">
      <div className="flex items-center gap-2 text-bad">
        <Icon name="out-of-range" />
        <h2 className="text-h2">{title}</h2>
      </div>
      <p className="text-body">{message}</p>
      {onRetry ? (
        <Button kind="secondary" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/** Figma No results yet (4:655). */
/** With no person yet (a new account), the next step is adding one; after that, a report. */
export function NoResults({ noPerson = false }: { noPerson?: boolean }) {
  return (
    <div className="flex animate-rise flex-col gap-6">
      <div className="grid h-[190px] place-items-center rounded-card bg-lavender">
        <EmptyTube />
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-h1">{noPerson ? "Add a person first" : "Add your first report"}</h2>
        <p className="text-body">Your results will show here with their normal range. Trends start once a test has three results.</p>
      </div>
      <ButtonLink href={noPerson ? "/profiles/" : "/upload/"} full className="wide:w-auto wide:self-start">
        {noPerson ? "Add a person" : "Add a report"}
      </ButtonLink>
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex animate-rise flex-col items-start gap-2 rounded-card bg-tint p-4">
      <h2 className="text-h2">{title}</h2>
      {children ? <div className="text-body text-muted">{children}</div> : null}
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  );
}

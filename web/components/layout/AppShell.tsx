"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api, errorText, setDemoToken, signOut, USE_SAMPLE } from "@/lib/api";
import { cleanName } from "@/lib/format";
import { ProfileProvider, useProfile } from "@/lib/profile";
import { supabaseEnabled } from "@/lib/supabase";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { BottomNav, SideNav } from "@/components/layout/Nav";
import { ErrorState, Loading, WakingBanner } from "@/components/ui/States";
import { Disclaimer, Notice, SampleBadge, Sheet } from "@/components/ui";
import { RouteTransition } from "@/components/layout/RouteTransition";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ProfileProvider>
      <a href="#main" className="sr-only z-50 rounded-card bg-primary px-4 py-3 text-ground focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <WakingBanner />
      <div className="flex min-h-dvh">
        <SideNav footer={<ShellFooter />} />
        <div className="flex min-w-0 flex-1 flex-col">
          {USE_SAMPLE ? (
            <div className="no-print flex justify-end px-4 pt-3 wide:hidden">
              <SampleBadge />
            </div>
          ) : null}
          <main id="main" className="mx-auto flex w-full max-w-page flex-1 flex-col px-4 pb-10 pt-4 wide:px-12 wide:pb-12 wide:pt-10">
            <Gate>
              <RouteTransition>{children}</RouteTransition>
            </Gate>
          </main>
          <footer className="no-print mx-auto w-full max-w-page px-4 pb-28 wide:px-12 wide:pb-8">
            <Disclaimer />
          </footer>
        </div>
      </div>
      <BottomNav />
    </ProfileProvider>
  );
}

function ShellFooter() {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-3 px-3">
      {USE_SAMPLE ? <SampleBadge className="self-start" /> : null}
      <button
        type="button"
        onClick={async () => {
          await signOut();
          router.push("/");
        }}
        className="flex min-h-11 items-center gap-3 rounded-card text-small text-muted hover:text-ink"
      >
        <Icon name="signout" size={20} />
        {USE_SAMPLE ? "Back to the start" : "Sign out"}
      </button>
    </div>
  );
}

/** Shows the page only once someone is signed in and a profile is loaded. */
function Gate({ children }: { children: ReactNode }) {
  const { loading, error, signedIn, refresh, profiles } = useProfile();
  if (loading && !profiles.length) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={refresh} />;
  if (signedIn === false) return <SignedOut />;
  return <>{children}</>;
}

function SignedOut() {
  const { refresh } = useProfile();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="flex max-w-read flex-col gap-4">
      <h1 className="text-h1">Open the demo to continue</h1>
      <p className="text-body">Your session has ended or you have not signed in on this device.</p>
      {err ? <Notice>{err}</Notice> : null}
      <div className="flex flex-wrap gap-3">
        <Button
          kind="on-colour"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              const { token } = await api.demoSignIn();
              setDemoToken(token);
              await refresh();
            } catch (e) {
              setErr(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Open the demo
        </Button>
        {supabaseEnabled ? (
          <ButtonLink kind="secondary" href="/#sign-in">
            Sign in
          </ButtonLink>
        ) : null}
      </div>
    </div>
  );
}

/** Profile switcher: "Switch" on phones, "Switch person" on wide screens (Figma 3:111, 5:339). */
export function ProfileSwitcher({ compact = false }: { compact?: boolean }) {
  const { profiles, profile, select } = useProfile();
  const [open, setOpen] = useState(false);
  if (profiles.length < 2) {
    return compact ? null : (
      <ButtonLink kind="secondary" href="/profiles/">
        Add a person
      </ButtonLink>
    );
  }
  return (
    <>
      <Button kind={compact ? "quiet" : "secondary"} onClick={() => setOpen(true)} className={compact ? "min-h-11 px-3 text-small" : ""} aria-haspopup="dialog">
        {compact ? "Switch" : "Switch person"}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Whose results?">
        <ul className="flex flex-col gap-2" role="list">
          {profiles.map((p) => {
            const on = p.id === profile?.id;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    select(p.id);
                    setOpen(false);
                  }}
                  className={`flex min-h-14 w-full items-center gap-3 rounded-card px-4 text-left transition-colors ${
                    on ? "bg-primary text-ground" : "bg-tint hover:bg-lavender"
                  }`}
                >
                  <span className="flex flex-1 flex-col">
                    <span className="text-body font-semibold">{cleanName(p.name)}</span>
                    <span className={`text-small ${on ? "opacity-85" : "text-muted"}`}>
                      {p.relation === "self" ? "You" : p.relation[0].toUpperCase() + p.relation.slice(1)}
                      {p.age ? `, ${p.age}` : ""}
                    </span>
                  </span>
                  {on ? <Icon name="check" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
        <ButtonLink kind="secondary" href="/profiles/" onClick={() => setOpen(false)}>
          Manage family profiles
        </ButtonLink>
      </Sheet>
    </>
  );
}

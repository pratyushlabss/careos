"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { TubeRack3D } from "@/components/three/TubeRack3D";
import { Closing, ForDoctors, HowItWorks, Safety, SiteFooter } from "@/features/marketing/Sections";
import { Notice, SampleBadge } from "@/components/ui";
import { api, errorText, setDemoToken, USE_SAMPLE } from "@/lib/api";
import { getSupabase, supabaseEnabled } from "@/lib/supabase";
import { useSearchParam, useWide } from "@/lib/useApi";

/**
 * Example stories for the marketing rack, from docs/prototype/app.js. These are the made-up sample
 * person's results, shown to explain how the rack reads. They are not claims about any real patient.
 */
interface Story {
  key: string;
  chip: string;
  unit: string;
  limit: number;
  flag: "above" | "below";
  decimals: number;
  cap: "purple" | "gold" | "grey";
  values: number[];
  /** Scale and borderline edge from docs/prototype/app.js. */
  min: number;
  max: number;
  edge?: number;
  shelf: string;
  turned: [string, string];
}
const DATES = ["Dec 2024", "Dec 2025", "Jun 2026", "Dec 2026"];
const STORIES: Story[] = [
  {
    key: "hba1c", chip: "HbA1c", unit: "%", limit: 5.6, flag: "above", decimals: 1, cap: "purple", values: [5.5, 5.6, 5.9, 6.2], min: 4.6, max: 6.8, edge: 6.4,
    shelf: "Each tube is one report. For HbA1c, blood above the shelf means the result is over the normal limit of 5.6%.",
    turned: ["HbA1c passed the limit in June", "It went from 5.5% to 6.2% in two years and is now borderline. This is not a diagnosis, so talk to your doctor."],
  },
  {
    key: "ldl", chip: "LDL cholesterol", unit: " mg/dL", limit: 129, flag: "above", decimals: 0, cap: "gold", values: [142, 131, 127, 118], min: 90, max: 175, edge: 159,
    shelf: "For LDL cholesterol, blood above the shelf means the result is over the usual limit of 129 mg/dL.",
    turned: ["LDL came back under the limit", "It went from 142 to 118 mg/dL in two years. Steady results are worth knowing too."],
  },
  {
    key: "hb", chip: "Haemoglobin", unit: " g/dL", limit: 12, flag: "below", decimals: 1, cap: "purple", values: [12.6, 12.4, 12.1, 11.4], min: 10, max: 16,
    shelf: "Haemoglobin has a lower limit. Blood below the shelf means the result is under the usual 12.0 g/dL for women.",
    turned: ["Haemoglobin dropped below the limit", "It fell from 12.6 to 11.4 g/dL over two years. This is not a diagnosis, so talk to your doctor."],
  },
  {
    key: "glucose", chip: "Fasting glucose", unit: " mg/dL", limit: 99, flag: "above", decimals: 0, cap: "grey", values: [92, 94, 95, 96], min: 60, max: 140, edge: 125,
    shelf: "For fasting glucose, blood above the shelf means the result is over the usual limit of 99 mg/dL.",
    turned: ["Fasting glucose stayed in range", "It moved from 92 to 96 mg/dL in two years, still under the limit of 99."],
  },
];

const limitLabel = (s: Story) => `Normal ${s.flag === "below" ? "from" : "up to"} ${s.limit}${s.unit === "%" ? "%" : ""}`;
const statusOf = (s: Story) => (v: number): "in" | "bo" | "out" =>
  s.flag === "below" ? (v < s.limit ? "out" : "in") : v <= s.limit ? "in" : s.edge !== undefined && v <= s.edge ? "bo" : "out";
const FIRST_STATUS = statusOf(STORIES[0]);
const tubesOf = (s: Story) => s.values.map((value, i) => ({ value, date: DATES[i] }));

export default function Landing() {
  const router = useRouter();
  const deleted = useSearchParam("deleted") === "1";
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [story, setStory] = useState(STORIES[0]);
  const [step, setStep] = useState(0);
  const [view, setView] = useState(0);
  const storyRef = useRef<HTMLElement>(null);
  const wide = useWide();
  const storyStatus = useMemo(() => statusOf(story), [story]);

  // Scrolling moves the camera from view 0 to 2 (docs/prototype/app.js onScroll).
  useEffect(() => {
    const onScroll = () => {
      const el = storyRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - innerHeight)));
      setStep(p < 0.28 ? 0 : p < 0.66 ? 1 : 2);
      setView(p < 0.15 ? 0 : p < 0.4 ? (p - 0.15) / 0.25 : p < 0.6 ? 1 : p < 0.85 ? 1 + (p - 0.6) / 0.25 : 2);
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  async function openDemo() {
    setBusy(true);
    setErr(null);
    try {
      if (!USE_SAMPLE) {
        const { token } = await api.demoSignIn();
        setDemoToken(token);
      }
      router.push("/home/");
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  }

  const demo = (label = "Open the demo") => (
    <Button kind="on-colour" onClick={openDemo} busy={busy}>
      {label}
    </Button>
  );

  return (
    <div className="min-h-dvh bg-lavender text-ink">
      <header className="sticky top-0 z-20 bg-lavender">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-5 py-4 wide:px-12">
          <span className="flex items-center gap-3">
            <span className="text-h2 text-primary-deep">MyCareOS</span>
            {USE_SAMPLE ? <SampleBadge className="bg-ground" /> : null}
          </span>
          <nav aria-label="Page" className="flex items-center gap-1">
            {[
              ["#how", "How it works"],
              ["#safety", "Safety"],
              ["#doctors", "For doctors"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="hidden min-h-11 items-center rounded-card px-3 text-small hover:bg-tint wide:inline-flex">
                {label}
              </a>
            ))}
            <Button kind="secondary" className="ml-2 max-wide:hidden" onClick={openDemo} busy={busy}>
              Open the demo
            </Button>
          </nav>
        </div>
      </header>

      {deleted ? (
        <div className="mx-auto max-w-[1240px] px-5 wide:px-12">
          <Notice tone="good">Everything was deleted.</Notice>
        </div>
      ) : null}

      <main id="main">
        {/* ---------- Phone welcome (Figma 3:77) ---------- */}
        <div className="wide:hidden">
          <div className="mx-auto flex max-w-[480px] flex-col gap-6 px-5 pb-12">
            {wide === false ? (
            <TubeRack3D
              tubes={tubesOf(STORIES[0])}
              limit={5.6}
              limitLabel={limitLabel(STORIES[0])}
              unit="%"
              decimals={1}
              cap="purple"
              min={4.6}
              max={6.8}
              status={FIRST_STATUS}
              className="-mx-5 h-[380px]"
            />
            ) : (
              <div className="h-[380px]" aria-hidden />
            )}
            <h1 className="text-display">See how your health is changing</h1>
            <p className="text-body">Upload your lab reports. MyCareOS lines up every result and explains it in plain words.</p>
            {err ? <Notice>{err}</Notice> : null}
            <div className="flex flex-col gap-3">
              <Button kind="on-colour" full onClick={openDemo} busy={busy}>
                Open the demo
              </Button>
              {supabaseEnabled ? <SignIn /> : null}
            </div>
            <p className="text-small">The demo uses a made-up patient. MyCareOS explains results. It does not diagnose.</p>
          </div>
        </div>

        {/* ---------- Desktop 3D story (Figma 7:74, 7:103, 7:127) ---------- */}
        <section ref={storyRef} aria-label="How the tube picture works" className="relative hidden h-[300dvh] wide:block">
          <div className="sticky top-0 h-dvh overflow-hidden">
            <div className="absolute inset-0">
            {wide ? (
            <TubeRack3D
              tubes={tubesOf(story)}
              limit={story.limit}
              limitLabel={limitLabel(story)}
              unit={story.unit.trim()}
              decimals={story.decimals}
              cap={story.cap}
              flag={story.flag}
              min={story.min}
              max={story.max}
              status={storyStatus}
              view={view}
              className="h-full"
            />
            ) : null}
            </div>
            <div className="pointer-events-none relative mx-auto flex h-full max-w-[1240px] items-center px-12">
              <div className="pointer-events-auto grid w-[440px]">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className={`col-start-1 row-start-1 flex flex-col gap-5 transition-opacity duration-300 ${step === i ? "opacity-100" : "pointer-events-none opacity-0"}`}
                    aria-hidden={step !== i}
                    inert={step !== i}
                  >
                    {i === 0 ? (
                      <>
                        <h1 className="text-display-lg">See how your health is changing</h1>
                        <p className="text-body">Upload your lab reports. MyCareOS lines up every result, shows what moved, and explains it in plain words.</p>
                        {err ? <Notice>{err}</Notice> : null}
                        <div className="flex flex-wrap gap-3">
                          {demo()}
                          {supabaseEnabled ? <SignIn compact /> : null}
                        </div>
                        <p className="text-small">Drag the tubes, or pick a test. All results belong to a made-up patient.</p>
                      </>
                    ) : i === 1 ? (
                      <>
                        <h2 className="text-h1-lg">The green shelf is the normal limit</h2>
                        <p className="text-body">{story.shelf}</p>
                      </>
                    ) : (
                      <>
                        <h2 className="text-h1-lg">{story.turned[0]}</h2>
                        <p className="text-body">{story.turned[1]}</p>
                        <div>{demo("See it in the app")}</div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="absolute bottom-8 right-0 left-0 mx-auto flex max-w-[1240px] justify-end px-12">
              <div role="radiogroup" aria-label="Choose a test to show" className="flex flex-wrap justify-end gap-2">
                {STORIES.map((s) => {
                  const on = s.key === story.key;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setStory(s)}
                      className={`min-h-11 rounded-chip px-3.5 text-small font-semibold transition-colors ${on ? "bg-primary text-ground" : "bg-ground text-ink hover:bg-tint"}`}
                    >
                      {s.chip}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <HowItWorks />
        <Safety />
        <ForDoctors cta={demo()} />
        <Closing cta={demo()} />
      </main>
      <SiteFooter />
    </div>
  );
}

/** Email sign-in through Supabase, shown only when it is configured. */
function SignIn({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open) {
    return (
      <Button kind="secondary" full={!compact} onClick={() => setOpen(true)} id="sign-in">
        Sign in
      </Button>
    );
  }
  if (sent) return <Notice tone="good">Check your email for a sign-in link.</Notice>;
  return (
    <form
      className="flex w-full flex-col gap-3 rounded-card bg-ground p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const sb = getSupabase();
        if (!sb) return;
        setBusy(true);
        setErr(null);
        const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/home/` } });
        setBusy(false);
        if (error) setErr(error.message);
        else setSent(true);
      }}
    >
      <Field label="Email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
      {err ? <Notice>{err}</Notice> : null}
      <Button type="submit" busy={busy} full>
        Email me a sign-in link
      </Button>
    </form>
  );
}

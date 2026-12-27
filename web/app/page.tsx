"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StatusLabel } from "@/components/health/StatusLabel";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { HeroTubes, type HeroTest } from "@/components/three/HeroTubes";
import { Closing, HowItWorks, Safety, SiteFooter, TryIt } from "@/features/marketing/Sections";
import { Notice, SampleBadge, Sheet } from "@/components/ui";
import { api, errorText, setDemoToken, USE_SAMPLE } from "@/lib/api";
import { loadSupabase, supabaseEnabled } from "@/lib/supabase";
import { useHash, useSearchParam } from "@/lib/useApi";

/**
 * Example stories for the marketing rack (MyCareOS v2). These are the made-up sample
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

const show = (s: Story, v: number) => `${v.toFixed(s.decimals)}${s.unit}`;
const limitLabel = (s: Story) => `Normal ${s.flag === "below" ? "from" : "up to"} ${s.limit}${s.unit === "%" ? "%" : ""}`;
const statusOf = (s: Story, v: number): "in" | "bo" | "out" => (s.flag === "below" ? (v < s.limit ? "out" : "in") : v <= s.limit ? "in" : s.edge !== undefined && v <= s.edge ? "bo" : "out");
const STATUS = { in: "in_range", bo: "borderline", out: "out_of_range" } as const;

export default function Landing() {
  const router = useRouter();
  const deleted = useSearchParam("deleted") === "1";
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // "/#sign-in" (from a signed-out page) opens the form straight away.
  const hash = useHash();
  const [signIn, setSignIn] = useState<boolean | null>(null);
  const signInOpen = signIn ?? (supabaseEnabled && hash === "sign-in");
  const [story, setStory] = useState(STORIES[0]);
  const [focus, setFocus] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [view, setView] = useState(0);
  const storyRef = useRef<HTMLElement>(null);
  const test = useMemo<HeroTest>(() => ({ values: story.values, limit: story.limit, min: story.min, max: story.max, cap: story.cap }), [story]);

  // The free server sleeps when nobody uses it. Wake it while the visitor reads, so the demo opens sooner.
  useEffect(() => {
    if (!USE_SAMPLE) api.health().catch(() => {});
  }, []);

  // Scrolling moves the camera from overview, to straight on, to turned. Moving to another step closes the close-up.
  useEffect(() => {
    let last = 0;
    const onScroll = () => {
      const el = storyRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - innerHeight)));
      const n = p < 0.28 ? 0 : p < 0.66 ? 1 : 2;
      if (n !== last) setFocus(null);
      last = n;
      setStep(n);
      setView(p < 0.15 ? 0 : p < 0.4 ? (p - 0.15) / 0.25 : p < 0.6 ? 1 : p < 0.85 ? 1 + (p - 0.6) / 0.25 : 2);
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
    };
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
  const pick = useCallback((i: number) => setFocus((f) => (f === i ? null : i)), []);
  const demo = (label = "Open the demo") => (
    <Button kind="on-colour" onClick={openDemo} busy={busy}>
      {label}
    </Button>
  );

  const active = focus !== null ? 3 : step;
  const v = focus !== null ? story.values[focus] : 0;
  const change = focus ? +(v - story.values[focus - 1]).toFixed(1) : 0;
  const steps = [
    <>
      <h1 className="text-display text-balance wide:text-display-lg">See how your health is changing</h1>
      <p className="text-body">Upload your lab reports. MyCareOS lines up every result, shows what moved, and explains it in plain words.</p>
      {err ? <Notice>{err}</Notice> : null}
      <div className="flex flex-wrap gap-3">{demo()}</div>
      <p className="text-small">Tap a tube to look closer, or drag to turn them. All results belong to a made-up patient.</p>
    </>,
    <>
      <h2 className="text-h1 text-balance wide:text-h1-lg">The green shelf is the normal limit</h2>
      <p className="text-body">{story.shelf}</p>
    </>,
    <>
      <h2 className="text-h1 text-balance wide:text-h1-lg">{story.turned[0]}</h2>
      <p className="text-body">{story.turned[1]}</p>
      <div>{demo("See it in the app")}</div>
    </>,
    focus !== null ? (
      <>
        <h2 className="text-h1">
          {story.chip}, {DATES[focus]}
        </h2>
        <p className="text-display-lg tabular-nums wide:text-[96px] wide:leading-none">
          {v.toFixed(story.decimals)}
          <span className="text-value">{story.unit}</span>
        </p>
        <StatusLabel className="self-start" status={STATUS[statusOf(story, v)]} />
        <p className="text-body">
          {limitLabel(story)}.{" "}
          {focus ? (change ? `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} since ${DATES[focus - 1]}.` : `The same as ${DATES[focus - 1]}.`) : "The first report."}
        </p>
        <div>
          <Button kind="on-colour" onClick={() => setFocus(null)}>
            Show all four tubes
          </Button>
        </div>
      </>
    ) : null,
  ];

  return (
    <div className="min-h-dvh bg-lavender text-ink" onKeyDown={(e) => e.key === "Escape" && setFocus(null)}>
      <main id="main">
        <section ref={storyRef} aria-label="How MyCareOS shows change" className="relative h-[320svh]">
          <div className="sticky top-0 h-svh min-h-[640px] overflow-hidden wide:min-h-[560px]">
            <HeroTubes test={test} dates={DATES} show={(x) => `${x.toFixed(story.decimals)}${story.unit === "%" ? "%" : ""}`} full={(x) => show(story, x)} status={(x) => statusOf(story, x)} limitText={limitLabel(story)} view={view} focus={focus} onPick={pick} />

            <div className="pointer-events-none relative mx-auto h-full max-w-[1240px] px-4 wide:px-12">
              {steps.map((s, i) => (
                <div
                  key={i}
                  inert={active !== i}
                  className={`absolute inset-x-4 bottom-[88px] flex flex-col gap-3 transition-opacity duration-300 wide:inset-x-auto wide:top-1/2 wide:bottom-auto wide:left-12 wide:w-[min(470px,40vw)] wide:-translate-y-1/2 wide:gap-5 ${active === i ? "opacity-100 [&_a]:pointer-events-auto [&_button]:pointer-events-auto" : "invisible opacity-0"}`}
                >
                  {s}
                </div>
              ))}
            </div>

            <div className="absolute inset-x-0 bottom-5">
              <div role="radiogroup" aria-label="Choose a test to show" className="mx-auto flex max-w-[1240px] gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] wide:justify-end wide:px-12">
                {STORIES.map((s) => (
                  <button key={s.key} type="button" role="radio" aria-checked={s.key === story.key} onClick={() => setStory(s)} className={`min-h-11 shrink-0 rounded-card px-3.5 text-small font-semibold transition-colors ${s.key === story.key ? "bg-primary text-ground" : "bg-ground text-ink hover:bg-tint"}`}>
                    {s.chip}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <TryIt cta={demo()} />
        <HowItWorks />
        <Safety />
        <Closing cta={demo()} />
      </main>
      <SiteFooter />

      {/* After main in the page, on top of the story on screen. */}
      <header className="absolute inset-x-0 top-0 z-20">
        <div className="mx-auto flex max-w-[1240px] items-center gap-2 px-4 py-4 wide:px-12">
          <span className="mr-auto flex items-center gap-3">
            <span className="text-h2 text-primary-deep">MyCareOS</span>
            {USE_SAMPLE ? <SampleBadge className="bg-ground" /> : null}
          </span>
          <nav aria-label="Page" className="flex items-center gap-1">
            {[
              ["#try", "Try it"],
              ["#how", "How it works"],
              ["#safety", "Safety"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="hidden min-h-11 items-center rounded-card px-3 text-body hover:bg-tint wide:inline-flex">
                {label}
              </a>
            ))}
          </nav>
          {supabaseEnabled ? (
            <Button kind="secondary" onClick={() => setSignIn(true)}>
              Sign in
            </Button>
          ) : null}
        </div>
        {deleted ? (
          <div className="mx-auto max-w-[1240px] px-4 wide:px-12">
            <Notice tone="good">Everything was deleted.</Notice>
          </div>
        ) : null}
      </header>

      <Sheet open={signInOpen} onClose={() => setSignIn(false)} title="Sign in">
        <SignIn />
      </Sheet>
    </div>
  );
}

/** Email sign-in through Supabase, shown only when it is configured. */
function SignIn() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (sent) return <Notice tone="good">Check your email for a sign-in link.</Notice>;
  return (
    <form
      className="flex w-full flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        try {
          const sb = await loadSupabase();
          if (!sb) return;
          const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/home/` } });
          if (error) setErr(error.message);
          else setSent(true);
        } catch {
          setErr("We could not start the sign-in. Check your connection and try again.");
        } finally {
          setBusy(false);
        }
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

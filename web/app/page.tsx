"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { TubeRack, type RackTube } from "@/components/TubeRack";
import { Notice, SampleBadge } from "@/components/ui";
import { api, errorText, setDemoToken, USE_SAMPLE } from "@/lib/api";
import { getSupabase, supabaseEnabled } from "@/lib/supabase";
import { useSearchParam } from "@/lib/useApi";

/**
 * Example stories for the marketing rack. These are the made-up sample person's results, shown to
 * explain how the rack reads. They are not claims about any real patient or outcome.
 */
interface Story {
  key: string;
  chip: string;
  name: string;
  unit: string;
  limit: number;
  flag: "above" | "below";
  decimals: number;
  tubes: RackTube[];
  shelf: string;
  turned: [string, string];
}
const STORIES: Story[] = [
  {
    key: "hba1c", chip: "HbA1c", name: "HbA1c", unit: "%", limit: 5.6, flag: "above", decimals: 1,
    tubes: [
      { value: 5.5, month: "Dec", year: "2024" }, { value: 5.6, month: "Dec", year: "2025" },
      { value: 5.9, month: "Jun", year: "2026" }, { value: 6.2, month: "Dec", year: "2026" },
    ],
    shelf: "Each tube is one report. For HbA1c, blood above the shelf means the result is over the normal limit of 5.6%.",
    turned: ["HbA1c passed the limit in June", "It went from 5.5% to 6.2% in two years and is now borderline. This is not a diagnosis, so talk to your doctor."],
  },
  {
    key: "ldl", chip: "LDL cholesterol", name: "LDL cholesterol", unit: "mg/dL", limit: 129, flag: "above", decimals: 0,
    tubes: [
      { value: 112, month: "Dec", year: "2024" }, { value: 117, month: "Dec", year: "2025" },
      { value: 127, month: "Jun", year: "2026" }, { value: 118, month: "Dec", year: "2026" },
    ],
    shelf: "For LDL cholesterol, blood above the shelf means the result is over the usual limit of 129 mg/dL.",
    turned: ["LDL stayed under the limit", "It came close in June at 127 and dropped back to 118 in December. Steady results are worth knowing too."],
  },
  {
    key: "hb", chip: "Haemoglobin", name: "Haemoglobin", unit: "g/dL", limit: 12, flag: "below", decimals: 1,
    tubes: [
      { value: 12.4, month: "Dec", year: "2024" }, { value: 12.1, month: "Dec", year: "2025" },
      { value: 11.8, month: "Jun", year: "2026" }, { value: 11.4, month: "Dec", year: "2026" },
    ],
    shelf: "Haemoglobin has a lower limit. Blood below the shelf means the result is under the usual 12.0 g/dL for women.",
    turned: ["Haemoglobin dropped below the limit", "It fell from 12.4 to 11.4 g/dL over two years. This is not a diagnosis, so talk to your doctor."],
  },
  {
    key: "glucose", chip: "Fasting glucose", name: "Fasting glucose", unit: "mg/dL", limit: 99, flag: "above", decimals: 0,
    tubes: [
      { value: 95, month: "Dec", year: "2024" }, { value: 99, month: "Dec", year: "2025" },
      { value: 104, month: "Jun", year: "2026" }, { value: 112, month: "Dec", year: "2026" },
    ],
    shelf: "For fasting glucose, blood above the shelf means the result is over the usual limit of 99 mg/dL.",
    turned: ["Fasting glucose passed the limit in June", "It went from 95 to 112 mg/dL in two years, alongside a rising HbA1c. Talk to your doctor about both."],
  },
];

const YAW = [0.35, 0, 1];

export default function Landing() {
  const router = useRouter();
  const deleted = useSearchParam("deleted") === "1";
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [story, setStory] = useState(STORIES[0]);
  const [step, setStep] = useState(0);
  const steps = useRef<(HTMLElement | null)[]>([]);

  // The rack turns as each story step scrolls into the middle of the screen.
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setStep(Number((e.target as HTMLElement).dataset.step));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    steps.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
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

  const rackTitle = (s: Story) =>
    `${s.name} results as blood tubes: ${s.tubes.map((t) => `${t.month} ${t.year} ${t.value}${s.unit === "%" ? "%" : ` ${s.unit}`}`).join(", ")}. Normal ${s.flag === "below" ? "from" : "up to"} ${s.limit} ${s.unit}.`;

  return (
    <div className="min-h-dvh bg-lavender text-ink">
      {/* ---------- Top bar ---------- */}
      <header className="sticky top-0 z-20 bg-lavender/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-5 py-4 wide:px-12">
          <span className="flex items-center gap-3">
            <span className="text-h2 text-primary-deep">MyCareOS</span>
            {USE_SAMPLE ? <SampleBadge className="bg-ground" /> : null}
          </span>
          <Button kind="secondary" className="max-wide:hidden" onClick={openDemo} busy={busy}>
            Open the demo
          </Button>
        </div>
      </header>

      {deleted ? (
        <div className="mx-auto max-w-[1200px] px-5 wide:px-12">
          <Notice tone="good">Everything was deleted.</Notice>
        </div>
      ) : null}

      {/* ---------- Phone welcome (Figma 3:77) ---------- */}
      <main className="wide:hidden">
        <div className="mx-auto flex max-w-[480px] flex-col gap-6 px-5 pb-10">
          <TubeRack tubes={STORIES[0].tubes} limit={5.6} unit="%" yaw={0} title={rackTitle(STORIES[0])} className="-mx-2 animate-rise" />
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
          <PhoneSteps />
        </div>
      </main>

      {/* ---------- Desktop story (Figma 7:74, 7:103, 7:127) ---------- */}
      <main className="hidden wide:block">
        <div className="mx-auto grid max-w-[1200px] grid-cols-[minmax(0,440px)_minmax(0,1fr)] gap-12 px-12">
          <div>
            {[0, 1, 2].map((i) => (
              <section
                key={i}
                ref={(el) => {
                  steps.current[i] = el;
                }}
                data-step={i}
                className={`flex min-h-[86dvh] flex-col justify-center gap-5 transition-opacity duration-300 ${step === i ? "opacity-100" : "opacity-40"}`}
                aria-current={step === i ? "step" : undefined}
              >
                {i === 0 ? (
                  <>
                    <h1 className="text-display-lg">See how your health is changing</h1>
                    <p className="text-body">Upload your lab reports. MyCareOS lines up every result, shows what moved, and explains it in plain words.</p>
                    {err ? <Notice>{err}</Notice> : null}
                    <div className="flex flex-wrap gap-3">
                      <Button kind="on-colour" onClick={openDemo} busy={busy}>
                        Open the demo
                      </Button>
                      {supabaseEnabled ? <SignIn compact /> : null}
                    </div>
                    <p className="text-small">The demo uses a made-up patient. MyCareOS explains results. It does not diagnose.</p>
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
                    <div>
                      <Button kind="on-colour" onClick={openDemo} busy={busy}>
                        See it in the app
                      </Button>
                    </div>
                  </>
                )}
              </section>
            ))}
          </div>

          <div className="relative">
            <div className="sticky top-[72px] flex h-[calc(100dvh-72px)] flex-col justify-center gap-6 pb-6">
              <TubeRack
                tubes={story.tubes}
                limit={story.limit}
                unit={story.unit}
                decimals={story.decimals}
                flag={story.flag}
                yaw={YAW[step]}
                title={rackTitle(story)}
                className="mx-auto w-full max-w-[640px]"
              />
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
                      className={`min-h-11 rounded-chip px-3.5 text-small transition-colors ${on ? "bg-primary text-ground" : "bg-ground text-ink hover:bg-tint"}`}
                    >
                      {s.chip}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <section className="mx-auto max-w-[1200px] px-12 pb-20 pt-10">
          <h2 className="pb-8 text-h1-lg">What MyCareOS does</h2>
          <Features />
        </section>
      </main>

      <footer className="border-t border-primary/15">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-5 py-6 text-small wide:flex-row wide:justify-between wide:px-12">
          <span>MyCareOS explains results. It does not diagnose.</span>
          <span className="text-muted">In an emergency call 112 (India) or 000 (Australia).</span>
        </div>
      </footer>
    </div>
  );
}

const FEATURES = [
  { title: "Reads your report", text: "Take a photo or choose a PDF. You check every value before it is saved." },
  { title: "Shows the range", text: "Every result sits on a bar with its usual range, so you can see where it falls." },
  { title: "Spots what moved", text: "Trends show when a result crosses a limit, and alerts put the most serious first." },
  { title: "Shares with your doctor", text: "Send a read-only summary that ends when you choose. Turn it off any time." },
];

function Features() {
  return (
    <ul className="grid grid-cols-2 gap-4 wide:grid-cols-4">
      {FEATURES.map((f) => (
        <li key={f.title} className="flex flex-col gap-2 rounded-card bg-ground/70 p-5">
          <h3 className="text-h2">{f.title}</h3>
          <p className="text-body">{f.text}</p>
        </li>
      ))}
    </ul>
  );
}

function PhoneSteps() {
  return (
    <section aria-labelledby="how-h" className="flex flex-col gap-3 pt-4">
      <h2 id="how-h" className="text-h2">
        What MyCareOS does
      </h2>
      <ul className="flex flex-col gap-3">
        {FEATURES.map((f) => (
          <li key={f.title} className="rounded-card bg-ground/70 p-4">
            <h3 className="text-body font-semibold">{f.title}</h3>
            <p className="text-small">{f.text}</p>
          </li>
        ))}
      </ul>
    </section>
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

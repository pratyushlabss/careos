"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MarkerRow } from "@/components/health/MarkerRow";
import { StatusLabel } from "@/components/health/StatusLabel";
import { BodyScene } from "@/components/three/Scenes";
import { Chips } from "@/components/ui";
import type { BodyRow } from "@/lib/three/v2/body";

/**
 * Marketing sections below the 3D story (MyCareOS v2, Figma 5:166): Try it, How it works, Safety, Closing, Footer.
 * The small previews are real app components with the made-up sample person's values. Nothing here
 * is a review, a user number or a medical claim.
 */
const WRAP = "mx-auto w-full max-w-[1240px] px-5 wide:px-12";

/** The sample person's results, as pins on their ranges (0 to 1). Vitamins has none yet, as in the design. */
const AREAS = ["Diabetes", "Heart", "Blood", "Vitamins"];
const ROWS: BodyRow[] = [
  { name: "HbA1c", area: "Diabetes", status: "bo", at: 0.727, from: 0, to: 0.455, edge: 0.818 },
  { name: "Fasting glucose", area: "Diabetes", status: "in", at: 0.45, from: 0.125, to: 0.4875, edge: 0.8125 },
  { name: "LDL", area: "Heart", status: "in", at: 0.329, from: 0, to: 0.459, edge: 0.812 },
  { name: "Haemoglobin", area: "Blood", status: "out", at: 0.233, from: 0.333, to: 0.833, edge: 0 },
];
const SAID: Record<string, { text: string; status: "in_range" | "borderline" | "out_of_range" } | null> = {
  "": { text: "Haemoglobin is low at 11.4 g/dL, and HbA1c is rising. Contact a doctor about both.", status: "out_of_range" },
  Diabetes: { text: "HbA1c is 6.2%, up 0.3 since June. Fasting glucose is 96 mg/dL, in range.", status: "borderline" },
  Heart: { text: "LDL cholesterol is 118 mg/dL, down 9 since June.", status: "in_range" },
  Blood: { text: "Haemoglobin is 11.4 g/dL. Normal is 12 to 15 g/dL.", status: "out_of_range" },
  Vitamins: null,
};

/** Mounts its children once they are close to the screen, so a second 3D scene never slows the first view. */
function WhenNear({ children, className }: { children: ReactNode; className: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "400px" });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={className}>
      {near ? children : null}
    </div>
  );
}

export function TryIt({ cta }: { cta: ReactNode }) {
  const [area, setArea] = useState("");
  const said = SAID[area];
  return (
    <section id="try" aria-labelledby="try-h" className="bg-ground py-16 wide:pt-24 wide:pb-8">
      <div className={`${WRAP} flex flex-col gap-6`}>
        <div className="flex flex-col gap-2">
          <h2 id="try-h" className="text-h1 wide:text-h1-lg">
            Try it with Asha&rsquo;s results
          </h2>
          <p className="text-body">Asha is made up. Pick a part of the figure, or open the demo to use every screen.</p>
        </div>
        <WhenNear className="min-h-[560px] rounded-panel bg-mist wide:min-h-[500px]">
          <BodyScene names={AREAS} rows={ROWS} area={area} only="" onPick={(a) => setArea((x) => (x === a ? "" : a))} text="A figure linked to four glass layers, one for each body area. Pins show where each result sits on its range. The buttons below choose an area." />
        </WhenNear>
        <Chips label="Body area" value={area} onChange={setArea} options={[{ value: "", label: "All areas" }, ...AREAS.map((a) => ({ value: a, label: a }))]} />
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-panel bg-lavender p-5 wide:p-6">
          <p role="status" className="flex min-w-0 flex-1 basis-[280px] flex-col items-start gap-2 text-body font-semibold">
            {said ? <StatusLabel status={said.status} /> : null}
            {said ? said.text : "No results yet for this area."}
          </p>
          {cta}
        </div>
        <p className="text-small text-muted">The figure is a menu. It doesn&rsquo;t show where a problem is. Drag to turn it.</p>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-h" className="bg-ground py-16 wide:py-24">
      <div className={WRAP}>
        <h2 id="how-h" className="text-h1 wide:text-h1-lg">
          From a lab page to a clear answer
        </h2>
        <ol className="mt-10 grid gap-8 wide:grid-cols-3" role="list">
          <Step
            title="Add a report"
            text="Take a photo or choose a PDF. Names, values, units and ranges are read for you."
            preview={
              <div className="w-full rounded-chip border border-line bg-ground p-4 text-small">
                {[
                  ["S. Cholesterol", "5.2 mmol/L"],
                  ["Glyco Hb (HbA1c)", "6.2 %"],
                  ["Hb", "11.4 g/dL"],
                ].map(([n, v]) => (
                  <div key={n} className="flex justify-between gap-4 py-1.5">
                    <span>{n}</span>
                    <span>{v}</span>
                  </div>
                ))}
              </div>
            }
          />
          <Step
            title="Check every value"
            text="Test names and units are matched across labs. Nothing is saved until you confirm it."
            preview={
              <div className="flex w-full flex-col gap-1">
                <span className="text-small text-muted">Printed as &ldquo;S. Cholesterol, 5.2 mmol/L&rdquo;</span>
                <span className="text-body font-semibold">Total cholesterol</span>
                <span className="text-value">201 mg/dL</span>
                <span className="mt-3 inline-flex min-h-11 w-fit items-center rounded-card bg-primary px-4 text-small font-semibold text-ground">Confirm results</span>
              </div>
            }
          />
          <Step
            title="See what it means"
            text="Each result shows its normal range, what changed, and a plain explanation."
            preview={
              <div className="w-full rounded-card bg-ground px-4">
                <MarkerRow code="total_cholesterol" name="Total cholesterol" value={201} unit="mg/dL" low={null} high={199} status="borderline" note="Just above 200" />
              </div>
            }
          />
        </ol>
      </div>
    </section>
  );
}

function Step({ title, text, preview }: { title: string; text: string; preview: ReactNode }) {
  return (
    <li className="flex min-w-0 flex-col gap-4">
      <div className="flex min-h-[200px] items-center rounded-panel bg-tint p-4 min-[360px]:p-6" aria-hidden>
        {preview}
      </div>
      <h3 className="text-h2">{title}</h3>
      <p className="text-body">{text}</p>
    </li>
  );
}

const SAFETY = [
  { title: "No guesses about your health", text: "Alerts come only from written medical limits, never from an AI model." },
  { title: "Every answer shows its source", text: "Each one names the lab reports it used, so you can check them." },
  { title: "Your data stays yours", text: "Share for 1 to 30 days, turn a link off at any time, or delete everything." },
];

export function Safety() {
  return (
    <section id="safety" aria-labelledby="safety-h" className="focus-on-colour bg-primary-deep py-16 text-ground wide:py-20">
      <div className={WRAP}>
        <h2 id="safety-h" className="text-h1 wide:text-h1-lg">
          AI explains. Rules alert. Doctors decide.
        </h2>
        <ul className="mt-10 grid gap-8 wide:grid-cols-3" role="list">
          {SAFETY.map((s) => (
            <li key={s.title} className="flex flex-col gap-2">
              <h3 className="text-body font-semibold">{s.title}</h3>
              <p className="text-body opacity-85">{s.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Closing({ cta }: { cta: ReactNode }) {
  return (
    <section aria-labelledby="closing-h" className="bg-lavender py-12">
      <div className={`${WRAP} flex flex-col items-start justify-between gap-6 wide:flex-row wide:items-center`}>
        <h2 id="closing-h" className="text-h1">
          Walk into your next visit with one clear page
        </h2>
        {cta}
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="bg-ground">
      <div className={`${WRAP} flex flex-col gap-2 py-8 text-small wide:flex-row wide:justify-between`}>
        <span>MyCareOS explains results. It does not diagnose. In an emergency call 112 (India) or 000 (Australia).</span>
        <span className="text-muted">A student project at Guru Nanak College</span>
      </div>
    </footer>
  );
}

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { MarkerRow } from "@/components/health/MarkerRow";
import { StatusLabel } from "@/components/health/StatusLabel";

/**
 * Marketing sections below the 3D story (Figma 5:166): How it works, Safety, For doctors, Closing, Footer.
 * The small previews are real app components with the made-up sample person's values. Nothing here
 * is a review, a user number or a medical claim.
 */
const WRAP = "mx-auto w-full max-w-[1240px] px-5 wide:px-12";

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
    <li className="flex flex-col gap-4">
      <div className="flex min-h-[200px] items-center rounded-panel bg-tint p-6" aria-hidden>
        {preview}
      </div>
      <h3 className="text-h2">{title}</h3>
      <p className="text-body">{text}</p>
    </li>
  );
}

const SAFETY = [
  { title: "No guesses about your health", text: "Alerts come only from written medical limits, never from an AI model." },
  { title: "Every answer shows its source", text: "Tap any answer to open the lab report it came from." },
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

export function ForDoctors({ cta }: { cta: ReactNode }) {
  return (
    <section id="doctors" aria-labelledby="doctors-h" className="overflow-hidden bg-tint pt-16 wide:pt-24">
      <div className={`${WRAP} grid gap-12 wide:grid-cols-[minmax(0,400px)_minmax(0,1fr)]`}>
        <div className="flex flex-col gap-5 pb-4 wide:pb-24">
          <h2 id="doctors-h" className="text-h1 wide:text-h1-lg">
            Walk in with one clear page
          </h2>
          <p className="text-body">
            Your doctor opens a link and sees what needs attention first, then every other result and your medicines. No login, no app.
          </p>
          <div>{cta}</div>
        </div>
        <div className="grid items-end gap-6 sm:grid-cols-2" aria-hidden>
          <PhonePreview />
          <DoctorPreview />
        </div>
      </div>
    </section>
  );
}

function PhonePreview() {
  return (
    <div className="h-[420px] overflow-hidden rounded-t-panel border-x-2 border-t-2 border-ink bg-ground px-4 pt-5">
      <div className="flex items-center justify-between">
        <span className="text-h2">Asha&rsquo;s results</span>
        <span className="rounded-chip bg-tint px-3 py-1 text-small text-primary">Switch</span>
      </div>
      <div className="mt-4 flex gap-2 rounded-card bg-warn-tint p-3">
        <Icon name="alert" size={20} className="text-warn" />
        <div className="flex flex-col">
          <span className="text-small font-semibold">Haemoglobin is low</span>
          <span className="text-small">HbA1c is also rising. Contact your doctor about both.</span>
        </div>
      </div>
      <h3 className="mt-4 text-body font-semibold">Diabetes</h3>
      <MarkerRow code="hba1c" name="HbA1c" value={6.2} unit="%" low={4} high={5.6} status="borderline" note="Up 0.3 since June" />
      <MarkerRow code="glucose_fasting" name="Fasting glucose" value={96} unit="mg/dL" low={70} high={99} status="in_range" note="Little change" />
    </div>
  );
}

function DoctorPreview() {
  return (
    <div className="h-[460px] overflow-hidden rounded-t-panel bg-ground">
      <div className="bg-primary-deep px-4 py-4 text-ground">
        <div className="text-body font-semibold">Asha Raman, female, 52</div>
        <div className="text-small opacity-85">Shared by the patient. Read only.</div>
      </div>
      <div className="px-4 pt-3">
        <h3 className="text-body font-semibold">Needs attention</h3>
        <MarkerRow code="haemoglobin" name="Haemoglobin" value={11.4} unit="g/dL" low={12} high={15} status="out_of_range" note="Was 12.1 in June" />
        <h3 className="pt-3 text-body font-semibold">Other results</h3>
        {[
          ["LDL", "118 mg/dL"],
          ["Fasting glucose", "96 mg/dL"],
          ["Creatinine", "0.8 mg/dL"],
        ].map(([n, v]) => (
          <div key={n} className="flex items-center justify-between gap-3 border-b border-line py-2 text-small">
            <span className="flex-1">{n}</span>
            <span className="font-semibold">{v}</span>
            <StatusLabel status="in_range" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function Closing({ cta }: { cta: ReactNode }) {
  return (
    <section aria-labelledby="closing-h" className="bg-lavender py-12">
      <div className={`${WRAP} flex flex-col items-start justify-between gap-6 wide:flex-row wide:items-center`}>
        <h2 id="closing-h" className="text-h1">
          See three years of results on one page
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

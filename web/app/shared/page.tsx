"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { MarkerRow } from "@/components/health/MarkerRow";
import { ErrorState, Loading } from "@/components/ui/States";
import { StatusLabel } from "@/components/health/StatusLabel";
import { Notice, SampleBadge } from "@/components/ui";
import { api, downloadBlob, errorText } from "@/lib/api";
import { cleanName, fmtDate, fmtDateLong, rangeText } from "@/lib/format";
import { fmtValue } from "@/lib/markers";
import type { SummaryMarker } from "@/lib/types";
import { useHash, useLoad } from "@/lib/useApi";

function note(m: SummaryMarker): string {
  const h = m.history;
  if (h.length < 2) return `Usual ${rangeText(m.code, m.ref_low, m.ref_high, m.unit)}`;
  const recent = h.slice(-3).map((p) => fmtValue(m.code, p.value));
  if (m.status === "out_of_range") return `Was ${fmtValue(m.code, h[h.length - 2].value)} on ${fmtDate(h[h.length - 2].taken_on)}`;
  return `${recent.join(", ")} over the last ${h.length >= 3 ? "three tests" : "two tests"}`;
}

/** /shared#token : the read-only doctor page. The token stays in the hash, out of server logs. */
export default function SharedPage() {
  const token = useHash();
  const sum = useLoad(token ? `shared:${token}` : null, () => api.shared(token!));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (token === undefined) return <Shell><Loading /></Shell>;
  if (!token) return <Shell><ErrorState title="This link is incomplete" message="Ask the person who shared it to send the whole link again." /></Shell>;
  if (sum.error) return <Shell><ErrorState title="This summary is not available" message={sum.error} /></Shell>;
  if (!sum.data) return <Shell><Loading /></Shell>;

  const s = sum.data;
  const attention = s.markers.filter((m) => m.status !== "in_range").sort((a, b) => Number(a.status === "borderline") - Number(b.status === "borderline"));
  const others = s.markers.filter((m) => m.status === "in_range");
  const who = [cleanName(s.profile.name), s.profile.sex, s.profile.age ? String(s.profile.age) : null].filter(Boolean).join(", ");

  return (
    <div className="min-h-dvh bg-ground">
      <header className="bg-primary-deep focus-on-colour text-ground print:bg-ground print:text-ink">
        <div className="mx-auto flex max-w-page flex-col gap-1 px-4 py-6 wide:px-12 wide:py-10">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-h2 wide:text-h1-lg">{who}</h1>
            {s.profile.is_sample ? <SampleBadge className="bg-ground" /> : null}
          </div>
          <p className="text-small opacity-90">
            Shared by the patient. Read only{s.expires_at ? ` until ${fmtDateLong(s.expires_at)}` : ""}. Summary made {fmtDate(s.generated_on)}.
          </p>
        </div>
      </header>

      <main className="mx-auto grid max-w-page gap-x-12 gap-y-8 px-4 py-6 wide:grid-cols-2 wide:px-12 wide:py-10">
        <section aria-labelledby="att-h" className="flex flex-col">
          <h2 id="att-h" className="text-h2">
            Needs attention
          </h2>
          {attention.length ? (
            <ul className="flex flex-col divide-y divide-line border-b border-line">
              {attention.map((m) => (
                <li key={m.code}>
                  <MarkerRow code={m.code} name={m.name} area={m.area} value={m.value} unit={m.unit} low={m.ref_low} high={m.ref_high} status={m.status} note={note(m)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-3 text-body text-muted">Every result is in its usual range.</p>
          )}
          {s.alerts.length ? (
            <div className="mt-6 flex flex-col gap-2">
              <h3 className="text-body font-semibold">Alerts</h3>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-small">
                {s.alerts.slice(0, 6).map((a, i) => (
                  <li key={i}>
                    <span className="font-semibold">{a.level === "urgent" ? "Urgent" : a.level === "attention" ? "Needs attention" : "Watch"}:</span> {a.title}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <div className="flex flex-col gap-8">
          <section aria-labelledby="oth-h">
            <h2 id="oth-h" className="text-h2">
              Other results
            </h2>
            {others.length ? (
              <table className="mt-1 w-full border-b border-line text-left">
                <caption className="sr-only">Results in the usual range</caption>
                <thead className="sr-only">
                  <tr>
                    <th scope="col">Test</th>
                    <th scope="col">Result</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {others.map((m) => (
                    <tr key={m.code}>
                      <td className="py-3 text-body">
                        {m.name}
                        <span className="block text-small text-muted">{fmtDate(m.taken_on)}</span>
                      </td>
                      <td className="py-3 text-right text-body font-semibold whitespace-nowrap">
                        {fmtValue(m.code, m.value)} {m.unit}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <StatusLabel status={m.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="py-3 text-body text-muted">No other results.</p>
            )}
          </section>

          {s.questions?.length ? (
            <section aria-labelledby="ask-h">
              <h2 id="ask-h" className="text-h2">
                Questions from the patient
              </h2>
              <ol className="mt-1 flex list-decimal flex-col gap-2 pl-5 text-body">
                {s.questions.map((q, i) => (
                  <li key={i} className="pl-1 [overflow-wrap:anywhere]">
                    {q}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section aria-labelledby="med-h">
            <h2 id="med-h" className="text-h2">
              Medicines
            </h2>
            <p className="pt-1 text-body">
              {s.medicines.length ? s.medicines.map((m) => `${m.name}${m.dose ? ` ${m.dose}` : ""}${m.schedule ? ` ${m.schedule.toLowerCase()}` : ""}`).join(". ") + "." : "None entered."}
            </p>
          </section>

          {s.latest_vitals ? (
            <section aria-labelledby="vit-h">
              <h2 id="vit-h" className="text-h2">
                Latest home reading
              </h2>
              <p className="pt-1 text-body">
                {fmtDate(s.latest_vitals.taken_at)}:{" "}
                {[
                  s.latest_vitals.heart_rate !== null ? `heart rate ${s.latest_vitals.heart_rate} bpm` : null,
                  s.latest_vitals.systolic !== null ? `blood pressure ${s.latest_vitals.systolic}/${s.latest_vitals.diastolic}` : null,
                  s.latest_vitals.spo2 !== null ? `oxygen ${s.latest_vitals.spo2}%` : null,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </section>
          ) : null}

          <div className="no-print flex flex-col gap-3 sm:flex-row">
            <Button
              icon="download"
              busy={busy}
              onClick={async () => {
                setBusy(true);
                setErr(null);
                try {
                  await downloadBlob(() => api.sharedPdf(token), "mycareos-summary.pdf");
                } catch (e) {
                  setErr(errorText(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Download PDF
            </Button>
            <Button kind="secondary" onClick={() => window.print()}>
              Print
            </Button>
          </div>
          {err ? <Notice>{err}</Notice> : null}
          <p className="text-small text-muted">
            Values were read from lab reports and confirmed by the patient. Check the original report before acting. {s.footer}
          </p>
        </div>
      </main>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="h-24 bg-primary-deep focus-on-colour" />
      <main className="mx-auto max-w-page px-4 py-6 wide:px-12">{children}</main>
    </div>
  );
}

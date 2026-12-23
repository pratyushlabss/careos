"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { DataControls } from "@/features/privacy/DataControls";
import { Checkbox, Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { ErrorState, Loading } from "@/components/ui/States";
import { StatusLabel } from "@/components/health/StatusLabel";
import { Notice, PageHeader, Rows, Section } from "@/components/ui";
import { api, downloadBlob, errorText } from "@/lib/api";
import { cleanName, daysFromToday, fmtDate, todayIso } from "@/lib/format";
import { fmtValue } from "@/lib/markers";
import { useProfile } from "@/lib/profile";
import type { Share } from "@/lib/types";
import { useLoad } from "@/lib/useApi";

const SEVERITY = { out_of_range: 0, borderline: 1, in_range: 2 } as const;

export default function SharePage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const shares = useLoad(pid && `shares:${pid}`, () => api.listShares(pid!));
  const [days, setDays] = useState("7");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<null | "create" | "pdf" | string>(null);
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<Share | null>(null);
  const [copied, setCopied] = useState(false);

  if (!pid || !profile) return <PageHeader title="Share with a doctor" />;
  const d = Number(days);
  const daysOk = Number.isInteger(d) && d >= 1 && d <= 30;
  const preview = dash.data ? [...dash.data.markers].sort((a, b) => SEVERITY[a.latest.status] - SEVERITY[b.latest.status]).slice(0, 4) : [];
  const active = (shares.data ?? []).filter((s) => s.active);
  const link = created?.path ? `${window.location.origin}${created.path}` : null;

  return (
    <>
      <PageHeader title="Share with a doctor" sub={<span className="text-ink">Your doctor gets a one-page summary to read. They cannot change anything.</span>} />
      <div className="grid gap-x-12 gap-y-10 wide:grid-cols-2">
        <div className="flex flex-col gap-6">
          <div className="rounded-card border border-ink p-4">
            <p className="pb-2 text-body font-semibold">
              {cleanName(profile.name)}
              {profile.age ? `, ${profile.age}` : ""}
            </p>
            {dash.error ? (
              <p className="text-small text-bad">{dash.error}</p>
            ) : !dash.data ? (
              <Loading rows={1} />
            ) : preview.length ? (
              <ul className="flex flex-col gap-2">
                {preview.map((m) => (
                  <li key={m.code} className="flex min-h-9 items-center justify-between gap-3 text-small">
                    <span>
                      {m.name} {fmtValue(m.code, m.latest.value)} {m.latest.unit}
                    </span>
                    <StatusLabel status={m.latest.status} />
                  </li>
                ))}
                {dash.data.markers.length > preview.length ? <li className="text-small text-muted">and {dash.data.markers.length - preview.length} more results</li> : null}
              </ul>
            ) : (
              <p className="text-small text-muted">No confirmed results yet. The summary will say so.</p>
            )}
          </div>

          {created && link ? (
            <div className="flex animate-rise flex-col gap-3 rounded-card bg-good-tint p-4" role="status">
              <p className="flex items-center gap-2 text-body font-semibold text-good">
                <Icon name="check" /> Link ready. Copy it now: it is shown only once.
              </p>
              <div className="flex gap-2">
                <input readOnly value={link} aria-label="Share link" onFocus={(e) => e.target.select()} className="min-h-12 w-full min-w-0 rounded-card border border-muted bg-ground px-3 text-small" />
                <Button
                  kind="primary"
                  icon={copied ? "check" : "copy"}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(link);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2500);
                    } catch {
                      setErr("Your browser blocked copying. Select the link and copy it yourself.");
                    }
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <p className="text-small">Works until {fmtDate(created.expires_at)}. Anyone with the link can read the summary.</p>
            </div>
          ) : (
            <form
              className="flex flex-col gap-6"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy("create");
                setErr(null);
                try {
                  const s = await api.createShare(pid, { days: d, consent });
                  setCreated(s);
                  setConsent(false);
                  shares.reload();
                } catch (e2) {
                  setErr(errorText(e2));
                } finally {
                  setBusy(null);
                }
              }}
            >
              <Field
                label="Link works for"
                type="number"
                inputMode="numeric"
                min={1}
                max={30}
                value={days}
                onChange={(e) => setDays(e.target.value)}
                help={daysOk ? `Choose 1 to 30 days. Ends ${daysFromToday(d)}.` : "Choose 1 to 30 days"}
                needsFix={!daysOk && days !== ""}
              />
              <Checkbox label="I agree to share this summary with anyone who has the link." checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <Button type="submit" full busy={busy === "create"} disabled={!consent || !daysOk}>
                Create link
              </Button>
            </form>
          )}
          {err ? <Notice>{err}</Notice> : null}
          <Button
            kind="secondary"
            full
            icon="download"
            busy={busy === "pdf"}
            onClick={async () => {
              setBusy("pdf");
              setErr(null);
              try {
                await downloadBlob(() => api.summaryPdf(pid), `mycareos-summary-${todayIso()}.pdf`);
              } catch (e) {
                setErr(errorText(e));
              } finally {
                setBusy(null);
              }
            }}
          >
            Download PDF
          </Button>
        </div>

        <div className="flex flex-col gap-10">
          <Section title={active.length === 1 ? "Active link" : "Active links"} id="links-h">
            {shares.error ? (
              <ErrorState message={shares.error} onRetry={shares.reload} />
            ) : !shares.data ? (
              <Loading rows={1} />
            ) : active.length ? (
              <Rows>
                {active.map((s) => (
                  <li key={s.id} className="flex min-h-[76px] items-center gap-4 py-3">
                    <div className="flex flex-1 flex-col">
                      <span className="text-body font-semibold">Made {fmtDate(s.created_at)}</span>
                      <span className="text-small text-muted">Ends {fmtDate(s.expires_at)}.</span>
                    </div>
                    <Button
                      kind="secondary"
                      busy={busy === s.id}
                      onClick={async () => {
                        setBusy(s.id);
                        setErr(null);
                        try {
                          await api.revokeShare(pid, s.id);
                          shares.setData((l) => l.map((x) => (x.id === s.id ? { ...x, active: false, revoked_at: new Date().toISOString() } : x)));
                          if (created?.id === s.id) setCreated(null);
                        } catch (e) {
                          setErr(errorText(e));
                        } finally {
                          setBusy(null);
                        }
                      }}
                    >
                      Turn off
                    </Button>
                  </li>
                ))}
              </Rows>
            ) : (
              <p className="py-3 text-body text-muted">No active links. A link stops working when it ends or when you turn it off.</p>
            )}
            {created?.path ? (
              <Link href={created.path} target="_blank" className="mt-3 self-start rounded-chip py-1 text-small text-primary underline-offset-4 hover:underline">
                See what your doctor sees
              </Link>
            ) : null}
          </Section>

          <Section title="Your data" id="data-h">
            <p className="pb-4 text-body text-muted">Download everything MyCareOS holds about you, or delete it all.</p>
            <DataControls />
          </Section>
        </div>
      </div>
    </>
  );
}

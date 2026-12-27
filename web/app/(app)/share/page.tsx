"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { nextVisit, sharedQuestions, summaryText } from "@/features/compare/summary";
import { Checkbox, SelectField, TextArea } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { ErrorState, Loading } from "@/components/ui/States";
import { StatusLabel } from "@/components/health/StatusLabel";
import { ShareScene } from "@/components/three/Scenes";
import { Notice, PageHeader, Rows, Section } from "@/components/ui";
import { api, downloadBlob, errorText } from "@/lib/api";
import { care } from "@/lib/care";
import { cleanName, daysFromToday, plural, fmtDate, todayIso } from "@/lib/format";
import { withUnit, worstFirst } from "@/lib/insight";
import { useProfile } from "@/lib/profile";
import type { Share } from "@/lib/types";
import { useLoad } from "@/lib/useApi";

const DAYS = [1, 7, 14, 30];

export default function SharePage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const shares = useLoad(pid && `shares:${pid}`, () => api.listShares(pid!));
  const visits = useLoad(pid && `visits:${pid}`, () => care.visits(pid!));
  const meds = useLoad(pid && `meds:${pid}`, () => api.listMedicines(pid!));
  const [text, setText] = useState<{ copied: boolean; body: string } | null>(null);
  const [days, setDays] = useState("7");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<null | "create" | "pdf" | string>(null);
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<Share | null>(null);
  const [copied, setCopied] = useState(false);

  const preview = useMemo(() => worstFirst(dash.data?.markers ?? []).slice(0, 5), [dash.data]);
  const slips = useMemo(() => preview.map((m) => ({ name: m.name, text: withUnit(m.code, m.latest.value, m.latest.unit) })), [preview]);

  if (!pid || !profile) return <PageHeader title="Share with a doctor" />;
  const d = Number(days);
  const active = (shares.data ?? []).filter((s) => s.active);
  const on = active.length > 0 || Boolean(created);
  const joined = on || Boolean(shares.data?.length);
  const who = [profile.sex && profile.sex !== "other" ? profile.sex : null, profile.age].filter(Boolean).join(", ");
  const visit = visits.data ? nextVisit(visits.data) : null;
  const questions = visits.data ? sharedQuestions(visits.data) : [];
  const link = created?.path ? `${window.location.origin}${created.path}` : null;

  return (
    <>
      <PageHeader title={on ? "Your link is on" : "Share one page with a doctor"} sub={<span className="text-ink">Your doctor gets a one-page summary to read. They cannot change anything.</span>} />
      {dash.data && shares.data ? (
        <ShareScene name={cleanName(profile.name)} line={who.replace(/^./, (c) => c.toUpperCase())} rows={slips} joined={joined} on={on} className="mb-8" text={on ? "Results joined on one page. The seal shows a link is on." : joined ? "One page of results. The seal shows the link is off." : "Separate results around an empty page. The seal shows the link is off."} />
      ) : (
        <div className="mb-8 h-[300px] rounded-panel bg-mist wide:h-[400px]" aria-hidden />
      )}
      <div className="grid gap-x-12 gap-y-10 wide:grid-cols-2">
        <div className="flex flex-col gap-6">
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
              <SelectField label="Link works for" value={days} onChange={(e) => setDays(e.target.value)} help={`Ends ${daysFromToday(d)}.`}>
                {DAYS.map((x) => (
                  <option key={x} value={x}>
                    {plural(x, "day")}
                  </option>
                ))}
              </SelectField>
              <p className="text-small">The link always shows your latest results and the questions ticked for your next visit. If you change them, the link changes too.</p>
              <Checkbox label="I agree to share this summary with anyone who has the link." checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <Button type="submit" full busy={busy === "create"} disabled={!consent || !visits.data} reason={consent ? "Wait until your questions have loaded, so you can see what you share." : "Tick the box to create a link."}>
                Create link
              </Button>
            </form>
          )}
          {err ? <Notice>{err}</Notice> : null}
          <div className="@container">
            <div className="grid gap-3 @min-[440px]:grid-cols-2">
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
              <Button
                kind="secondary"
                full
                icon={text?.copied ? "check" : "copy"}
                onClick={async () => {
                  setErr(null);
                  setText(null);
                  if (!dash.data || !visits.data || !meds.data) {
                    [dash, visits, meds].forEach((l) => l.error && l.reload());
                    setErr("Part of your summary has not loaded yet. Try again in a moment.");
                    return;
                  }
                  const body = summaryText(dash.data, meds.data, questions);
                  try {
                    await navigator.clipboard.writeText(body);
                    setText({ copied: true, body });
                  } catch {
                    setText({ copied: false, body });
                  }
                }}
              >
                Copy summary as text
              </Button>
            </div>
          </div>
          {text?.copied ? <Notice tone="good">Copied. Paste it into a message or a note.</Notice> : null}
          {text && !text.copied ? (
            <>
              <Notice>Your browser blocked copying. Select the text below and copy it yourself.</Notice>
              <TextArea label="Summary as text" readOnly rows={8} value={text.body} onFocus={(e) => e.target.select()} />
            </>
          ) : null}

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

          <Link href="/privacy/" className="flex min-h-11 items-center self-start rounded-chip text-small text-primary underline-offset-4 hover:underline">
            Manage your data
          </Link>
        </div>

        <div className="flex flex-col gap-10">
          <section aria-labelledby="doc-h" className="overflow-hidden rounded-panel ring-[1.5px] ring-line">
            <div className="bg-primary-deep px-4 py-4 text-ground">
              <h2 id="doc-h" className="text-h2">
                {cleanName(profile.name)}
                {who ? `, ${who}` : ""}
              </h2>
              <p className="text-small opacity-85">What your doctor sees</p>
            </div>
            <div className="@container px-4 pt-1 pb-4">
              {dash.error ? (
                <p className="py-3 text-small text-bad">{dash.error}</p>
              ) : !dash.data ? (
                <Loading rows={1} />
              ) : preview.length ? (
                <ul className="grid grid-cols-[minmax(0,1fr)_auto] divide-y divide-line @min-[400px]:grid-cols-[minmax(0,1fr)_auto_auto]">
                  {preview.map((m) => (
                    <li key={m.code} className="col-span-full grid grid-cols-subgrid items-center gap-x-3 py-3 text-body">
                      <span className="col-start-1 row-start-1">{m.name}</span>
                      <span className="col-start-1 row-start-2 font-semibold whitespace-nowrap @min-[400px]:col-start-2 @min-[400px]:row-start-1 @min-[400px]:text-right">{withUnit(m.code, m.latest.value, m.latest.unit)}</span>
                      <StatusLabel status={m.latest.status} className="col-start-2 row-span-2 row-start-1 self-center @min-[400px]:col-start-3 @min-[400px]:row-span-1" />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-3 text-body text-muted">No confirmed results yet. The summary will say so.</p>
              )}
              {questions.length ? (
                <div className="border-t border-line pt-4">
                  <h3 className="text-body font-semibold">Questions from the patient</h3>
                  <ol className="flex list-decimal flex-col divide-y divide-line pl-5 text-small">
                    {questions.map((q, i) => (
                      <li key={i} className="py-2 pl-1 [overflow-wrap:anywhere]">
                        {q}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
              {preview.length ? (
                <p className="pt-3 text-small text-muted">
                  {dash.data!.markers.length > preview.length ? `And ${plural(dash.data!.markers.length - preview.length, "more result")}. ` : ""}Read from lab reports and confirmed by you.
                </p>
              ) : null}
            </div>
          </section>

          <Section title="Questions you share" id="q-h" className="-mt-4">
            {visits.error && !visits.data ? (
              <ErrorState title="We could not check your questions" message={visits.error} onRetry={visits.reload} />
            ) : !visits.data ? (
              <Loading rows={1} />
            ) : (
              <p className="text-body">
                {!visit
                  ? "None. Questions come from your next visit, and you have no visit planned."
                  : questions.length
                    ? `The ${questions.length === 1 ? "question" : `${questions.length} questions`} above ${questions.length === 1 ? "is" : "are"} ticked for your visit on ${visit.local_text}. Nothing else from the visit is shared.`
                    : `None are ticked for your visit on ${visit.local_text}.`}
                {visit && visit.questions.filter((q) => q.chosen).length > 5 ? " Only the first five are shared." : ""}
              </p>
            )}
            {visits.data ? <Link href="/visit/" className="mt-1 flex min-h-11 items-center self-start rounded-chip text-small text-primary underline-offset-4 hover:underline">
              {visit ? "Change these questions" : "Plan a visit"}
            </Link> : null}
          </Section>
        </div>
      </div>
    </>
  );
}

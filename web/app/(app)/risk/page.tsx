"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ResultScores } from "@/features/risk/ResultScores";
import { MarkerRow } from "@/components/health/MarkerRow";
import { StatusLabel } from "@/components/health/StatusLabel";
import { ScoreScene } from "@/components/three/ScoreScene";
import { PageHeader, Rows, Section } from "@/components/ui";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { ForPerson, Panel } from "@/components/ui/Panels";
import { ErrorState, Loading, NoResults } from "@/components/ui/States";
import { api, errorText, request } from "@/lib/api";
import { care } from "@/lib/care";
import { cleanName, fmtDate } from "@/lib/format";
import { rowNote, withUnit } from "@/lib/insight";
import { BORDERLINE, DECIMALS } from "@/lib/markers";
import { useProfile } from "@/lib/profile";
import type { Idrs, MarkerSummary, Profile, Status } from "@/lib/types";
import { useLoad } from "@/lib/useApi";

const SUGAR = ["hba1c", "glucose_fasting", "glucose_pp"];

/** The Indian Diabetes Risk Score from three questions (backend/app/idrs.py), then the scores from blood results (backend/app/scores.py). */
export default function RiskPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const dash = useLoad(pid && `dash:${pid}`, () => api.dashboard(pid!));
  const card = useLoad(pid && `card:${pid}`, () => care.card(pid!));

  const head = <PageHeader title="Risk scores" back="/more/" sub={pid ? <ForPerson /> : undefined} />;
  if (!profile) return <>{head}<NoResults noPerson /></>;
  const failed = (!dash.data && dash.error) || (!card.data && card.error);
  if (failed) return <>{head}<ErrorState message={failed} onRetry={() => { dash.reload(); card.reload(); }} /></>;
  if (!dash.data || !card.data) return <>{head}<Loading rows={3} /></>;

  const sugar = SUGAR.flatMap((c) => dash.data!.markers.filter((m) => m.code === c));
  const stop = notFor(profile, sugar, card.data.conditions);
  return (
    <div className="flex flex-col">
      {head}
      {stop ?? (profile.age === null ? <BirthYear key={profile.id} profile={profile} /> : <Score key={`${profile.id}:${profile.sex}`} profile={profile} age={profile.age} sugar={sugar} />)}
      <ResultScores pid={profile.id} />
      <div className="flex max-w-[80ch] flex-col gap-2 pt-8 text-small text-muted">
        <p>These are screening scores, not a diagnosis, and they never create an alert. The results themselves matter more.</p>
        <p>
          Three-question diabetes score: Madras Diabetes Research Foundation,{" "}
          <a href="https://pubmed.ncbi.nlm.nih.gov/16334618/" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">
            Mohan and others, 2005<span className="sr-only"> (opens in a new tab)</span>
          </a>
          .
        </p>
      </div>
    </div>
  );
}

const words = (p: Profile) => {
  const self = p.relation === "self";
  const first = cleanName(p.name).split(/\s+/)[0];
  return { self, first, your: self ? "your" : `${first}’s`, the: self ? "you" : first };
};

/* ---------- When the score does not apply ---------- */

/** A diabetes entry in the person's own conditions. "No diabetes", "prediabetes" and family history do not count. */
const saysDiabetes = (text: string | null) =>
  (text ?? "").split(/[,.;\n]/).some((s) => /diabet|\bT[12]DM\b/i.test(s) && !/\b(no|not|non|without|family|mother|father|parents?|risk|insipidus)\b|pre-?\s?diabet/i.test(s));

/** The lowest value that is past the borderline limit, for example 6.5 for HbA1c. */
const lineFor = (code: string) => (BORDERLINE[code]?.high ?? Infinity) + 10 ** -(DECIMALS[code] ?? 0);

function notFor(p: Profile, sugar: MarkerSummary[], conditions: string | null) {
  const { self, first, your } = words(p);
  const title = self ? "This score is not for you" : `This score is not for ${first}`;
  const why = "The score is for adults without known diabetes.";
  const past = sugar.find((m) => m.latest.value >= lineFor(m.code) - 1e-6);
  if (past) {
    const { code, name, latest } = past;
    return (
      <Panel tone="tint" title={title} className="max-w-read">
        <p>
          {why} {self ? "Your" : your} latest {name === "HbA1c" ? name : name.toLowerCase()} was {withUnit(code, latest.value, latest.unit)} on {fmtDate(latest.taken_on)}. From {withUnit(code, lineFor(code), latest.unit)}, a screening score adds nothing.
        </p>
        <p>Follow {self ? "your" : "their"} doctor’s advice. If this result has not been talked about yet, ask about it.</p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={`/result/?code=${code}`}>See this result</ButtonLink>
          <ButtonLink kind="secondary" href="/visit/">Get ready for a visit</ButtonLink>
        </div>
      </Panel>
    );
  }
  if (saysDiabetes(conditions)) {
    return (
      <Panel tone="tint" title={title} className="max-w-read">
        <p>{why} {self ? "Your" : your} emergency card lists diabetes. Follow {self ? "your" : "their"} doctor’s advice.</p>
        <ButtonLink href="/results/" className="self-start">See results</ButtonLink>
      </Panel>
    );
  }
  if (p.age !== null && p.age < 18) {
    return (
      <Panel tone="tint" title={title} className="max-w-read">
        <p>{why} {self ? "You are" : `${first} is`} under 18. Follow {self ? "your" : "their"} doctor’s advice, and ask them if you are worried about blood sugar.</p>
        <ButtonLink href="/results/" className="self-start">See results</ButtonLink>
      </Panel>
    );
  }
  return null;
}

function BirthYear({ profile }: { profile: Profile }) {
  const { refresh } = useProfile();
  const { your } = words(profile);
  const [year, setYear] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const now = new Date().getFullYear();
  const ok = /^\d{4}$/.test(year) && +year >= 1900 && +year <= now;
  const bad = year.length >= 4 && !ok;
  return (
    <Panel tone="tint" title={`Add ${your} birth year`} sub="Age is part of this score, so it cannot be worked out without one." className="max-w-read">
      <form
        className="flex flex-col items-start gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ok) return;
          setBusy(true);
          setErr(null);
          try {
            await request(`/profiles/${encodeURIComponent(profile.id)}`, { method: "PATCH", body: { birth_year: +year } });
            await refresh();
          } catch (e2) {
            setErr(errorText(e2));
            setBusy(false);
          }
        }}
      >
        <Field label="Year of birth" type="text" inputMode="numeric" autoComplete="off" maxLength={4} required value={year} onChange={(e) => setYear(e.target.value.trim())} needsFix={bad} error={Boolean(err)} help={err ?? (bad ? `Enter a year from 1900 to ${now}` : "For example 1958")} className="w-full max-w-60" />
        <Button type="submit" busy={busy} disabled={!ok}>Save birth year</Button>
      </form>
    </Panel>
  );
}

/* ---------- The score ---------- */

type Answers = { waist?: number; activity?: number; parents?: number };
type Key = keyof Answers;
/** `points` is only shown beside each option. The server adds them up. */
interface Question {
  key: Key;
  title: string;
  help?: string;
  options: { label: string; points: number }[];
}

const ACTIVITY = ["both", "either", "neither"] as const;
/** One waist inside each band. The API takes a size in cm, the page asks for a band. */
const WAIST = { men: { from: 90, send: [80, 95, 105] }, women: { from: 80, send: [70, 85, 95] } };

function questions(p: Profile): Question[] {
  const { self, first, your } = words(p);
  const { from } = p.sex === "male" ? WAIST.men : WAIST.women;
  const limits = p.sex === "male" ? "men’s limits" : p.sex === "female" ? "women’s limits" : "";
  return [
    {
      key: "waist",
      title: `What is ${your} waist size?${limits ? ` (${limits})` : ""}`,
      help: `Measure halfway between the lowest rib and the hip bone.${limits ? "" : " These are the women’s limits. They are lower, so the score is not too low."}`,
      options: [
        { label: `Under ${from} cm`, points: 0 },
        { label: `${from} to ${from + 9} cm`, points: 10 },
        { label: `${from + 10} cm or more`, points: 20 },
      ],
    },
    {
      key: "activity",
      title: self ? "How active are you?" : `How active is ${first}?`,
      options: [
        { label: "Regular exercise and strenuous work", points: 0 },
        { label: "Regular exercise or strenuous work", points: 20 },
        { label: "No exercise, and mostly sitting", points: 30 },
      ],
    },
    {
      key: "parents",
      title: self ? "Do your parents have diabetes?" : `Do ${your} parents have diabetes?`,
      options: [
        { label: "Neither", points: 0 },
        { label: "One parent", points: 10 },
        { label: "Both parents", points: 20 },
      ],
    },
  ];
}

const BAND: Record<Idrs["band"], { word: string; status: Status; range: string }> = {
  low: { word: "Low", status: "in_range", range: "A score below 30 counts as low" },
  moderate: { word: "Moderate", status: "borderline", range: "A score from 30 to 59 counts as moderate" },
  high: { word: "High", status: "out_of_range", range: "A score of 60 or more counts as high" },
};
const PART: Record<string, string> = { age: "Age", waist: "Waist", activity: "Activity", family_history: "Family", family: "Family" };
const ORDER = ["age", "waist", "activity", "family_history", "family"];

const storeKey = (p: Profile) => `mycareos.risk.${p.id}.${p.sex ?? ""}`;

/** Answers kept for this tab only. Anything unexpected counts as not answered. */
function recall(p: Profile): Answers {
  try {
    const raw = JSON.parse(sessionStorage.getItem(storeKey(p)) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries((["waist", "activity", "parents"] as Key[]).filter((k) => [0, 1, 2].includes(raw[k] as number)).map((k) => [k, raw[k]]));
  } catch {
    return {};
  }
}

function Score({ profile, age, sugar }: { profile: Profile; age: number; sugar: MarkerSummary[] }) {
  const { self, first, the, your } = words(profile);
  const [answers, setAnswers] = useState<Answers>(() => recall(profile));
  const qs = questions(profile);
  const done = qs.filter((q) => answers[q.key] !== undefined).length;
  const { waist, activity, parents } = answers;
  const ready = waist !== undefined && activity !== undefined && parents !== undefined;
  const cm = profile.sex === "male" ? WAIST.men.send : WAIST.women.send;

  const load = useLoad(ready ? `idrs:${profile.id}:${age}:${profile.sex}:${waist}${activity}${parents}` : null, () =>
    api.idrs(profile.id, { waist_cm: cm[waist!], activity: ACTIVITY[activity!], parents_with_diabetes: parents! }),
  );
  // While a changed answer is on its way, the last score stays in place, dimmed, so the page does not jump.
  const [last, setLast] = useState<Idrs | null>(null);
  if (load.data && load.data !== last) setLast(load.data);
  const result = ready ? (load.data ?? (load.error ? null : last)) : null;
  const stale = Boolean(result) && !load.data;

  const save = (next: Answers) => {
    setAnswers(next);
    try {
      sessionStorage.setItem(storeKey(profile), JSON.stringify(next));
    } catch {
      /* storage is full or blocked: the answers still work until the page closes */
    }
  };

  const parts = useMemo(() => (result ? ORDER.filter((k) => k in result.points).map((k) => ({ name: PART[k], points: result.points[k] })) : []), [result]);
  const band = result && BAND[result.band];
  const advice = !result ? "" : result.band === "high"
    ? `Ask ${self ? "your" : "their"} doctor whether ${self ? "you need" : `${first} needs`} a blood sugar test.`
    : result.band === "moderate"
      ? `Mention it at ${self ? "your" : "their"} next visit.`
      : "It does not rule out diabetes, so keep up any tests the doctor has asked for.";

  return (
    <>
      <div className="grid gap-x-12 gap-y-8 wide:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-5">
          <div id="score" className="scroll-mt-6">
            {ready && load.error && !load.data ? (
              <ErrorState title="We could not work out the score" message={load.error} onRetry={load.reload} />
            ) : (
              <div role="status" aria-busy={stale} className={`flex min-h-[124px] flex-col gap-3 transition-opacity ${stale ? "opacity-50" : ""}`}>
                {result && band ? (
                  <>
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <span className="text-figure tabular-nums wide:text-display-lg">
                        {result.score}
                        <span className="text-h2 tracking-normal"> of 100</span>
                      </span>
                      <StatusLabel status={band.status} label={`${band.word} score`} />
                    </p>
                    <p>{band.range}. {advice}</p>
                    {result.band === "low" ? null : (
                      <Link href="/visit/" className="-my-1 flex min-h-11 items-center gap-1 self-start text-primary underline-offset-4 hover:underline">
                        Get ready for a visit <Icon name="next" size={20} />
                      </Link>
                    )}
                  </>
                ) : ready ? (
                  <p className="text-h2">Working out the score…</p>
                ) : (
                  <>
                    <p className="text-h2">{done ? `${done} of 3 answered` : "Answer three questions"}</p>
                    <p>The score shows once all three are answered. It is for adults without known diabetes.</p>
                  </>
                )}
              </div>
            )}
          </div>
          <ScoreScene
            parts={parts}
            text={
              result
                ? `Blocks stacked to ${result.score} of 100: ${parts.map((p) => `${p.name.toLowerCase()} ${p.points}`).join(", ")}. A score from 30 is moderate and from 60 is high.`
                : "An empty column from 0 to 100. A score from 30 is moderate and from 60 is high."
            }
            className="h-[340px] wide:h-auto wide:min-h-[460px] wide:flex-1"
          />
        </div>

        <div className="flex flex-col gap-7">
          <dl className="flex flex-col gap-2">
            <dt className="font-semibold">Age</dt>
            <dd className="flex min-h-12 items-center justify-between gap-3 rounded-card bg-tint px-3.5 py-2">
              <span>
                {age} <span className="text-small text-muted">from {your} birth year, {profile.birth_year}</span>
              </span>
              {result ? <Points n={result.points.age} /> : null}
            </dd>
          </dl>
          {qs.map((q) => (
            <fieldset key={q.key} className="flex min-w-0 flex-col gap-1.5" aria-describedby={q.help ? `${q.key}-help` : undefined}>
              <legend className="pb-2 font-semibold">{q.title}</legend>
              {q.help ? <p id={`${q.key}-help`} className="-mt-2 pb-1 text-small text-muted">{q.help}</p> : null}
              {q.options.map((o, i) => (
                <label
                  key={o.label}
                  className="relative flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-card border-[1.5px] border-line bg-ground px-3.5 py-2 transition-colors hover:border-primary has-checked:border-primary has-checked:bg-primary has-checked:text-ground has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
                >
                  <input type="radio" name={q.key} className="peer sr-only" checked={answers[q.key] === i} onChange={() => save({ ...answers, [q.key]: i })} />
                  <span className="flex-1">{o.label}</span>
                  <Icon name="check" size={20} className="hidden peer-checked:block" />
                  <Points n={o.points} />
                </label>
              ))}
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-small text-muted">
            <p>Answers stay in this tab and are gone when you close it.</p>
            {done ? (
              <button type="button" onClick={() => save({})} className="min-h-11 rounded-chip text-primary underline-offset-4 hover:underline">
                Clear answers
              </button>
            ) : null}
            {result && band ? (
              <a href="#score" className="flex min-h-11 w-full items-center gap-2 rounded-card bg-tint px-3.5 text-body font-semibold text-ink wide:hidden">
                <span className="flex-1">Score {result.score} of 100, {band.word.toLowerCase()}</span>
                <span className="text-small text-primary">See it</span>
              </a>
            ) : null}
          </div>
        </div>
      </div>

      <Section title={sugar.length ? "These results matter more" : "A blood test tells more"} id="own-h" className="pt-10">
        {sugar.length ? (
          <Rows className="wide:max-w-read">
            {sugar.map((m) => (
              <li key={m.code}>
                <MarkerRow code={m.code} name={m.name} area={m.area} value={m.latest.value} unit={m.latest.unit} low={m.latest.ref_low} high={m.latest.ref_high} status={m.latest.status} note={rowNote(m)} href={`/result/?code=${m.code}`} />
              </li>
            ))}
          </Rows>
        ) : (
          <p className="max-w-read text-muted">No HbA1c or glucose result is saved for {the} yet. If a report has one, add it to see it here.</p>
        )}
      </Section>
    </>
  );
}

function Points({ n }: { n: number }) {
  return (
    <b className="min-w-6 text-right font-bold tabular-nums">
      {n}
      <span className="sr-only"> points</span>
    </b>
  );
}

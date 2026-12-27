"use client";

import { useEffect, useState } from "react";
import { Notice, PageHeader, Sheet } from "@/components/ui";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field, TextArea } from "@/components/ui/Field";
import { Callout, ForPerson } from "@/components/ui/Panels";
import { ErrorState, Loading } from "@/components/ui/States";
import { CARD_KEY, errorText } from "@/lib/api";
import { care, type EmergencyCard } from "@/lib/care";
import { cleanName, fmtDate } from "@/lib/format";
import { ProfileProvider, useProfile } from "@/lib/profile";
import { useLoad } from "@/lib/useApi";

interface Kept {
  pid: string;
  card: EmergencyCard;
  at: string;
}
function kept(): Kept | null {
  try {
    const k = JSON.parse(localStorage.getItem(CARD_KEY) ?? "null");
    return k?.card ? k : null;
  } catch {
    return null;
  }
}
const keep = (pid: string, card: EmergencyCard) => localStorage.setItem(CARD_KEY, JSON.stringify({ pid, card, at: new Date().toISOString() } satisfies Kept));

/**
 * Emergency card (Figma 16:823). Outside the signed-in shell so it opens without a connection from the
 * copy saved on this phone. It has no link and no 3D, and it is never sent anywhere.
 */
export default function EmergencyCardPage() {
  return (
    <ProfileProvider>
      <main id="main" className="mx-auto flex min-h-dvh w-full max-w-read flex-col px-4 pt-4 pb-12 wide:pt-10">
        <CardPage />
      </main>
    </ProfileProvider>
  );
}

function CardPage() {
  const { profile, loading, signedIn } = useProfile();
  const pid = profile?.id ?? null;
  const live = useLoad(pid && `card:${pid}`, () => care.card(pid!));
  const [saved, setSaved] = useState<Kept | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Read the saved copy after the first paint, and keep it current whenever a newer card loads.
  useEffect(() => {
    const k = kept();
    if (k && live.data?.exists && k.pid === pid) keep(k.pid, live.data);
    const t = setTimeout(() => setSaved(kept()), 0);
    return () => clearTimeout(t);
  }, [live.data, pid]);

  const waiting = saved === undefined || loading || (pid && !live.data && !live.error);
  const offline = !live.data && saved ? saved : null;
  const card = live.data ?? offline?.card ?? null;
  const head = <div className="no-print"><PageHeader title="Emergency card" back={signedIn === false ? "/" : "/more/"} sub={live.data ? <ForPerson /> : undefined} /></div>;

  // A saved copy shows straight away: nobody should wait for the network in an emergency.
  if (!card && waiting) return <>{head}<Loading rows={2} /></>;
  if (!card) return <>{head}{signedIn === false ? <Callout tone="tint" title="Sign in to make your card" action={<ButtonLink href="/">Go to the start</ButtonLink>} /> : <ErrorState message={live.error ?? "Add a person first, then make their card."} onRetry={live.reload} />}<Help /></>;

  const onPhone = Boolean(saved && (!pid || saved.pid === pid));
  if (!card.exists) {
    return (
      <>
        {head}
        <div className="flex flex-col gap-6">
          <Callout tone="tint" icon="card" title={`Make a card for ${cleanName(card.profile_name)}`}>What a helper needs to know, on one screen that opens without a connection.</Callout>
          <Button full onClick={() => setEditing(true)}>Make the card</Button>
          <Help />
        </div>
        {pid ? <Edit pid={pid} card={card} open={editing} onClose={() => setEditing(false)} onSaved={(c) => { live.setData(() => c); setEditing(false); }} /> : null}
      </>
    );
  }
  const rows: [string, string | null][] = [
    ["Blood group", card.blood_group],
    ["Allergy", card.allergies],
    ["Conditions", card.conditions],
    ["Medicines", card.medicines],
    ["Notes", card.notes],
  ];
  return (
    <>
      {head}
      <div className="flex flex-col gap-4">
        {offline ? <Callout tone="tint" icon="phone" title={`Saved on this phone, ${fmtDate(offline.at)}`}>You are seeing the saved copy.</Callout> : null}
        <section aria-label={`Emergency card for ${cleanName(card.profile_name)}`} className="focus-on-colour flex flex-col gap-4 rounded-panel bg-primary-deep p-5 text-ground print:border print:border-ink print:bg-ground print:text-ink">
          <h2 className="text-h1">
            {cleanName(card.profile_name)}
            {card.age ? `, ${card.age}` : ""}
          </h2>
          <dl className="flex flex-col gap-4">
            {rows.map(([k, v]) =>
              v ? (
                <div key={k}>
                  <dt className="text-small opacity-85">{k}</dt>
                  <dd className="text-h2 whitespace-pre-line">{v}</dd>
                </div>
              ) : null,
            )}
            {card.contacts.map((c, i) => (
              <div key={`${c.name}-${i}`}>
                <dt className="text-small opacity-85">{i === 0 ? "Call first" : "Then call"}</dt>
                <dd className="text-h2">
                  {c.name}
                  {c.relation ? `, ${c.relation}` : ""}
                  {c.phone ? (
                    <a href={`tel:${c.phone.replace(/[^+\d]/g, "")}`} className="flex min-h-11 w-fit items-center underline underline-offset-4">
                      {c.phone}
                    </a>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="no-print flex flex-col gap-4">
          {onPhone ? (
            <>
              <Notice tone="good">On this phone. It opens without a connection.</Notice>
              <Button kind="secondary" full onClick={() => { localStorage.removeItem(CARD_KEY); setSaved(null); }}>Remove from this phone</Button>
            </>
          ) : pid ? (
            <Button full onClick={() => { keep(pid, card); setSaved(kept()); }}>Save to phone</Button>
          ) : null}
          <Button kind="secondary" full onClick={() => window.print()}>Print for your wallet</Button>
          {live.data ? <Button kind="secondary" full onClick={() => setEditing(true)}>Change details</Button> : null}
          <Callout tone="tint" icon="lock" title="Anyone holding your phone can read this">Include only what a helper would need.</Callout>
          {err ? <Notice>{err}</Notice> : null}
          <p className="text-small text-muted">
            {card.note}
            {card.reviewed_at ? ` Last checked ${fmtDate(card.reviewed_at)}.` : ""}
          </p>
          {live.data && pid ? (
            <Button
              kind="quiet"
              className="self-start"
              busy={busy}
              onClick={async () => {
                setBusy(true);
                setErr(null);
                try {
                  const c = await care.reviewCard(pid);
                  live.setData(() => c);
                } catch (e) {
                  setErr(errorText(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              These are still right
            </Button>
          ) : null}
          <Help />
        </div>
      </div>
      {pid && live.data ? <Edit pid={pid} card={card} open={editing} onClose={() => setEditing(false)} onSaved={(c) => { live.setData(() => c); setEditing(false); }} /> : null}
    </>
  );
}

const Help = () => (
  <ButtonLink kind="danger" full href="/urgent/" className="no-print mt-2">
    Get help now
  </ButtonLink>
);

function Edit({ pid, card, open, onClose, onSaved }: { pid: string; card: EmergencyCard; open: boolean; onClose: () => void; onSaved: (c: EmergencyCard) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={card.exists ? "Change details" : "Make the card"}>
      {open ? <EditForm pid={pid} card={card} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

const CONTACTS = 3;
function EditForm({ pid, card, onSaved }: { pid: string; card: EmergencyCard; onSaved: (c: EmergencyCard) => void }) {
  const [f, setF] = useState({ blood_group: card.blood_group ?? "", allergies: card.allergies ?? "", conditions: card.conditions ?? "", medicines: card.medicines ?? card.medicines_suggestion ?? "", notes: card.notes ?? "" });
  const [people, setPeople] = useState(() => (card.contacts.length ? card.contacts : [{ name: "" }]).map((c) => ({ name: c.name, relation: c.relation ?? "", phone: c.phone ?? "" })));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const person = (i: number, k: "name" | "relation" | "phone") => (e: { target: { value: string } }) => setPeople((l) => l.map((p, n) => (n === i ? { ...p, [k]: e.target.value } : p)));
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        const or = (s: string) => s.trim() || null;
        try {
          onSaved(
            await care.saveCard(pid, {
              blood_group: or(f.blood_group),
              allergies: or(f.allergies),
              conditions: or(f.conditions),
              medicines: or(f.medicines),
              notes: or(f.notes),
              contacts: people.filter((p) => p.name.trim()).map((p) => ({ name: p.name.trim(), relation: or(p.relation), phone: or(p.phone) })),
            }),
          );
        } catch (e2) {
          setErr(errorText(e2));
          setBusy(false);
        }
      }}
    >
      <Field label="Blood group" maxLength={20} value={f.blood_group} onChange={set("blood_group")} placeholder="Leave empty if you are not sure" />
      <Field label="Allergies" maxLength={300} value={f.allergies} onChange={set("allergies")} />
      <Field label="Conditions" maxLength={300} value={f.conditions} onChange={set("conditions")} />
      <TextArea label="Medicines" maxLength={500} value={f.medicines} onChange={set("medicines")} help={!card.medicines && card.medicines_suggestion ? "Filled in from your medicine list. Check it." : undefined} />
      {people.map((p, i) => (
        <fieldset key={i} className="flex flex-col gap-3 rounded-card bg-tint p-4">
          <legend className="sr-only">Person {i + 1} to call</legend>
          <Field label={i === 0 ? "Who to call first" : "Who to call next"} maxLength={80} value={p.name} onChange={person(i, "name")} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Relation" maxLength={60} value={p.relation} onChange={person(i, "relation")} />
            <Field label="Phone" type="tel" maxLength={40} value={p.phone} onChange={person(i, "phone")} />
          </div>
        </fieldset>
      ))}
      {people.length < CONTACTS ? <Button kind="quiet" icon="plus" onClick={() => setPeople((l) => [...l, { name: "", relation: "", phone: "" }])}>Add another person</Button> : null}
      <TextArea label="Anything else a helper needs (optional)" maxLength={500} value={f.notes} onChange={set("notes")} />
      {err ? <Notice>{err}</Notice> : null}
      <Button type="submit" full busy={busy}>Save card</Button>
    </form>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, SelectField } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Notice, PageHeader, Rows, Section, Sheet } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { cleanName } from "@/lib/format";
import { useProfile } from "@/lib/profile";

const RELATIONS = ["self", "mother", "father", "partner", "child", "grandparent", "other"];

export default function ProfilesPage() {
  const { profiles, profile, select, refresh } = useProfile();
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="flex max-w-read flex-col">
      <PageHeader title="Family profiles" back="/more/" sub="Keep results for the people you care for. Each person’s results stay separate." />
      {msg ? <Notice tone="good" className="mb-4">{msg}</Notice> : null}
      <Section>
        <Rows>
          {profiles.map((p) => {
            const on = p.id === profile?.id;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    select(p.id);
                    setMsg(`Showing ${cleanName(p.name)}’s results.`);
                  }}
                  className="-mx-3 flex min-h-[76px] w-[calc(100%+24px)] items-center gap-4 rounded-card px-3 py-3 text-left transition-colors hover:bg-tint"
                >
                  <span className={`grid size-10 place-items-center rounded-full text-body font-semibold ${on ? "bg-primary text-ground" : "bg-lavender text-primary-deep"}`} aria-hidden>
                    {cleanName(p.name)[0]}
                  </span>
                  <span className="flex flex-1 flex-col">
                    <span className="text-body font-semibold">{cleanName(p.name)}</span>
                    <span className="text-small text-muted">
                      {p.relation === "self" ? "You" : p.relation[0].toUpperCase() + p.relation.slice(1)}
                      {p.age ? `, ${p.age}` : ""}
                      {p.sex ? `, ${p.sex}` : ""}
                    </span>
                  </span>
                  {on ? (
                    <span className="flex items-center gap-1 text-small text-primary">
                      <Icon name="check" size={20} /> Showing
                    </span>
                  ) : (
                    <span className="text-small text-primary">Show</span>
                  )}
                </button>
              </li>
            );
          })}
        </Rows>
      </Section>
      <Button kind="secondary" icon="plus" full className="mt-6" onClick={() => setAdding(true)}>
        Add a person
      </Button>
      <AddProfile
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={async (id, name) => {
          setAdding(false);
          await refresh();
          select(id);
          setMsg(`Added ${name}. Their results will show once you add a report.`);
        }}
      />
    </div>
  );
}

function AddProfile({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (id: string, name: string) => void }) {
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("mother");
  const [sex, setSex] = useState<"female" | "male" | "other">("female");
  const [year, setYear] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const y = Number(year);
  const yearOk = Number.isInteger(y) && y >= 1900 && y <= new Date().getFullYear();

  return (
    <Sheet open={open} onClose={onClose} title="Add a person">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            const p = await api.createProfile({ name: name.trim(), relation, sex, birth_year: y, consent: true });
            onSaved(p.id, p.name);
            setName("");
            setYear("");
            setConsent(false);
          } catch (e2) {
            setErr(errorText(e2));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <SelectField label="Relation" value={relation} onChange={(e) => setRelation(e.target.value)}>
            {RELATIONS.map((r) => (
              <option key={r} value={r}>
                {r === "self" ? "Me" : r[0].toUpperCase() + r.slice(1)}
              </option>
            ))}
          </SelectField>
          <SelectField label="Sex" value={sex} onChange={(e) => setSex(e.target.value as typeof sex)} help="Sets the usual ranges">
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </SelectField>
        </div>
        <Field label="Year of birth" type="number" inputMode="numeric" required min={1900} max={new Date().getFullYear()} value={year} onChange={(e) => setYear(e.target.value)} needsFix={year !== "" && !yearOk} help={year !== "" && !yearOk ? "Enter a year such as 1958" : "Used for age-based ranges and risk scores"} />
        <Checkbox label="I have this person’s permission to store their health results." checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        {err ? <Notice>{err}</Notice> : null}
        <Button type="submit" full busy={busy} disabled={!name.trim() || !yearOk || !consent}>
          Add person
        </Button>
      </form>
    </Sheet>
  );
}

"use client";

import { useState } from "react";
import { AlertCard, sortAlerts } from "@/components/health/AlertCard";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { MedicinesToday } from "@/features/medicines/MedicinesToday";
import { Empty, ErrorState, Loading } from "@/components/ui/States";
import { Notice, PageHeader, Rows, Section, Sheet } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { fmtDate, fmtTime } from "@/lib/format";
import { useProfile } from "@/lib/profile";
import type { Vital } from "@/lib/types";
import { useLoad } from "@/lib/useApi";

function vitalWords(v: Vital, field: "heart_rate" | "bp"): string {
  if (v.assessment === "learning") return "Still learning your usual";
  const keys = field === "bp" ? ["systolic", "diastolic"] : ["heart_rate"];
  const u = keys.map((k) => v.unusual[k]).find(Boolean);
  if (!u) return "Usual for you";
  return u.value > u.usual_high ? "Higher than your usual" : "Lower than your usual";
}

export default function AlertsPage() {
  const { profile } = useProfile();
  const pid = profile?.id ?? null;
  const alerts = useLoad(pid && `alerts:${pid}`, () => api.alerts(pid!));
  const meds = useLoad(pid && `meds:${pid}`, () => api.listMedicines(pid!));
  const rems = useLoad(pid && `rems:${pid}`, () => api.listReminders(pid!));
  const vitals = useLoad(pid && `vitals:${pid}`, () => api.listVitals(pid!));
  const [sheet, setSheet] = useState<null | "vital" | "medicine" | "reminder">(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!pid) return <PageHeader title="Alerts and medicines" />;
  const latest = vitals.data?.[0];
  const list = alerts.data ? sortAlerts(alerts.data.alerts) : [];
  const openRems = (rems.data ?? []).filter((r) => !r.done).sort((a, b) => a.due_on.localeCompare(b.due_on));

  return (
    <>
      <PageHeader title="Alerts and medicines" />
      {msg ? <Notice tone="good" className="mb-6">{msg}</Notice> : null}
      {err ? <Notice className="mb-6">{err}</Notice> : null}

      <div className="grid gap-x-12 gap-y-10 wide:grid-cols-2">
        <div className="flex flex-col gap-10">
          <section aria-labelledby="al-h" className="flex flex-col gap-3">
            <h2 id="al-h" className="sr-only">
              Alerts
            </h2>
            {alerts.error ? (
              <ErrorState message={alerts.error} onRetry={alerts.reload} />
            ) : !alerts.data ? (
              <Loading rows={2} />
            ) : list.length ? (
              <div className="flex flex-col gap-3 stagger">
                {list.map((a, i) => (
                  <AlertCard key={`${a.rule}-${a.marker_code ?? i}`} alert={a} />
                ))}
              </div>
            ) : (
              <Empty title="No alerts">Nothing needs your attention right now.</Empty>
            )}
          </section>

          <Section title="Reminders" id="reminders">
            {rems.error ? (
              <p className="py-3 text-small text-bad">{rems.error}</p>
            ) : !rems.data ? (
              <Loading rows={1} />
            ) : openRems.length ? (
              <Rows>
                {openRems.map((r) => (
                  <li key={r.id} className="flex min-h-[72px] items-center gap-4 py-3">
                    <Icon name="calendar" className={r.overdue ? "text-warn" : "text-primary"} />
                    <div className="flex flex-1 flex-col">
                      <span className="text-body font-semibold">{r.title}</span>
                      <span className={`text-small ${r.overdue ? "text-warn" : "text-muted"}`}>
                        {r.overdue ? `Overdue since ${fmtDate(r.due_on)}` : `Due ${fmtDate(r.due_on)}`}
                      </span>
                    </div>
                    <Button
                      kind="secondary"
                      className="min-h-11 px-4"
                      onClick={async () => {
                        setErr(null);
                        try {
                          await api.updateReminder(pid, r.id, { done: true });
                          rems.reload();
                          alerts.reload();
                          setMsg(`Marked “${r.title}” as done.`);
                        } catch (e) {
                          setErr(errorText(e));
                        }
                      }}
                    >
                      Done
                    </Button>
                  </li>
                ))}
              </Rows>
            ) : (
              <p className="py-3 text-body text-muted">No reminders due.</p>
            )}
            <button type="button" onClick={() => setSheet("reminder")} className="mt-2 flex min-h-11 items-center gap-2 self-start rounded-card px-2 text-small text-primary hover:bg-tint">
              <Icon name="plus" size={20} /> Add a reminder
            </button>
          </Section>
        </div>

        <div className="flex flex-col gap-10">
          <Section title="Medicines today" id="medicines">
            {meds.error ? (
              <p className="py-3 text-small text-bad">{meds.error}</p>
            ) : !meds.data ? (
              <Loading rows={1} />
            ) : (
              <MedicinesToday pid={pid} medicines={meds.data} onChange={(m) => meds.setData((l) => l.map((x) => (x.id === m.id ? m : x)))} />
            )}
            <button type="button" onClick={() => setSheet("medicine")} className="mt-2 flex min-h-11 items-center gap-2 self-start rounded-card px-2 text-small text-primary hover:bg-tint">
              <Icon name="plus" size={20} /> Add a medicine
            </button>
          </Section>

          <Section title="Heart rate and blood pressure" id="vitals">
            {vitals.error ? (
              <p className="py-3 text-small text-bad">{vitals.error}</p>
            ) : !vitals.data ? (
              <Loading rows={1} />
            ) : latest ? (
              <>
                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div className="flex flex-col">
                    <span className="text-value tabular-nums">{latest.heart_rate !== null ? `${latest.heart_rate} bpm` : "No reading"}</span>
                    {latest.heart_rate !== null ? (
                      <span className={`flex items-center gap-1 text-small ${vitalWords(latest, "heart_rate") === "Usual for you" ? "text-muted" : "text-warn"}`}>
                        {vitalWords(latest, "heart_rate") !== "Usual for you" && latest.assessment !== "learning" ? <Icon name="alert" size={16} /> : null}
                        {vitalWords(latest, "heart_rate")}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-col">
                    <span className="text-value tabular-nums">{latest.systolic !== null ? `${latest.systolic}/${latest.diastolic}` : "No reading"}</span>
                    {latest.systolic !== null ? <span className="text-small text-muted">{vitalWords(latest, "bp")}</span> : null}
                  </div>
                </div>
                <p className="pt-2 text-small text-muted">
                  Last reading {fmtDate(latest.taken_at)} at {fmtTime(latest.taken_at)}
                  {latest.spo2 !== null ? ` · Oxygen ${latest.spo2}%` : ""}
                  {latest.weight_kg !== null ? ` · ${latest.weight_kg} kg` : ""}
                </p>
              </>
            ) : (
              <p className="py-3 text-body text-muted">No readings yet. After a week of readings MyCareOS learns what is usual for you.</p>
            )}
            <Button kind="secondary" full className="mt-6" onClick={() => setSheet("vital")}>
              Add a reading
            </Button>
          </Section>
        </div>
      </div>

      <VitalSheet
        pid={pid}
        open={sheet === "vital"}
        onClose={() => setSheet(null)}
        onSaved={(v) => {
          setSheet(null);
          vitals.setData((l) => [v, ...l]);
          alerts.reload();
          setMsg(v.assessment === "unusual" ? "Saved. This reading is unusual for you, so it is marked above." : "Reading saved.");
        }}
      />
      <MedicineSheet
        pid={pid}
        open={sheet === "medicine"}
        onClose={() => setSheet(null)}
        onSaved={(name) => {
          setSheet(null);
          meds.reload();
          setMsg(`Added ${name}.`);
        }}
      />
      <ReminderSheet
        pid={pid}
        open={sheet === "reminder"}
        onClose={() => setSheet(null)}
        onSaved={(title) => {
          setSheet(null);
          rems.reload();
          setMsg(`Reminder added: ${title}.`);
        }}
      />
    </>
  );
}

const num = (s: string) => (s.trim() === "" ? null : Number(s));

function VitalSheet({ pid, open, onClose, onSaved }: { pid: string; open: boolean; onClose: () => void; onSaved: (v: Vital) => void }) {
  const [f, setF] = useState({ heart_rate: "", systolic: "", diastolic: "", spo2: "", weight_kg: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  return (
    <Sheet open={open} onClose={onClose} title="Add a reading">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            const v = await api.addVital(pid, {
              heart_rate: num(f.heart_rate),
              systolic: num(f.systolic),
              diastolic: num(f.diastolic),
              spo2: num(f.spo2),
              weight_kg: num(f.weight_kg),
            });
            setF({ heart_rate: "", systolic: "", diastolic: "", spo2: "", weight_kg: "" });
            onSaved(v);
          } catch (e2) {
            setErr(errorText(e2));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Heart rate (bpm)" type="number" inputMode="numeric" min={20} max={250} value={f.heart_rate} onChange={set("heart_rate")} />
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="sr-only">Blood pressure</legend>
          <Field label="Top number (systolic)" type="number" inputMode="numeric" min={50} max={260} value={f.systolic} onChange={set("systolic")} />
          <Field label="Bottom number (diastolic)" type="number" inputMode="numeric" min={30} max={160} value={f.diastolic} onChange={set("diastolic")} />
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Oxygen (SpO2 %)" type="number" inputMode="numeric" min={50} max={100} value={f.spo2} onChange={set("spo2")} />
          <Field label="Weight (kg)" type="number" inputMode="decimal" step="0.1" min={2} max={400} value={f.weight_kg} onChange={set("weight_kg")} />
        </div>
        <p className="text-small text-muted">Fill in what you measured. Leave the rest empty.</p>
        {err ? <Notice>{err}</Notice> : null}
        <Button type="submit" full busy={busy}>
          Save reading
        </Button>
      </form>
    </Sheet>
  );
}

function MedicineSheet({ pid, open, onClose, onSaved }: { pid: string; open: boolean; onClose: () => void; onSaved: (name: string) => void }) {
  const [name, setName] = useState("");
  const [dose, setDose] = useState("");
  const [schedule, setSchedule] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet open={open} onClose={onClose} title="Add a medicine">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            await api.addMedicine(pid, { name: name.trim(), dose: dose.trim() || null, schedule: schedule.trim() || null });
            onSaved(name.trim());
            setName("");
            setDose("");
            setSchedule("");
          } catch (e2) {
            setErr(errorText(e2));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="As on the prescription" />
        <Field label="Dose (optional)" maxLength={100} value={dose} onChange={(e) => setDose(e.target.value)} placeholder="For example 500 mg" />
        <Field label="When (optional)" maxLength={100} value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder="For example once a day, after breakfast" />
        <p className="text-small text-muted">This is a record for you. Ask your doctor or pharmacist before you start, stop or change a medicine.</p>
        {err ? <Notice>{err}</Notice> : null}
        <Button type="submit" full busy={busy} disabled={!name.trim()}>
          Add medicine
        </Button>
      </form>
    </Sheet>
  );
}

function ReminderSheet({ pid, open, onClose, onSaved }: { pid: string; open: boolean; onClose: () => void; onSaved: (t: string) => void }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet open={open} onClose={onClose} title="Add a reminder">
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            await api.addReminder(pid, { title: title.trim(), due_on: due });
            onSaved(title.trim());
            setTitle("");
            setDue("");
          } catch (e2) {
            setErr(errorText(e2));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="What" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example repeat HbA1c test" />
        <Field label="When" type="date" required value={due} onChange={(e) => setDue(e.target.value)} />
        {err ? <Notice>{err}</Notice> : null}
        <Button type="submit" full busy={busy} disabled={!title.trim() || !due}>
          Add reminder
        </Button>
      </form>
    </Sheet>
  );
}


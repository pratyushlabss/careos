"""Synthetic sample data for demo users. Every lab value goes through standardise(), like real uploads.

Asha Raman (sample), 52, matches the Figma screens: latest report from City Lab 8 days ago with
HbA1c 6.2, haemoglobin 11.4 (12.1 in the report before), LDL 118 (127 before), fasting glucose 96 and
creatinine 0.8. Also 24 days of logs, a blood pressure week on day 4 of 7, 95 of 150 minutes of movement
this week, 2 goals, a family doctor visit in 6 days, check-ups, symptoms and an emergency card.
Her father, Raman Krishnan (sample), 79, has 3 reports and a knee recovery plan (day 6 of 14) typed in
from his physiotherapist's sheet. All dates are relative to today. All people, labs and values are made up.
"""

from __future__ import annotations

import hashlib
import random
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .clock import local_datetime, local_today, utcnow
from .ml import anomaly, normalise
from .models import (
    CheckUp,
    DailyLog,
    DoseLog,
    EmergencyCard,
    Event,
    Goal,
    Medicine,
    PainLog,
    Profile,
    RecoveryPlan,
    RecoveryStep,
    Reminder,
    Report,
    Result,
    Symptom,
    Visit,
    VisitQuestion,
    Vital,
    Workout,
    WorkoutSet,
    now,
)
from .standardise import standardise
from .storage import get_storage

LAB_A = "City Lab"
LAB_B = "Example Pathology Centre (fictional)"
TZ = "Asia/Kolkata"

# name as printed, unit as printed, values oldest -> newest (None: not tested in that report)
ASHA = [
    ("Glycated Haemoglobin (HbA1c)", "%", [5.4, 5.4, 5.5, 5.6, 5.6, 5.9, 6.2]),
    ("Fasting Blood Sugar", "mg/dL", [90, 92, 91, 94, 93, 95, 96]),
    ("S. Cholesterol", "mg/dL", [196, 201, 198, 205, 203, 199, 192]),
    ("LDL Cholesterol", "mg/dL", [112, 118, 121, 125, 124, 127, 118]),
    ("HDL Cholesterol", "mg/dL", [55, 54, 54, 53, 54, 54, 54]),
    ("Triglycerides", "mg/dL", [130, 135, 128, 138, 132, 130, 128]),
    ("Haemoglobin", "g/dL", [12.8, 12.6, 12.5, 12.4, 12.3, 12.1, 11.4]),
    ("Serum Creatinine", "mg/dL", [0.80, 0.80, 0.82, 0.80, 0.81, 0.80, 0.80]),
    ("Vitamin D (25-OH)", "ng/mL", [24, 28, 22, 26, 21, 18, None]),
    ("TSH", "mIU/L", [2.1, 2.4, 2.2, 2.6, 2.8, 3.4, None]),
]
RANGES = {"%": "4.0 - 5.6", "Fasting Blood Sugar": "70 - 99", "S. Cholesterol": "< 200",
          "LDL Cholesterol": "< 130", "HDL Cholesterol": "> 50", "Triglycerides": "< 150",
          "Haemoglobin": "12.0 - 15.5", "Serum Creatinine": "0.5 - 1.1", "Vitamin D (25-OH)": "30 - 100",
          "TSH": "0.4 - 4.0"}
# days before today of each of Asha's reports, oldest first: about every six months, the last 8 days ago
ASHA_REPORT_DAYS = [1102, 920, 738, 556, 374, 192, 8]

FATHER = [
    ("HbA1c", "%", [6.8, 7.0, 7.2]),
    ("Creatinine", "mg/dL", [1.20, 1.35, 1.50]),
    ("eGFR", "mL/min/1.73m2", [62, 55, 48]),
    ("Potassium", "mmol/L", [4.6, 4.9, 5.2]),
    ("Hemoglobin", "g/dL", [13.6, 13.2, 12.9]),
]
KNEE_SHEET = """Knee exercises (sample sheet, fictional clinic)
Heel slides: 10 repeats, morning and evening.
Ice: 15 minutes after exercise, with a cloth over the skin.
Call the clinic if swelling or redness grows, your calf hurts, you have a fever, or you cannot put weight on it.
Review in 2 weeks."""


def _raw(v: float) -> str:
    return f"{v:g}"


def add_confirmed_report(db: Session, profile: Profile, taken_on: date, lab: str, rows: list[dict],
                         reader: str = "seed", filename: str = "sample-report.pdf") -> Report:
    digest = hashlib.sha256(f"{profile.id}:{taken_on}:{lab}:{rows}".encode()).hexdigest()
    report = Report(profile_id=profile.id, filename=filename, mime="application/pdf", sha256=digest,
                    lab_name=lab, taken_on=taken_on, status="confirmed", reader=reader,
                    raw_json={"lab_name": lab, "taken_on": taken_on.isoformat(), "rows": rows},
                    message="Sample data, not a real report.",
                    confirmed_at=min(now(), datetime.combine(taken_on + timedelta(days=1), time(9), UTC)))
    db.add(report)
    db.flush()
    for row in rows:
        std = standardise(row, profile.sex, normalise)
        if std["issue"]:
            raise ValueError(f"seed row has an issue: {row} -> {std['issue']}")
        db.add(Result(profile_id=profile.id, report_id=report.id, taken_on=taken_on, confirmed=True, **std))
    return report


def _rows(spec, i: int) -> list[dict]:
    out = []
    for name, unit, values in spec:
        v = values[i]
        if v is None:
            continue
        raw_unit, raw_value = unit, _raw(v)
        if name.startswith("Vitamin D") and i == 2:  # one lab reported vitamin D in nmol/L
            raw_unit, raw_value = "nmol/L", f"{round(v / 0.4006)}"
        out.append({"raw_name": name, "raw_value": raw_value, "raw_unit": raw_unit,
                    "raw_range": RANGES.get(name) or RANGES.get(unit)})
    return out


def _at(profile: Profile, d: date, hour: int, minute: int, latest: datetime) -> datetime:
    """A local time on day d, never later than `latest` (seeding early in the morning)."""
    return min(local_datetime(d, hour, minute, profile), latest)


def _vitals(db: Session, asha: Profile, today: date, rng: random.Random) -> None:
    t_now = utcnow()
    readings: list[tuple[datetime, dict]] = []
    for d in range(13, -1, -1):  # 14 days of morning readings; the last one, an hour ago, is unusual
        r = {"heart_rate": round(rng.gauss(72, 2.5)), "systolic": round(rng.gauss(124, 3.5)),
             "diastolic": round(rng.gauss(80, 2.5)), "spo2": rng.choice([97, 98, 98, 99]),
             "weight_kg": round(rng.gauss(68.2, 0.2), 1) if d >= 9 else None}
        if d == 0:
            r.update(heart_rate=104, systolic=122, diastolic=79)
        readings.append((t_now - timedelta(days=d, hours=1), {**r, "source": "seed"}))
    start = today - timedelta(days=3)  # blood pressure week: day 4 of 7, this evening still to do
    latest = t_now - timedelta(hours=1, minutes=30)
    for day in range(4):
        d = start + timedelta(days=day)
        for session, hour in (("morning", 7), ("evening", 19)):
            if d == today and session == "evening":
                continue
            for k in range(2):
                readings.append((_at(asha, d, hour, k, latest - timedelta(minutes=1 - k)),
                                 {"systolic": round(rng.gauss(123, 3)), "diastolic": round(rng.gauss(79, 2)),
                                  "bp_session": session, "bp_week_start": start, "source": "seed"}))
    readings.append((_at(asha, today, 6, 45, latest - timedelta(minutes=5)),
                     {"blood_sugar": 96, "blood_sugar_timing": "fasting", "source": "seed"}))
    readings.sort(key=lambda x: x[0])
    history: list[dict] = []
    fields = ("heart_rate", "systolic", "diastolic", "spo2", "weight_kg")
    for taken_at, r in readings:
        vit = {f: r.get(f) for f in fields}
        res = anomaly(history, vit) if any(v is not None for v in vit.values()) else {"assessment": None,
                                                                                     "unusual": {}}
        db.add(Vital(profile_id=asha.id, taken_at=taken_at, assessment=res["assessment"],
                     unusual=res["unusual"] or None, **r))
        if any(v is not None for v in vit.values()):
            history.append(vit)


def _daily_logs(db: Session, asha: Profile, today: date, rng: random.Random) -> None:
    """24 days ending today. Walking days are followed by longer sleep; mornings after under 6 hours of sleep
    have a higher resting heart rate. Synthetic, made so the patterns screen has something to find."""
    first = today - timedelta(days=23)
    walked = {first + timedelta(days=i): (i % 2 == 0) for i in range(24)}
    walked[today - timedelta(days=2)] = walked[today - timedelta(days=1)] = True
    short_after = {first + timedelta(days=i) for i in (3, 7, 11, 15, 19)}  # nights under 6 hours
    t_now = utcnow()
    for i in range(24):
        d = first + timedelta(days=i)
        prev = d - timedelta(days=1)
        if d == today:
            sleep = 5 + 40 / 60  # 5 h 40 min last night
        elif d == today - timedelta(days=2):
            sleep = 7.1
        elif prev in short_after:
            sleep = round(rng.uniform(5.5, 5.8), 2)
        elif walked.get(prev):
            sleep = round(rng.gauss(6.83, 0.08), 2)
        else:
            sleep = round(rng.gauss(6.25, 0.08), 2)
        resting = 80 if d == today else (round(rng.gauss(80, 0.7)) if sleep < 6 else round(rng.gauss(72, 0.7)))
        log = DailyLog(profile_id=asha.id, log_date=d, sleep_hours=sleep, resting_hr=resting,
                       sources={"sleep_hours": "manual", "resting_hr": "manual"})
        if d != today:
            log.steps = rng.randint(7000, 9500) if walked[d] else rng.randint(2500, 4500)
            log.sources = {**log.sources, "steps": "apple_health"}
        checked = d == today - timedelta(days=2) or (d < today - timedelta(days=2) and i % 3 != 1)
        if checked:
            log.checked_in_at = t_now - timedelta(days=(today - d).days, hours=3)
            log.sleep_quality = "well" if sleep >= 6.5 else "okay" if sleep >= 6 else "badly"
            log.energy = "okay" if sleep >= 6 else "low"
            log.soreness = "a_little" if walked.get(prev) else "no"
            log.mood = "good" if sleep >= 6.5 else "okay"
        db.add(log)


def _workouts(db: Session, asha: Profile, today: date) -> None:
    def strength(day: date, row_kg: float, effort: int) -> Workout:
        w = Workout(profile_id=asha.id, done_on=day, kind="strength", title="Strength, 25 minutes", minutes=25,
                    intensity="moderate", effort=effort, source="manual")
        n = 0
        for ex, reps, kg, eff in (("chair_squat", 10, None, effort - 1), ("wall_push_up", 8, None, effort),
                                  ("dumbbell_row", 10, row_kg, effort - 1)):
            for set_no in (1, 2):
                n += 1
                w.sets.append(WorkoutSet(profile_id=asha.id, exercise_id=ex, set_no=set_no, reps=reps, weight_kg=kg,
                                         effort=eff, completed=True))
        return w

    db.add_all([
        strength(today - timedelta(days=9), 8, 6),
        Workout(profile_id=asha.id, done_on=today - timedelta(days=8), kind="walk", title="Brisk walk", minutes=35,
                intensity="moderate", source="manual"),
        strength(today - timedelta(days=2), 8, 6),
        Workout(profile_id=asha.id, done_on=today - timedelta(days=2), kind="walk", title="Walk after lunch",
                minutes=30, intensity="moderate", source="manual"),
        Workout(profile_id=asha.id, done_on=today - timedelta(days=1), kind="walk", title="Evening walk", minutes=40,
                intensity="moderate", source="manual"),
    ])


def seed_demo_user(db: Session, user_id: str) -> list[Profile]:
    rng = random.Random(42)
    asha = Profile(user_id=user_id, name="Asha Raman (sample)", relation="self", sex="female",
                   consent_at=now(), is_demo=True, time_zone=TZ)
    father = Profile(user_id=user_id, name="Raman Krishnan (sample)", relation="father", sex="male",
                     consent_at=now(), is_demo=True, time_zone=TZ)
    today = local_today(asha)
    asha.birth_year, father.birth_year = today.year - 52, today.year - 79
    db.add_all([asha, father])
    db.flush()

    for i, days_ago in enumerate(ASHA_REPORT_DAYS):
        add_confirmed_report(db, asha, today - timedelta(days=days_ago), LAB_A if i % 2 == 0 or i >= 5 else LAB_B,
                             _rows(ASHA, i))
    for i, days_ago in enumerate([365, 180, 20]):
        add_confirmed_report(db, father, today - timedelta(days=days_ago), LAB_B, _rows(FATHER, i))

    _vitals(db, asha, today, rng)
    _daily_logs(db, asha, today, rng)
    _workouts(db, asha, today)

    iron = Medicine(profile_id=asha.id, name="Iron", dose="60 mg", schedule="Daily", time_of_day="morning",
                    started_on=today - timedelta(days=30))
    vit_d = Medicine(profile_id=asha.id, name="Vitamin D3", dose="1000 IU", schedule="After breakfast",
                     time_of_day="morning", started_on=today - timedelta(days=120))
    db.add_all([iron, vit_d])
    db.flush()
    db.add(DoseLog(medicine_id=iron.id, taken_on=today, taken_at=local_datetime(today, 8, 10, asha)
                   if local_datetime(today, 8, 10, asha) < utcnow() else utcnow() - timedelta(minutes=5)))
    for d in (1, 2, 3, 5, 6):
        db.add(DoseLog(medicine_id=iron.id, taken_on=today - timedelta(days=d)))
    for d in (1, 2, 4, 5, 6):
        db.add(DoseLog(medicine_id=vit_d.id, taken_on=today - timedelta(days=d)))

    visit = Visit(profile_id=asha.id, title="Family doctor", clinician="Family doctor (sample)",
                  place="Sample Family Clinic (fictional)",
                  starts_at=local_datetime(today + timedelta(days=6), 10, 30, asha))
    visit.questions = [
        VisitQuestion(profile_id=asha.id, text="What is making my haemoglobin low?", source="report", chosen=True,
                      position=0),
        VisitQuestion(profile_id=asha.id, text="When should I repeat HbA1c?", source="report", chosen=True,
                      position=1),
        VisitQuestion(profile_id=asha.id, text="Can I do harder workouts?", source="workout", chosen=False,
                      position=2),
    ]
    db.add_all([
        Reminder(profile_id=asha.id, title="Thyroid test (TSH)", due_on=today - timedelta(days=8)),
        Reminder(profile_id=asha.id, title="Repeat HbA1c", due_on=today + timedelta(days=75),
                 note="if your doctor agrees"),
        Event(profile_id=asha.id, kind="visit", title="GP visit: routine check-up",
              happened_on=today - timedelta(days=185), notes="Doctor suggested more walking and a repeat test."),
        Event(profile_id=asha.id, kind="prescription", title="Iron started",
              happened_on=today - timedelta(days=30), notes="For low haemoglobin, as the doctor advised."),
        visit,
        Goal(profile_id=asha.id, title="Move 150 minutes a week", kind="activity_minutes", target=150,
             reason="Regular movement can help blood sugar.", linked_marker="hba1c"),
        Goal(profile_id=asha.id, title="Sleep 7 hours or more", kind="sleep_nights", target=7),
        CheckUp(profile_id=asha.id, title="Eye check", kind="visit"),
        CheckUp(profile_id=asha.id, title="Blood sugar and cholesterol", kind="test",
                done_on=today - timedelta(days=8)),
        CheckUp(profile_id=asha.id, title="Yearly doctor visit", kind="visit", done_on=today - timedelta(days=21)),
        Symptom(profile_id=asha.id, description="Tired climbing the stairs", severity="medium",
                started_label="longer", started_on=today - timedelta(days=10), add_to_visit=True),
        Symptom(profile_id=asha.id, description="Tired after lunch", severity="mild", started_label="today",
                started_on=today - timedelta(days=11), ended_on=today - timedelta(days=11)),
        Symptom(profile_id=asha.id, description="Headache", severity="mild", started_label="today",
                started_on=today - timedelta(days=20), ended_on=today - timedelta(days=19)),
        EmergencyCard(profile_id=asha.id, blood_group="O positive", allergies="Penicillin",
                      medicines="Iron 60 mg, vitamin D3 1000 IU",
                      contacts=[{"name": "Raman", "relation": "husband", "phone": "+91 90000 00000"}],
                      reviewed_at=now() - timedelta(days=20), updated_at=now() - timedelta(days=20)),
    ])

    added = today - timedelta(days=6)
    plan = RecoveryPlan(profile_id=father.id, title="Knee recovery",
                        clinic_name="Sample Physiotherapy Clinic (fictional)", clinic_phone="+91 90000 00001",
                        clinician_name="Physiotherapist (sample)", starts_on=today - timedelta(days=5), days=14,
                        original_text=KNEE_SHEET,
                        source_note=f"These steps are from his physiotherapist's sheet, added on "
                                    f"{added.day} {added:%B}.",
                        warning_signs=["Swelling or redness grows", "Your calf hurts", "You have a fever",
                                       "You cannot put weight on it"])
    plan.steps = [
        RecoveryStep(profile_id=father.id, title="Heel slides", detail="10 repeats, morning", slot="morning",
                     position=0, confirmed=True),
        RecoveryStep(profile_id=father.id, title="Heel slides", detail="10 repeats, evening", slot="evening",
                     position=1, confirmed=True),
        RecoveryStep(profile_id=father.id, title="Ice, 15 minutes", detail="With a cloth over the skin", slot="any",
                     position=2, confirmed=True),
    ]
    db.add(plan)
    db.flush()
    all_steps = [s.id for s in plan.steps]
    for day, pain in enumerate([7, 6, 6, 5, 4, 3]):
        d = plan.starts_on + timedelta(days=day)
        db.add(PainLog(profile_id=father.id, plan_id=plan.id, log_date=d, pain=pain, warning_signs=[],
                       steps_done=all_steps if d < today else all_steps[:1]))
    db.commit()
    return [asha, father]


def purge_old_demos(db: Session, older_than: timedelta = timedelta(days=2)) -> int:
    """Demo tokens last 24 h; remove demo profiles (and their files) after two days."""
    old = db.scalars(select(Profile).where(Profile.is_demo.is_(True), Profile.created_at < now() - older_than)).all()
    storage = get_storage()
    for p in old:
        for r in p.reports:
            if r.storage_path:
                storage.delete(r.storage_path)
        db.delete(p)
    db.commit()
    return len(old)

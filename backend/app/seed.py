"""Synthetic sample data for demo users. Every value goes through standardise(), like real uploads.

Asha Raman (sample): female, 52, 7 reports over 3 years ending today, 14 days of vitals with
one unusual last reading, 2 medicines, 2 reminders (1 overdue). Her father: 3 reports.
All people, labs and values here are made up.
"""

from __future__ import annotations

import hashlib
import random
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .ml import anomaly, normalise
from .models import DoseLog, Event, Medicine, Profile, Reminder, Report, Result, Vital, now
from .standardise import standardise
from .storage import get_storage

LAB_A = "Sample Diagnostics Lab (fictional)"
LAB_B = "Example Pathology Centre (fictional)"

# name as printed, unit as printed, values oldest -> newest
ASHA = [
    ("Glycated Haemoglobin (HbA1c)", "%", [5.4, 5.4, 5.5, 5.6, 5.6, 5.9, 6.2]),
    ("Fasting Blood Sugar", "mg/dL", [92, 94, 95, 98, 99, 104, 112]),
    ("S. Cholesterol", "mg/dL", [188, 192, 196, 201, 205, 210, 214]),
    ("LDL Cholesterol", "mg/dL", [112, 118, 115, 120, 117, 119, 118]),
    ("HDL Cholesterol", "mg/dL", [55, 54, 53, 52, 52, 51, 50]),
    ("Triglycerides", "mg/dL", [130, 135, 140, 138, 145, 150, 158]),
    ("Haemoglobin", "g/dL", [12.8, 12.6, 12.4, 12.3, 12.1, 11.8, 11.4]),
    ("Serum Creatinine", "mg/dL", [0.80, 0.80, 0.82, 0.85, 0.84, 0.86, 0.88]),
    ("Vitamin D (25-OH)", "ng/mL", [24, 28, 22, 26, 21, 19, 18]),
    ("TSH", "mIU/L", [2.1, 2.4, 2.2, 2.6, 2.8, 3.1, 3.4]),
]
RANGES = {"%": "4.0 - 5.6", "Fasting Blood Sugar": "70 - 99", "S. Cholesterol": "< 200",
          "LDL Cholesterol": "< 130", "HDL Cholesterol": "> 50", "Triglycerides": "< 150",
          "Haemoglobin": "12.0 - 15.5", "Serum Creatinine": "0.5 - 1.1", "Vitamin D (25-OH)": "30 - 100",
          "TSH": "0.4 - 4.0"}

FATHER = [
    ("HbA1c", "%", [6.8, 7.0, 7.2]),
    ("Creatinine", "mg/dL", [1.20, 1.35, 1.50]),
    ("eGFR", "mL/min/1.73m2", [62, 55, 48]),
    ("Potassium", "mmol/L", [4.6, 4.9, 5.2]),
    ("Hemoglobin", "g/dL", [13.6, 13.2, 12.9]),
]


def _raw(v: float) -> str:
    return f"{v:g}"


def add_confirmed_report(db: Session, profile: Profile, taken_on: date, lab: str, rows: list[dict],
                         reader: str = "seed", filename: str = "sample-report.pdf") -> Report:
    digest = hashlib.sha256(f"{profile.id}:{taken_on}:{lab}:{rows}".encode()).hexdigest()
    report = Report(profile_id=profile.id, filename=filename, mime="application/pdf", sha256=digest,
                    lab_name=lab, taken_on=taken_on, status="confirmed", reader=reader,
                    raw_json={"lab_name": lab, "taken_on": taken_on.isoformat(), "rows": rows},
                    message="Sample data, not a real report.", confirmed_at=now())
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
        raw_unit, raw_value = unit, _raw(v)
        if name.startswith("Vitamin D") and i == 2:  # one lab reported vitamin D in nmol/L
            raw_unit, raw_value = "nmol/L", f"{round(v / 0.4006)}"
        out.append({"raw_name": name, "raw_value": raw_value, "raw_unit": raw_unit,
                    "raw_range": RANGES.get(name) or RANGES.get(unit)})
    return out


def seed_demo_user(db: Session, user_id: str) -> list[Profile]:
    today = date.today()
    rng = random.Random(42)
    asha = Profile(user_id=user_id, name="Asha Raman (sample)", relation="self", sex="female",
                   birth_year=today.year - 52, consent_at=now(), is_demo=True)
    father = Profile(user_id=user_id, name="Ravi Raman (sample)", relation="father", sex="male",
                     birth_year=today.year - 78, consent_at=now(), is_demo=True)
    db.add_all([asha, father])
    db.flush()

    for i in range(7):  # 7 reports, every ~6 months, the last one today
        taken = today - timedelta(days=182 * (6 - i))
        add_confirmed_report(db, asha, taken, LAB_A if i % 2 == 0 else LAB_B, _rows(ASHA, i))
    for i, days_ago in enumerate([365, 180, 20]):
        add_confirmed_report(db, father, today - timedelta(days=days_ago), LAB_B, _rows(FATHER, i))

    history: list[dict] = []
    for d in range(13, -1, -1):  # 14 days of morning readings; the last one is unusual
        r = {"heart_rate": round(rng.gauss(72, 2.5)), "systolic": round(rng.gauss(124, 3.5)),
             "diastolic": round(rng.gauss(80, 2.5)), "spo2": rng.choice([97, 98, 98, 99]),
             "weight_kg": round(rng.gauss(68.2, 0.2), 1)}
        if d == 0:
            r.update(heart_rate=108, systolic=148, diastolic=94)
        res = anomaly(history, r)
        taken_at = now() - timedelta(days=d, hours=1)  # last reading an hour ago, never in the future
        db.add(Vital(profile_id=asha.id, taken_at=taken_at, assessment=res["assessment"],
                     unusual=res["unusual"] or None, **r))
        history.append(r)

    vit_d = Medicine(profile_id=asha.id, name="Vitamin D3", dose="60,000 IU, 1 capsule", schedule="Weekly",
                     started_on=today - timedelta(days=120))
    iron = Medicine(profile_id=asha.id, name="Iron and folic acid", dose="1 tablet",
                    schedule="Daily after lunch", started_on=today - timedelta(days=30))
    db.add_all([vit_d, iron])
    db.flush()
    for d in (1, 2, 3, 5, 6):
        db.add(DoseLog(medicine_id=iron.id, taken_on=today - timedelta(days=d)))
    db.add(DoseLog(medicine_id=vit_d.id, taken_on=today - timedelta(days=(today.weekday() + 1) % 7 or 7)))

    db.add_all([
        Reminder(profile_id=asha.id, title="Repeat HbA1c test", due_on=today - timedelta(days=10)),
        Reminder(profile_id=asha.id, title="Eye check-up", due_on=today + timedelta(days=45)),
        Event(profile_id=asha.id, kind="visit", title="GP visit: routine check-up",
              happened_on=today - timedelta(days=185), notes="Doctor suggested more walking and a repeat test."),
        Event(profile_id=asha.id, kind="prescription", title="Iron and folic acid started",
              happened_on=today - timedelta(days=30), notes="For low haemoglobin."),
    ])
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

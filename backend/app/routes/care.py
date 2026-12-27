from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..auth import owned_profile
from ..clock import local_date, local_today, utcnow
from ..db import get_db
from ..health import bp_week_start_for, by_client_id, commit_new, vital_out
from ..ml import VITAL_FIELDS, anomaly
from ..models import DoseLog, Event, Medicine, Profile, Reminder, Report, Vital, aware, now
from ..schemas import MedicineOut, ReminderOut, VitalOut
from ..services import event_json, medicine_json, reminder_json

router = APIRouter(tags=["care"])


def _uuid_or_404(value: str, message: str) -> str:
    try:
        return str(uuid.UUID(value))
    except ValueError:
        raise HTTPException(404, message) from None


# Vitals -------------------------------------------------------------------------------
class VitalIn(BaseModel):
    client_id: str | None = Field(default=None, min_length=8, max_length=80, pattern=r"^[A-Za-z0-9_.:-]+$")
    taken_at: datetime | None = None
    heart_rate: float | None = Field(default=None, ge=20, le=250)
    systolic: float | None = Field(default=None, ge=50, le=260)
    diastolic: float | None = Field(default=None, ge=30, le=160)
    spo2: float | None = Field(default=None, ge=50, le=100)
    weight_kg: float | None = Field(default=None, ge=2, le=400)
    blood_sugar: float | None = Field(default=None, ge=20, le=600)  # mg/dL
    blood_sugar_timing: Literal["fasting", "before_meal", "after_meal", "random"] | None = None
    bp_session: Literal["morning", "evening"] | None = None  # part of a blood pressure week


@router.get("/profiles/{pid}/vitals", response_model=list[VitalOut])
def list_vitals(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db),
                limit: int = Query(60, ge=1, le=500)) -> list[dict]:
    rows = db.scalars(select(Vital).where(Vital.profile_id == profile.id).order_by(Vital.taken_at.desc())
                      .limit(limit)).all()
    return [vital_out(v) for v in rows]


@router.post("/profiles/{pid}/vitals", status_code=201, response_model=VitalOut)
def add_vital(body: VitalIn, response: Response, profile: Profile = Depends(owned_profile),
              db: Session = Depends(get_db)) -> dict:
    """Every reading is checked against the urgent limits (`urgent` in the reply). Re-sending the same
    client_id returns the saved reading with 200."""
    existing = by_client_id(db, Vital, profile.id, body.client_id)
    if existing:
        response.status_code = 200
        return vital_out(existing)
    reading = body.model_dump(include=set(VITAL_FIELDS))
    if all(reading[f] is None for f in VITAL_FIELDS) and body.blood_sugar is None:
        raise HTTPException(422, "Enter at least one reading, such as heart rate or blood pressure.")
    if body.bp_session and body.systolic is None:
        raise HTTPException(422, "A blood pressure week reading needs both blood pressure numbers.")
    if (body.systolic is None) != (body.diastolic is None):
        raise HTTPException(422, "Enter both blood pressure numbers: the top (systolic) and bottom (diastolic).")
    if body.systolic is not None and body.diastolic >= body.systolic:
        raise HTTPException(422, "The top blood pressure number must be higher than the bottom one. Check them.")
    taken_at = aware(body.taken_at).astimezone(UTC) if body.taken_at else now()
    if taken_at > now() + timedelta(minutes=5):
        raise HTTPException(422, "The reading time cannot be in the future. Check the date and time.")
    past = db.scalars(select(Vital).where(Vital.profile_id == profile.id, Vital.taken_at < taken_at)
                      .order_by(Vital.taken_at.desc()).limit(60)).all()
    history = [{f: getattr(v, f) for f in VITAL_FIELDS} for v in reversed(past)]
    res = anomaly(history, reading)
    bp_start = bp_week_start_for(db, profile, local_date(taken_at, profile)) if body.bp_session else None
    has_vital = any(reading[f] is not None for f in VITAL_FIELDS)
    v = Vital(profile_id=profile.id, taken_at=taken_at, assessment=res["assessment"] if has_vital else None,
              unusual=res["unusual"] or None,
              blood_sugar=body.blood_sugar, blood_sugar_timing=body.blood_sugar_timing if body.blood_sugar else None,
              bp_session=body.bp_session, bp_week_start=bp_start, client_id=body.client_id, **reading)
    v = commit_new(db, v, Vital, response)
    return vital_out(v)


# Medicines ----------------------------------------------------------------------------
class MedicineIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    dose: str | None = Field(default=None, max_length=100)
    schedule: str | None = Field(default=None, max_length=100)
    started_on: date | None = None
    time_of_day: Literal["morning", "afternoon", "evening", "night"] | None = None


class DoseIn(BaseModel):
    taken_on: date | None = None


def _medicines(db: Session, profile: Profile) -> list[Medicine]:
    return list(db.scalars(select(Medicine).where(Medicine.profile_id == profile.id).order_by(Medicine.name)
                           .options(selectinload(Medicine.doses))))


@router.get("/profiles/{pid}/medicines", response_model=list[MedicineOut])
def list_medicines(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> list[dict]:
    return [medicine_json(m) for m in _medicines(db, profile)]


@router.post("/profiles/{pid}/medicines", status_code=201, response_model=MedicineOut)
def add_medicine(body: MedicineIn, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    m = Medicine(profile_id=profile.id, name=body.name.strip(), dose=body.dose, schedule=body.schedule,
                 started_on=body.started_on or local_today(profile, utcnow()), time_of_day=body.time_of_day)
    db.add(m)
    db.commit()
    db.refresh(m)
    return medicine_json(m)


@router.post("/profiles/{pid}/medicines/{mid}/doses", status_code=201, response_model=MedicineOut)
def log_dose(mid: str, body: DoseIn | None = None, profile: Profile = Depends(owned_profile),
             db: Session = Depends(get_db)) -> dict:
    msg = "We could not find that medicine. Refresh the page and try again."
    mid = _uuid_or_404(mid, msg)
    med = db.scalar(select(Medicine).where(Medicine.id == mid, Medicine.profile_id == profile.id))
    if med is None:
        raise HTTPException(404, msg)
    today = local_today(profile, utcnow())
    day = (body.taken_on if body and body.taken_on else None) or today
    if day > today:
        raise HTTPException(422, "You cannot mark a dose for a future day.")
    if not any(d.taken_on == day for d in med.doses):
        db.add(DoseLog(medicine_id=med.id, taken_on=day, taken_at=utcnow() if day == today else None))
        try:
            db.commit()
        except IntegrityError:  # double tap: already logged
            db.rollback()
    db.refresh(med)
    return medicine_json(med)


# Reminders ----------------------------------------------------------------------------
class ReminderIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    due_on: date
    note: str | None = Field(default=None, max_length=200)


class ReminderPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    due_on: date | None = None
    done: bool | None = None


@router.get("/profiles/{pid}/reminders", response_model=list[ReminderOut])
def list_reminders(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(Reminder).where(Reminder.profile_id == profile.id).order_by(Reminder.due_on)).all()
    return [reminder_json(r) for r in rows]


@router.post("/profiles/{pid}/reminders", status_code=201, response_model=ReminderOut)
def add_reminder(body: ReminderIn, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    r = Reminder(profile_id=profile.id, title=body.title.strip(), due_on=body.due_on, note=body.note)
    db.add(r)
    db.commit()
    return reminder_json(r)


@router.patch("/profiles/{pid}/reminders/{reminder_id}", response_model=ReminderOut)
def update_reminder(reminder_id: str, body: ReminderPatch, profile: Profile = Depends(owned_profile),
                    db: Session = Depends(get_db)) -> dict:
    msg = "We could not find that reminder. Refresh the page and try again."
    reminder_id = _uuid_or_404(reminder_id, msg)
    r = db.scalar(select(Reminder).where(Reminder.id == reminder_id, Reminder.profile_id == profile.id))
    if r is None:
        raise HTTPException(404, msg)
    if body.title is not None:
        r.title = body.title.strip()
    if body.due_on is not None:
        r.due_on = body.due_on
    if body.done is not None:
        r.done_at = (r.done_at or now()) if body.done else None
    db.commit()
    return reminder_json(r)


# Events -------------------------------------------------------------------------------
class EventIn(BaseModel):
    kind: str = Field(pattern="^(visit|prescription|note)$")
    title: str = Field(min_length=1, max_length=200)
    on: date
    notes: str | None = Field(default=None, max_length=2000)


@router.get("/profiles/{pid}/events")
def list_events(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(Event).where(Event.profile_id == profile.id).order_by(Event.happened_on.desc())).all()
    return [event_json(e) for e in rows]


@router.post("/profiles/{pid}/events", status_code=201)
def add_event(body: EventIn, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    e = Event(profile_id=profile.id, kind=body.kind, title=body.title.strip(), happened_on=body.on, notes=body.notes)
    db.add(e)
    db.commit()
    return event_json(e)


# Timeline -----------------------------------------------------------------------------
@router.get("/profiles/{pid}/timeline")
def timeline(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db),
             kind: str | None = Query(None, pattern="^(report|visit|prescription|note|medicine)$")) -> list[dict]:
    items: list[dict] = []
    for r in db.scalars(select(Report).where(Report.profile_id == profile.id, Report.status == "confirmed")
                        .options(selectinload(Report.results))):
        flagged = sum(1 for x in r.results if x.status == "out_of_range")
        items.append({"kind": "report", "id": r.id, "date": r.taken_on.isoformat(),
                      "title": r.lab_name or "Lab report",
                      "detail": f"{len(r.results)} results" + (f", {flagged} out of range" if flagged else ""),
                      "report_id": r.id})
    for e in db.scalars(select(Event).where(Event.profile_id == profile.id)):
        items.append({"kind": e.kind, "id": e.id, "date": e.happened_on.isoformat(), "title": e.title,
                      "detail": e.notes, "report_id": None})
    for m in db.scalars(select(Medicine).where(Medicine.profile_id == profile.id).order_by(Medicine.name)):
        items.append({"kind": "medicine", "id": m.id, "date": m.started_on.isoformat(),
                      "title": f"Started {m.name}", "detail": ", ".join(x for x in [m.dose, m.schedule] if x) or None,
                      "report_id": None})
    if kind:
        items = [i for i in items if i["kind"] == kind]
    items.sort(key=lambda i: i["date"], reverse=True)
    return items

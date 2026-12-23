from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import User, current_user, owned_profile
from ..catalog import AREAS, MARKERS
from ..clock import DEFAULT_TZ, valid_tz
from ..db import get_db
from ..ml import trend
from ..models import Profile, Reminder, Vital, now
from ..rules import alerts_for
from ..schemas import ProfileOut
from ..services import by_marker, confirmed_results, profile_json, reminder_json, vital_json

router = APIRouter(tags=["profiles"])


class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    relation: str = Field(default="self", min_length=1, max_length=40)
    sex: str | None = Field(default=None, pattern="^(female|male|other)$")
    birth_year: int | None = Field(default=None, ge=1900, le=2100)
    consent: bool = False
    time_zone: str = Field(default=DEFAULT_TZ, max_length=60)


class ProfilePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    sex: str | None = Field(default=None, pattern="^(female|male|other)$")
    birth_year: int | None = Field(default=None, ge=1900, le=2100)
    time_zone: str | None = Field(default=None, max_length=60)
    pregnant: bool | None = None
    heart_condition: bool | None = None
    recent_surgery: bool | None = None


BAD_TZ = "Choose a time zone from the list, such as Asia/Kolkata or Australia/Sydney."


@router.get("/profiles", response_model=list[ProfileOut])
def list_profiles(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(Profile).where(Profile.user_id == user.id).order_by(Profile.created_at)).all()
    return [profile_json(p) for p in rows]


@router.post("/profiles", status_code=201, response_model=ProfileOut)
def create_profile(body: ProfileIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    if not body.consent:
        raise HTTPException(422, "Tick the consent box to agree that MyCareOS may store this health information.")
    if not valid_tz(body.time_zone):
        raise HTTPException(422, BAD_TZ)
    if body.birth_year and body.birth_year > date.today().year:
        raise HTTPException(422, "The birth year cannot be in the future. Check the year and try again.")
    p = Profile(user_id=user.id, name=body.name.strip(), relation=body.relation.strip(), sex=body.sex,
                birth_year=body.birth_year, consent_at=now(), time_zone=body.time_zone)
    db.add(p)
    db.commit()
    return profile_json(p)


@router.get("/profiles/{pid}", response_model=ProfileOut)
def get_profile(profile: Profile = Depends(owned_profile)) -> dict:
    return profile_json(profile)


@router.patch("/profiles/{pid}", response_model=ProfileOut)
def update_profile(body: ProfilePatch, profile: Profile = Depends(owned_profile),
                   db: Session = Depends(get_db)) -> dict:
    """Name, time zone (dates follow it) and the workout screening answers."""
    if body.time_zone is not None and not valid_tz(body.time_zone):
        raise HTTPException(422, BAD_TZ)
    if body.birth_year and body.birth_year > date.today().year:
        raise HTTPException(422, "The birth year cannot be in the future. Check the year and try again.")
    for f, v in body.model_dump(exclude_none=True).items():
        setattr(profile, f, v.strip() if isinstance(v, str) else v)
    db.commit()
    return profile_json(profile)


@router.get("/profiles/{pid}/dashboard")
def dashboard(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    series = by_marker(confirmed_results(db, profile.id))
    markers = []
    for code, rows in series.items():
        if code not in MARKERS:
            continue
        m, last = MARKERS[code], rows[-1]
        markers.append({
            "code": code, "name": m["name"], "area": m["area"], "about": m["about"],
            "latest": {"value": last.value, "unit": last.unit, "status": last.status, "rule": last.rule,
                       "ref_low": last.ref_low, "ref_high": last.ref_high, "taken_on": last.taken_on.isoformat(),
                       "report_id": last.report_id},
            "history": [{"taken_on": r.taken_on.isoformat(), "value": r.value, "status": r.status,
                         "report_id": r.report_id} for r in rows],
            "trend": trend([{"date": r.taken_on, "value": r.value} for r in rows], m["min_change"])})
    markers.sort(key=lambda x: (AREAS.index(x["area"]), x["name"]))
    latest_vital = db.scalar(select(Vital).where(Vital.profile_id == profile.id).order_by(Vital.taken_at.desc())
                             .limit(1))
    reminders = db.scalars(select(Reminder).where(Reminder.profile_id == profile.id, Reminder.done_at.is_(None))
                           .order_by(Reminder.due_on)).all()
    return {"profile": profile_json(profile), "alerts": alerts_for(db, profile), "markers": markers,
            "areas": [a for a in AREAS if any(mk["area"] == a for mk in markers)],
            "latest_vitals": vital_json(latest_vital) if latest_vital else None,
            "reminders": [reminder_json(r) for r in reminders]}

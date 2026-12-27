"""Today, daily check-in, daily logs, blood pressure week, symptoms and imports (daily totals only)."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import guidance as g
from ..auth import owned_profile
from ..clock import local_now, local_today, utcnow, week_start
from ..db import get_db
from ..health import (
    WEEKDAYS,
    activity_week,
    bp_week,
    by_client_id,
    coming_up,
    commit_new,
    daily_log_json,
    day_steps,
    dose_rows_between,
    doses_by_medicine,
    limits_for,
    logs_between,
    owned_row,
    related_low_markers,
    symptom_json,
    workouts_between,
)
from ..models import DailyLog, Profile, RecoveryPlan, Symptom, Workout, aware
from ..rules import alerts_for
from ..schemas import BpWeekOut, CheckInResult, DailyLogOut, ImportResult, SymptomOut, SymptomResult, TodayOut

Date = date  # fields named `date` would hide the type

router = APIRouter(tags=["track"])

ClientId = Field(default=None, min_length=8, max_length=80, pattern=r"^[A-Za-z0-9_.:-]+$")


def _check_date(day: date | None, profile: Profile) -> date:
    today = local_today(profile, utcnow())
    day = day or today
    if day > today:
        raise HTTPException(422, "The date cannot be in the future. Check the date and try again.")
    if day < today - timedelta(days=366):
        raise HTTPException(422, "The date is more than a year ago. Check the date and try again.")
    return day


# Today ------------------------------------------------------------------------------------------
@router.get("/profiles/{pid}/today", response_model=TodayOut)
def today_view(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    now_utc = utcnow()
    loc = local_now(profile, now_utc)
    today = loc.date()
    start = week_start(today)
    meds = [m for m in profile.medicines]
    logs = logs_between(db, profile, start, start + timedelta(days=6))
    ws = workouts_between(db, profile, start, start + timedelta(days=6))
    dose_logs = dose_rows_between(db, meds, start, start + timedelta(days=6))
    doses = doses_by_medicine(meds, dose_logs)
    week, done_sum, total_sum, steps_today = [], 0, 0, []
    for i in range(7):
        d = start + timedelta(days=i)
        steps = day_steps(d, logs.get(d), ws, meds, doses)
        done = sum(s["done"] for s in steps) if d <= today else 0
        week.append({"date": d.isoformat(), "weekday": WEEKDAYS[i], "done": done, "total": len(steps),
                     "is_today": d == today})
        if d <= today:
            done_sum += done
            total_sum += len(steps)
        if d == today:
            steps_today = steps

    tasks = []
    dose_rows = {row.medicine_id: row for row in dose_logs if row.taken_on == today}
    from ..health import medicine_due

    for m in sorted(meds, key=lambda m: ({"morning": 0, "afternoon": 1, "evening": 2, "night": 3}
                                         .get(m.time_of_day or "", 4), m.name)):
        if not medicine_due(m, today):
            continue
        taken = dose_rows.get(m.id)
        sub = m.schedule
        if taken is not None:
            t = local_now(profile, aware(taken.taken_at)) if taken.taken_at else None
            sub = f"Taken at {t.hour}:{t.minute:02d}" if t else "Taken today"
        tasks.append({"kind": "medicine", "id": m.id, "title": f"{m.name}, {m.dose}" if m.dose else m.name,
                      "subtitle": sub, "done": taken is not None})
    log = logs.get(today)
    tasks.append({"kind": "check_in", "id": None, "title": "Two-minute check-in", "subtitle": "Sleep, energy, soreness",
                  "done": bool(log and log.checked_in_at)})
    limits = limits_for(db, profile, today)
    act = activity_week(db, profile, today)
    moved = any(w.done_on == today for w in ws)
    if limits["mode"] == "none":
        tasks.append({"kind": "workout", "id": None, "title": "Movement", "subtitle": limits["text"], "done": moved})
    else:
        tasks.append({"kind": "workout", "id": None, "title": "Easy walk, 20 minutes",
                      "subtitle": f"{act['counted_minutes']} of {act['target_minutes']:g} minutes this week",
                      "done": moved})
    for plan in db.scalars(select(RecoveryPlan).where(RecoveryPlan.profile_id == profile.id,
                                                      RecoveryPlan.status == "active")
                           .options(selectinload(RecoveryPlan.steps), selectinload(RecoveryPlan.pain_logs))):
        day_no = (today - plan.starts_on).days + 1
        if 1 <= day_no <= plan.days:
            confirmed = [s for s in plan.steps if s.confirmed]
            pl = next((p for p in plan.pain_logs if p.log_date == today), None)
            done_ids = set(pl.steps_done or []) if pl else set()
            tasks.append({"kind": "recovery", "id": plan.id, "title": f"{plan.title}, day {day_no} of {plan.days}",
                          "subtitle": f"{sum(s.id in done_ids for s in confirmed)} of {len(confirmed)} steps done",
                          "done": bool(confirmed) and all(s.id in done_ids for s in confirmed)})
    bpw = bp_week(db, profile, today)
    if bpw["started"] and not bpw["complete"]:
        day = next(x for x in bpw["days"] if x["date"] == today.isoformat())
        session = "morning" if loc.hour < 14 else "evening"
        tasks.append({"kind": "bp_week", "id": None, "title": f"Blood pressure, {session}",
                      "subtitle": f"Day {bpw['day']} of 7, two readings", "done": day[session] >= 2})

    alerts = alerts_for(db, profile, today)
    top = None
    if alerts:
        a = alerts[0]
        top = {"level": a["level"], "rule": a["rule"], "title": a["title"], "text": a["text"]}
    hour = loc.hour
    part = "morning" if hour < 12 else "afternoon" if hour < 17 else "evening"
    first = profile.name.split()[0] if profile.name else ""
    return {"date": today.isoformat(), "time_zone": profile.time_zone or "Asia/Kolkata",
            "greeting": f"Good {part}, {first}", "profile_name": profile.name, "steps": steps_today, "week": week,
            "week_done": done_sum, "week_total": total_sum,
            "week_text": f"You logged {done_sum} of {total_sum} things this week", "tasks": tasks,
            "coming_up": coming_up(db, profile, today, now_utc)[:5], "top_alert": top, "footer": g.NOT_A_DIAGNOSIS}


# Daily check-in ---------------------------------------------------------------------------------------
class WarningSigns(BaseModel):
    chest_pain: bool = False
    fainting: bool = False
    breathing: bool = False


class CheckInIn(BaseModel):
    client_id: str | None = ClientId
    date: Date | None = None
    sleep_hours: float | None = Field(default=None, ge=0, le=24)
    sleep_quality: Literal["badly", "okay", "well"] | None = None
    energy: Literal["low", "okay", "high"] | None = None
    soreness: Literal["no", "a_little", "very"] | None = None
    mood: Literal["low", "okay", "good"] | None = None
    warning_signs: WarningSigns = WarningSigns()
    notes: str | None = Field(default=None, max_length=1000)


CHECKIN_FIELDS = ("sleep_hours", "sleep_quality", "energy", "soreness", "mood", "notes")


@router.post("/profiles/{pid}/check-in", response_model=CheckInResult, status_code=201)
def check_in(body: CheckInIn, response: Response, profile: Profile = Depends(owned_profile),
             db: Session = Depends(get_db)) -> dict:
    # Emergency signs first: nothing is saved and no AI is called.
    urgent = g.checkin_urgent(body.warning_signs.model_dump(), body.notes)
    if urgent:
        response.status_code = 200
        return {"saved": False, "urgent": urgent, "log": None}
    existing = by_client_id(db, DailyLog, profile.id, body.client_id)
    if existing:
        response.status_code = 200
        return {"saved": True, "urgent": None, "log": daily_log_json(existing)}
    day = _check_date(body.date, profile)
    log = db.scalar(select(DailyLog).where(DailyLog.profile_id == profile.id, DailyLog.log_date == day))
    created = log is None
    if created:
        log = DailyLog(profile_id=profile.id, log_date=day, client_id=body.client_id, sources={})
    elif body.client_id and not log.client_id:
        log.client_id = body.client_id
    sources = dict(log.sources or {})
    for f in CHECKIN_FIELDS:
        v = getattr(body, f)
        if v is not None:
            setattr(log, f, v)
            if f == "sleep_hours":
                sources["sleep_hours"] = "manual"
    log.sources = sources
    log.checked_in_at = utcnow()
    if created:
        log = commit_new(db, log, DailyLog, response)
    else:
        db.commit()
        response.status_code = 200
    return {"saved": True, "urgent": None, "log": daily_log_json(log)}


# Daily logs (one-tap sleep, mood, steps, resting heart rate) ------------------------------------------
class DailyLogIn(BaseModel):
    client_id: str | None = ClientId
    date: Date | None = None
    sleep_hours: float | None = Field(default=None, ge=0, le=24)
    mood: Literal["low", "okay", "good"] | None = None
    steps: int | None = Field(default=None, ge=0, le=100000)
    active_minutes: int | None = Field(default=None, ge=0, le=1440)
    resting_hr: float | None = Field(default=None, ge=20, le=250)


@router.get("/profiles/{pid}/daily-logs", response_model=list[DailyLogOut])
def list_daily_logs(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db),
                    days: int = Query(30, ge=1, le=366)) -> list[dict]:
    today = local_today(profile, utcnow())
    logs = logs_between(db, profile, today - timedelta(days=days - 1), today)
    return [daily_log_json(logs[d]) for d in sorted(logs, reverse=True)]


@router.post("/profiles/{pid}/daily-logs", response_model=DailyLogOut, status_code=201)
def add_daily_log(body: DailyLogIn, response: Response, profile: Profile = Depends(owned_profile),
                  db: Session = Depends(get_db)) -> dict:
    fields = body.model_dump(exclude={"client_id", "date"}, exclude_none=True)
    if not fields:
        raise HTTPException(422, "Enter at least one value, such as hours of sleep.")
    existing = by_client_id(db, DailyLog, profile.id, body.client_id)
    if existing:
        response.status_code = 200
        return daily_log_json(existing)
    day = _check_date(body.date, profile)
    log = db.scalar(select(DailyLog).where(DailyLog.profile_id == profile.id, DailyLog.log_date == day))
    created = log is None
    if created:
        log = DailyLog(profile_id=profile.id, log_date=day, client_id=body.client_id, sources={})
    sources = dict(log.sources or {})
    for f, v in fields.items():
        setattr(log, f, v)
        sources[f] = "manual"
    log.sources = sources
    if created:
        log = commit_new(db, log, DailyLog, response)
    else:
        db.commit()
        response.status_code = 200
    return daily_log_json(log)


# Blood pressure week ----------------------------------------------------------------------------------
@router.get("/profiles/{pid}/vitals/bp-week", response_model=BpWeekOut)
def get_bp_week(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    return bp_week(db, profile, local_today(profile, utcnow()))


# Symptoms ---------------------------------------------------------------------------------------------
class SymptomIn(BaseModel):
    client_id: str | None = ClientId
    description: str = Field(min_length=1, max_length=500)
    severity: Literal["mild", "medium", "severe"] = "mild"
    started: Literal["today", "this_week", "longer"] | None = None
    started_on: date | None = None
    add_to_visit: bool = False


class SymptomPatch(BaseModel):
    ended_on: date | None = None
    add_to_visit: bool | None = None
    severity: Literal["mild", "medium", "severe"] | None = None


@router.get("/profiles/{pid}/symptoms", response_model=list[SymptomOut])
def list_symptoms(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> list[dict]:
    today = local_today(profile, utcnow())
    rows = db.scalars(select(Symptom).where(Symptom.profile_id == profile.id)
                      .order_by(Symptom.started_on.desc(), Symptom.created_at.desc()))
    return [symptom_json(s, today, related_low_markers(db, profile, s.description)) for s in rows]


@router.post("/profiles/{pid}/symptoms", response_model=SymptomResult, status_code=201)
def add_symptom(body: SymptomIn, response: Response, profile: Profile = Depends(owned_profile),
                db: Session = Depends(get_db)) -> dict:
    found = g.detect_emergency(body.description)  # before anything is saved
    if found:
        response.status_code = 200
        return {"saved": False, "urgent": g.urgent_response(found["kind"], found["matched"]), "symptom": None}
    today = local_today(profile, utcnow())
    existing = by_client_id(db, Symptom, profile.id, body.client_id)
    if existing:
        response.status_code = 200
        return {"saved": True, "urgent": None,
                "symptom": symptom_json(existing, today, related_low_markers(db, profile, existing.description))}
    if body.started_on:
        started_on = _check_date(body.started_on, profile)
    else:  # approximate when only "today / this week / longer" is chosen
        started_on = today - timedelta(days={"today": 0, "this_week": 3, "longer": 8}.get(body.started or "today"))
    s = Symptom(profile_id=profile.id, client_id=body.client_id, description=body.description.strip(),
                severity=body.severity, started_label=body.started, started_on=started_on,
                add_to_visit=body.add_to_visit)
    s = commit_new(db, s, Symptom, response)
    return {"saved": True, "urgent": None,
            "symptom": symptom_json(s, today, related_low_markers(db, profile, s.description))}


@router.patch("/profiles/{pid}/symptoms/{sid}", response_model=SymptomOut)
def update_symptom(sid: str, body: SymptomPatch, profile: Profile = Depends(owned_profile),
                   db: Session = Depends(get_db)) -> dict:
    s = owned_row(db, Symptom, sid, profile, "We could not find that symptom. Refresh the page and try again.")
    if body.ended_on is not None:
        if body.ended_on < s.started_on:
            raise HTTPException(422, "The end date cannot be before the symptom started.")
        s.ended_on = _check_date(body.ended_on, profile)
    if body.add_to_visit is not None:
        s.add_to_visit = body.add_to_visit
    if body.severity is not None:
        s.severity = body.severity
    db.commit()
    return symptom_json(s, local_today(profile, utcnow()), related_low_markers(db, profile, s.description))


# Imports: daily totals only ----------------------------------------------------------------------------
class DailyTotal(BaseModel):
    model_config = ConfigDict(extra="forbid")  # raw samples with times are refused
    date: Date
    type: Literal["steps", "sleep", "heart_rate", "workout"]
    value: float
    intensity: Literal["light", "moderate", "vigorous"] | None = None

    @model_validator(mode="after")
    def _range(self):
        lo, hi = {"steps": (0, 100000), "sleep": (0, 24), "heart_rate": (20, 250), "workout": (1, 600)}[self.type]
        if not lo <= self.value <= hi:
            raise ValueError(f"{self.type} total must be between {lo} and {hi}")
        return self


class ImportIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source: str = Field(pattern=r"^[a-z][a-z0-9_]{1,29}$")
    totals: list[DailyTotal] = Field(min_length=1, max_length=1500)


FIELD_FOR = {"steps": "steps", "sleep": "sleep_hours", "heart_rate": "resting_hr"}


@router.post("/profiles/{pid}/imports", response_model=ImportResult)
def import_totals(body: ImportIn, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    """Steps, sleep, resting heart rate and workout minutes as one total per day per type. Re-importing the same
    date, type and source is a duplicate; a value already entered by hand or from another source is kept."""
    keys = [(t.date, t.type) for t in body.totals]
    if len(keys) != len(set(keys)):
        raise HTTPException(422, "Send one total per day for each type. Add up the readings for each day first.")
    today = local_today(profile, utcnow())
    if any(t.date > today for t in body.totals):
        raise HTTPException(422, "An imported day is in the future. Check the file and try again.")
    if body.source == "manual":
        raise HTTPException(422, "Choose the app the file came from.")
    added = updated = dupes = kept = 0
    days = sorted({t.date for t in body.totals})
    logs = logs_between(db, profile, days[0], days[-1])
    for t in body.totals:
        if t.type == "workout":
            cid = f"import:{body.source}:{t.date.isoformat()}"
            w = by_client_id(db, Workout, profile.id, cid)
            minutes = int(round(t.value))
            if w is None:
                db.add(Workout(profile_id=profile.id, client_id=cid, done_on=t.date, kind="other",
                               title="Workouts from " + body.source.replace("_", " ").title(), minutes=minutes,
                               intensity=t.intensity or "moderate", source="import"))
                added += 1
            elif w.minutes == minutes and w.intensity == (t.intensity or w.intensity):
                dupes += 1
            else:
                w.minutes, w.intensity = minutes, t.intensity or w.intensity
                updated += 1
            continue
        field = FIELD_FOR[t.type]
        value = int(round(t.value)) if field == "steps" else round(t.value, 2)
        log = logs.get(t.date)
        if log is None:
            log = DailyLog(profile_id=profile.id, log_date=t.date, sources={})
            db.add(log)
            logs[t.date] = log
        sources = dict(log.sources or {})
        current, src = getattr(log, field), sources.get(field)
        if current is None:
            setattr(log, field, value)
            sources[field] = body.source
            added += 1
        elif src == body.source:
            if current == value:
                dupes += 1
            else:
                setattr(log, field, value)
                updated += 1
        else:
            kept += 1
        log.sources = sources
    db.commit()
    return {"added": added, "updated": updated, "duplicates": dupes, "kept_existing": kept, "days": len(days)}


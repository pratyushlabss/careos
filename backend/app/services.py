"""Shared helpers: audit log, result queries and JSON shapes."""

from __future__ import annotations

from collections import defaultdict
from datetime import date

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .catalog import MARKERS
from .db import once
from .models import AuditLog, Event, Medicine, Profile, Reminder, Report, Result, Vital, aware
from .storage import get_storage


def audit(db: Session, user_id: str | None, profile_id: str | None, action: str, detail: str | None = None) -> None:
    db.add(AuditLog(user_id=user_id, profile_id=profile_id, action=action, detail=detail))


def age_of(profile: Profile, today: date | None = None) -> int | None:
    if not profile.birth_year:
        return None
    return (today or date.today()).year - profile.birth_year


def profile_json(p: Profile) -> dict:
    return {"id": p.id, "name": p.name, "relation": p.relation, "sex": p.sex, "birth_year": p.birth_year,
            "age": age_of(p), "is_demo": p.is_demo, "created_at": aware(p.created_at).isoformat(),
            "time_zone": p.time_zone or "Asia/Kolkata", "pregnant": bool(p.pregnant),
            "heart_condition": bool(p.heart_condition), "recent_surgery": bool(p.recent_surgery)}


def confirmed_results(db: Session, profile_id: str, codes: list[str] | None = None) -> list[Result]:
    q = select(Result).where(Result.profile_id == profile_id, Result.confirmed.is_(True)) \
        .order_by(Result.taken_on, Result.id)
    if codes and "loaded" not in db.info:
        return list(db.scalars(q.where(Result.marker_code.in_(codes))))
    rows = once(db, ("results", profile_id), lambda: list(db.scalars(q)))
    return [r for r in rows if not codes or r.marker_code in codes]


def reminders_of(db: Session, profile_id: str) -> list[Reminder]:
    return once(db, ("reminders", profile_id), lambda: list(db.scalars(
        select(Reminder).where(Reminder.profile_id == profile_id).order_by(Reminder.due_on))))


def latest_vital(db: Session, profile_id: str) -> Vital | None:
    return once(db, ("latest_vital", profile_id), lambda: db.scalar(
        select(Vital).where(Vital.profile_id == profile_id).order_by(Vital.taken_at.desc()).limit(1)))


def by_marker(results: list[Result]) -> dict[str, list[Result]]:
    out: dict[str, list[Result]] = defaultdict(list)
    for r in sorted(results, key=lambda r: (r.taken_on, r.id)):
        out[r.marker_code].append(r)
    return dict(out)


def delete_profiles(db: Session, profile_ids: list[str]) -> None:
    """Files first: if storage fails, this raises and the rows stay, so the delete can be tried again.
    The database removes every row that belongs to the profiles."""
    if not profile_ids:
        return
    files = db.scalars(select(Report.storage_path).where(Report.profile_id.in_(profile_ids),
                                                         Report.storage_path.is_not(None))).all()
    if files:
        get_storage().delete(*files)
    db.execute(delete(Profile).where(Profile.id.in_(profile_ids)))


def result_json(r: Result) -> dict:
    m = MARKERS.get(r.marker_code or "")
    return {"id": r.id, "report_id": r.report_id, "raw_name": r.raw_name, "raw_value": r.raw_value,
            "raw_unit": r.raw_unit, "raw_range": r.raw_range, "marker_code": r.marker_code,
            "name": m["name"] if m else None, "area": m["area"] if m else None,
            "about": m["about"] if m else None, "confidence": r.confidence, "value": r.value, "unit": r.unit,
            "ref_low": r.ref_low, "ref_high": r.ref_high, "status": r.status, "rule": r.rule, "issue": r.issue,
            "edited": r.edited, "confirmed": r.confirmed,
            "taken_on": r.taken_on.isoformat() if r.taken_on else None}


def report_json(r: Report, with_rows: bool = False) -> dict:
    d = {"id": r.id, "profile_id": r.profile_id, "filename": r.filename, "mime": r.mime, "lab_name": r.lab_name,
         "taken_on": r.taken_on.isoformat() if r.taken_on else None, "status": r.status, "reader": r.reader,
         "message": r.message, "has_file": bool(r.storage_path), "created_at": aware(r.created_at).isoformat(),
         "confirmed_at": aware(r.confirmed_at).isoformat() if r.confirmed_at else None,
         "result_count": len(r.results),
         "out_of_range_count": sum(1 for x in r.results if x.status == "out_of_range")}
    if with_rows:
        rows = [result_json(x) for x in r.results]
        rows.sort(key=lambda x: (x["issue"] is None, x["raw_name"].lower()) if r.status == "needs_review"
                  else (x["area"] or "", x["name"] or ""))
        d["rows"] = rows
    return d


def vital_json(v: Vital) -> dict:
    return {"id": v.id, "taken_at": aware(v.taken_at).isoformat(), "heart_rate": v.heart_rate,
            "systolic": v.systolic, "diastolic": v.diastolic, "spo2": v.spo2, "weight_kg": v.weight_kg,
            "assessment": v.assessment, "unusual": v.unusual or {}, "blood_sugar": v.blood_sugar,
            "blood_sugar_timing": v.blood_sugar_timing, "bp_session": v.bp_session,
            "bp_week_start": v.bp_week_start.isoformat() if v.bp_week_start else None,
            "source": v.source or "manual", "client_id": v.client_id}


def reminder_json(r: Reminder, today: date | None = None) -> dict:
    today = today or date.today()
    return {"id": r.id, "title": r.title, "due_on": r.due_on.isoformat(), "done": r.done_at is not None,
            "done_at": aware(r.done_at).isoformat() if r.done_at else None,
            "overdue": r.done_at is None and r.due_on < today, "note": r.note, "source": r.source or "user",
            "visit_id": r.visit_id}


def event_json(e: Event) -> dict:
    return {"id": e.id, "kind": e.kind, "title": e.title, "on": e.happened_on.isoformat(), "notes": e.notes}


def medicine_json(m: Medicine, today: date | None = None) -> dict:
    from datetime import timedelta

    today = today or date.today()
    week = {today - timedelta(days=i) for i in range(7)}
    taken = sorted(d.taken_on for d in m.doses if d.taken_on in week)
    days_active = min(7, max(0, (today - m.started_on).days + 1))
    weekly = "week" in (m.schedule or "").lower()
    expected = (1 if days_active else 0) if weekly else days_active
    active = m.stopped_on is None or m.stopped_on >= today
    return {"id": m.id, "name": m.name, "dose": m.dose, "schedule": m.schedule,
            "started_on": m.started_on.isoformat(), "stopped_on": m.stopped_on.isoformat() if m.stopped_on else None,
            "active": active, "taken_today": today in {d.taken_on for d in m.doses}, "time_of_day": m.time_of_day,
            "adherence_7d": {"taken": min(len(taken), expected) if expected else len(taken), "expected": expected,
                             "percent": round(100 * min(len(taken), expected) / expected) if expected else None}}

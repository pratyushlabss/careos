"""Shared logic for the version 3 routes: offline dedupe, JSON shapes, and the facts the rules need.
Every suggestion is decided in app/guidance.py; this module only gathers the person's own data."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta

from fastapi import HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import guidance as g
from .clock import local_date, local_now, local_today, week_start
from .db import once
from .models import (
    CheckUp,
    DailyLog,
    DoseLog,
    EmergencyCard,
    Goal,
    Medicine,
    PainLog,
    Profile,
    RecoveryPlan,
    Symptom,
    Visit,
    VisitQuestion,
    Vital,
    Workout,
    WorkoutSet,
    aware,
)
from .rules import vital_alerts
from .services import age_of, confirmed_results, reminders_of, vital_json

WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def uuid_or_404(value: str, message: str) -> str:
    try:
        return str(uuid.UUID(value))
    except (ValueError, AttributeError, TypeError):
        raise HTTPException(404, message) from None


def owned_row(db: Session, model, row_id: str, profile: Profile, message: str):
    rid = uuid_or_404(row_id, message)
    row = db.scalar(select(model).where(model.id == rid, model.profile_id == profile.id))
    if row is None:
        raise HTTPException(404, message)
    return row


# Offline sync: a client-made id is unique per profile --------------------------------------------
def by_client_id(db: Session, model, profile_id: str, client_id: str | None):
    if not client_id:
        return None
    return db.scalar(select(model).where(model.profile_id == profile_id, model.client_id == client_id))


def commit_new(db: Session, row, model, response: Response):
    """Insert a row; if another request with the same client_id won the race, return that row with 200."""
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = by_client_id(db, model, row.profile_id, getattr(row, "client_id", None))
        if existing is None:
            raise
        response.status_code = 200
        return existing
    return row


# JSON shapes ------------------------------------------------------------------------------------
def daily_log_json(log: DailyLog) -> dict:
    return {"id": log.id, "date": log.log_date.isoformat(), "client_id": log.client_id,
            "sleep_hours": log.sleep_hours, "sleep_quality": log.sleep_quality, "energy": log.energy,
            "soreness": log.soreness, "mood": log.mood, "steps": log.steps, "active_minutes": log.active_minutes,
            "resting_hr": log.resting_hr, "checked_in": log.checked_in_at is not None,
            "sources": dict(log.sources or {}), "notes": log.notes}


def vital_out(v: Vital) -> dict:
    d = vital_json(v)
    d["urgent"] = g.reading_urgent(v.systolic, v.diastolic, v.spo2)
    return d


def symptom_json(s: Symptom, today: date, related_low: list[str] | None = None) -> dict:
    notice = None
    if s.ended_on is None:
        notice = g.symptom_notice(s.description, s.started_on, today, related_low or [])
    return {"id": s.id, "client_id": s.client_id, "description": s.description, "severity": s.severity,
            "started_label": s.started_label, "started_on": s.started_on.isoformat(),
            "ended_on": s.ended_on.isoformat() if s.ended_on else None, "add_to_visit": s.add_to_visit,
            "created_at": aware(s.created_at).isoformat(), "notice": notice}


def set_json(s: WorkoutSet) -> dict:
    return {"id": s.id, "client_id": s.client_id, "exercise_id": s.exercise_id, "set_no": s.set_no, "reps": s.reps,
            "weight_kg": s.weight_kg, "seconds": s.seconds, "effort": s.effort, "completed": s.completed}


def workout_json(w: Workout) -> dict:
    return {"id": w.id, "client_id": w.client_id, "date": w.done_on.isoformat(), "kind": w.kind, "title": w.title,
            "minutes": w.minutes, "intensity": w.intensity, "effort": w.effort, "source": w.source,
            "notes": w.notes, "sets": [set_json(s) for s in w.sets]}


def question_json(q: VisitQuestion) -> dict:
    labels = {"report": "From your report", "workout": "From your workout plan", "symptom": "From your symptoms",
              "ask": "From Ask", "user": "Added by you"}
    return {"id": q.id, "text": q.text, "source": q.source, "source_label": labels.get(q.source, "Added by you"),
            "chosen": q.chosen, "position": q.position}


def local_text(dt: datetime, profile: Profile) -> str:
    loc = local_now(profile, aware(dt))
    return f"{loc:%A} {loc.day} {loc:%B}, {loc:%H:%M}"


def visit_json(v: Visit, profile: Profile, now_utc: datetime) -> dict:
    return {"id": v.id, "title": v.title, "clinician": v.clinician, "place": v.place,
            "starts_at": aware(v.starts_at).isoformat(), "local_text": local_text(v.starts_at, profile),
            "upcoming": aware(v.starts_at) >= now_utc, "after_notes": v.after_notes,
            "after_recorded_at": aware(v.after_recorded_at).isoformat() if v.after_recorded_at else None,
            "proposed_reminders": list(v.proposed_reminders or []),
            "questions": [question_json(q) for q in sorted(v.questions, key=lambda q: (not q.chosen, q.position))]}


def pain_json(p: PainLog) -> dict:
    return {"id": p.id, "client_id": p.client_id, "date": p.log_date.isoformat(), "pain": p.pain,
            "warning_signs": list(p.warning_signs or []), "steps_done": list(p.steps_done or []), "notes": p.notes}


def plan_json(plan: RecoveryPlan, today: date) -> dict:
    today_log = next((p for p in plan.pain_logs if p.log_date == today), None)
    done_today = set(today_log.steps_done or []) if today_log else set()
    ticked_recent = []
    for p in plan.pain_logs:
        if (today - p.log_date).days <= 1:
            ticked_recent += list(p.warning_signs or [])
    check = g.recovery_check([(p.log_date, p.pain) for p in plan.pain_logs], list(dict.fromkeys(ticked_recent)),
                             plan.clinic_name, plan.clinic_phone)
    day = max(1, min(plan.days, (today - plan.starts_on).days + 1))
    return {"id": plan.id, "title": plan.title, "clinic_name": plan.clinic_name, "clinic_phone": plan.clinic_phone,
            "clinician_name": plan.clinician_name, "starts_on": plan.starts_on.isoformat(), "days": plan.days,
            "day": day, "status": plan.status, "original_text": plan.original_text, "source_note": plan.source_note,
            "warning_signs": list(plan.warning_signs or []),
            "steps": [{"id": s.id, "title": s.title, "detail": s.detail, "slot": s.slot, "position": s.position,
                       "confirmed": s.confirmed, "done_today": s.id in done_today} for s in plan.steps],
            "pain_logs": [pain_json(p) for p in plan.pain_logs], "check": check}


# Facts the rules need --------------------------------------------------------------------------------
def latest_result(db: Session, profile: Profile, code: str):
    rows = confirmed_results(db, profile.id, [code])
    return rows[-1] if rows else None


def _out_word(r) -> str | bool:
    if r is None or not g.outside_range(r.value, r.ref_low, r.ref_high):
        return False
    return "low" if r.ref_low is not None and r.value < r.ref_low else "high"


def bp_alert_open(db: Session, profile: Profile) -> bool:
    latest = once(db, ("latest_bp", profile.id), lambda: db.scalar(
        select(Vital).where(Vital.profile_id == profile.id, Vital.systolic.is_not(None))
        .order_by(Vital.taken_at.desc()).limit(1)))
    return any(a["rule"] == "bp_very_high" for a in vital_alerts(latest))


def limits_for(db: Session, profile: Profile, today: date) -> dict:
    return g.workout_limits(age_of(profile, today), bool(profile.pregnant), bool(profile.heart_condition),
                            bool(profile.recent_surgery), _out_word(latest_result(db, profile, "haemoglobin")),
                            _out_word(latest_result(db, profile, "potassium")), bp_alert_open(db, profile))


def related_low_markers(db: Session, profile: Profile, description: str) -> list[str]:
    import re

    from .catalog import MARKERS

    out = []
    for pattern, codes in g.SYMPTOM_MARKERS.items():
        if re.search(pattern, description, re.I):
            for c in codes:
                r = latest_result(db, profile, c)
                if r is not None and r.ref_low is not None and r.value < r.ref_low:
                    out.append(MARKERS[c]["name"].lower())
    return out


def medicine_due(m: Medicine, day: date) -> bool:
    if m.started_on > day or (m.stopped_on is not None and m.stopped_on < day):
        return False
    if "week" in (m.schedule or "").lower():
        return day.weekday() == m.started_on.weekday()
    return True


def _days(db: Session, key: tuple, start: date, end: date, day_of, load) -> list:
    """Rows from start to end. In a GET request, reuses a range already loaded if it covers these days."""
    loaded = db.info.get("loaded")
    if loaded is None:
        return list(load())
    for (first, last), rows in loaded.setdefault(("days", *key), {}).items():
        if first <= start and end <= last:
            return [r for r in rows if start <= day_of(r) <= end]
    rows = loaded[("days", *key)][(start, end)] = list(load())
    return rows


def logs_between(db: Session, profile: Profile, start: date, end: date) -> dict[date, DailyLog]:
    rows = _days(db, ("daily_logs", profile.id), start, end, lambda r: r.log_date, lambda: db.scalars(
        select(DailyLog).where(DailyLog.profile_id == profile.id, DailyLog.log_date >= start,
                               DailyLog.log_date <= end)))
    return {r.log_date: r for r in rows}


def workouts_between(db: Session, profile: Profile, start: date, end: date) -> list[Workout]:
    return _days(db, ("workouts", profile.id), start, end, lambda w: w.done_on, lambda: db.scalars(
        select(Workout).where(Workout.profile_id == profile.id, Workout.done_on >= start,
                              Workout.done_on <= end).order_by(Workout.done_on)))


def dose_rows_between(db: Session, meds: list[Medicine], start: date, end: date) -> list[DoseLog]:
    ids = [m.id for m in meds]
    if not ids:
        return []
    return list(db.scalars(select(DoseLog).where(DoseLog.medicine_id.in_(ids), DoseLog.taken_on >= start,
                                                 DoseLog.taken_on <= end)))


def doses_by_medicine(meds: list[Medicine], rows: list[DoseLog]) -> dict[str, set[date]]:
    out: dict[str, set[date]] = {m.id: set() for m in meds}
    for d in rows:
        out[d.medicine_id].add(d.taken_on)
    return out


def doses_between(db: Session, meds: list[Medicine], start: date, end: date) -> dict[str, set[date]]:
    return doses_by_medicine(meds, dose_rows_between(db, meds, start, end))


def day_steps(day: date, log: DailyLog | None, workouts: list[Workout], meds: list[Medicine],
              doses: dict[str, set[date]]) -> list[dict]:
    """Day tube: one step each for check-in, movement, sleep and medicines logged (three when no medicine is
    due). They show logging, not health."""
    steps = [
        {"key": "check_in", "label": "Check-in", "done": bool(log and log.checked_in_at)},
        {"key": "movement", "label": "Movement",
         "done": any(w.done_on == day for w in workouts) or bool(log and ((log.steps or 0) > 0
                                                                          or (log.active_minutes or 0) > 0))},
        {"key": "sleep", "label": "Sleep", "done": bool(log and log.sleep_hours is not None)},
    ]
    due = [m for m in meds if medicine_due(m, day)]
    if due:
        steps.append({"key": "medicines", "label": "Medicines",
                      "done": any(day in doses.get(m.id, set()) for m in due)})
    return steps


def activity_target(db: Session, profile: Profile) -> float | None:
    goal = once(db, ("activity_goal", profile.id), lambda: db.scalar(
        select(Goal).where(Goal.profile_id == profile.id, Goal.active.is_(True), Goal.kind == "activity_minutes")))
    return goal.target if goal and goal.target else None


def activity_week(db: Session, profile: Profile, any_day: date) -> dict:
    start = week_start(any_day)
    ws = workouts_between(db, profile, start, start + timedelta(days=6))
    a = g.weekly_activity([{"date": w.done_on, "minutes": w.minutes, "intensity": w.intensity, "kind": w.kind}
                           for w in ws], activity_target(db, profile))
    return {"week_start": start.isoformat(), **a}


def bp_week(db: Session, profile: Profile, today: date) -> dict:
    newest = select(func.max(Vital.bp_week_start)).where(Vital.profile_id == profile.id).scalar_subquery()
    rows = list(db.scalars(select(Vital).where(Vital.profile_id == profile.id, Vital.bp_week_start == newest)
                           .order_by(Vital.taken_at)))
    start = rows[0].bp_week_start if rows else None
    readings = [{"date": local_date(aware(v.taken_at), profile), "session": v.bp_session, "systolic": v.systolic,
                 "diastolic": v.diastolic} for v in rows if v.systolic is not None and v.diastolic is not None]
    t = g.RULES["bp_week_average"].texts
    return {**g.bp_week_summary(readings, start, today), "intro": t["intro"], "how": t["how"], "grid": t["grid"],
            "readings": [vital_out(v) for v in rows]}


def bp_week_start_for(db: Session, profile: Profile, reading_day: date) -> date:
    start = db.scalar(select(Vital.bp_week_start).where(Vital.profile_id == profile.id,
                                                        Vital.bp_week_start.is_not(None))
                      .order_by(Vital.bp_week_start.desc()).limit(1))
    if start is not None and 0 <= (reading_day - start).days < g.BP_WEEK_DAYS:
        return start
    return reading_day


def active_goals(db: Session, profile: Profile) -> list[Goal]:
    return list(db.scalars(select(Goal).where(Goal.profile_id == profile.id, Goal.active.is_(True))
                           .order_by(Goal.created_at)))


def goal_json(db: Session, goal: Goal, profile: Profile, today: date) -> dict:
    start = week_start(today)
    elapsed = (today - start).days + 1
    progress = text = week = None
    if goal.kind == "activity_minutes":
        a = activity_week(db, profile, today)
        ws = workouts_between(db, profile, start, start + timedelta(days=6))
        progress = a["counted_minutes"]
        text = f"{progress} minutes so far"
        week = [any(w.done_on == start + timedelta(days=i) and w.intensity != "light" for w in ws)
                for i in range(7)]
    elif goal.kind == "sleep_nights":
        logs = logs_between(db, profile, start, start + timedelta(days=6))
        target = goal.target or 7
        week = [bool(logs.get(start + timedelta(days=i)) and logs[start + timedelta(days=i)].sleep_hours is not None
                     and logs[start + timedelta(days=i)].sleep_hours >= target) for i in range(7)]
        progress = sum(week)
        text = f"{progress} of {elapsed} nights so far"
    return {"id": goal.id, "title": goal.title, "kind": goal.kind, "target": goal.target, "per_week": goal.per_week,
            "reason": goal.reason, "linked_marker": goal.linked_marker, "active": goal.active, "progress": progress,
            "progress_text": text, "week": week}


def card_json(card: EmergencyCard | None, profile: Profile, db: Session, today: date) -> dict:
    meds = [m for m in profile.medicines if m.stopped_on is None or m.stopped_on >= today]
    suggestion = ", ".join(f"{m.name} {m.dose}".strip() if m.dose else m.name for m in meds) or None
    t = g.RULES["emergency_card_review"].texts
    base = {"profile_name": profile.name, "age": age_of(profile, today), "medicines_suggestion": suggestion,
            "note": t["note"], "privacy": t["privacy"], "calls": g.CALLS_EMERGENCY + g.CALLS_CRISIS}
    if card is None:
        return {**base, "exists": False, "blood_group": None, "allergies": None, "conditions": None,
                "medicines": None, "contacts": [], "notes": None, "reviewed_at": None, "review": None}
    return {**base, "exists": True, "blood_group": card.blood_group, "allergies": card.allergies,
            "conditions": card.conditions, "medicines": card.medicines, "contacts": list(card.contacts or []),
            "notes": card.notes, "reviewed_at": aware(card.reviewed_at).isoformat(),
            "review": g.emergency_card_review(aware(card.reviewed_at), today)}


def coming_up(db: Session, profile: Profile, today: date, now_utc: datetime, days: int = 120) -> list[dict]:
    out = []
    for v in db.scalars(select(Visit).where(Visit.profile_id == profile.id, Visit.starts_at >= now_utc)
                        .order_by(Visit.starts_at)):
        d = local_date(aware(v.starts_at), profile)
        if (d - today).days <= days:
            out.append({"kind": "visit", "id": v.id, "title": v.title, "subtitle": local_text(v.starts_at, profile),
                        "date": d.isoformat()})
    for r in reminders_of(db, profile.id):
        if r.done_at is None and 0 <= (r.due_on - today).days <= days:
            when = f"{r.due_on:%A} {r.due_on.day} {r.due_on:%B}" if (r.due_on - today).days <= 60 \
                else f"{r.due_on:%B %Y}"
            out.append({"kind": "reminder", "id": r.id, "title": r.title,
                        "subtitle": f"{when}, {r.note}" if r.note else when, "date": r.due_on.isoformat()})
    for c in db.scalars(select(CheckUp).where(CheckUp.profile_id == profile.id, CheckUp.done_on.is_(None),
                                              CheckUp.due_on > today)):
        if (c.due_on - today).days <= days:
            out.append({"kind": "check_up", "id": c.id, "title": c.title,
                        "subtitle": f"Due {c.due_on.day} {c.due_on:%B %Y}", "date": c.due_on.isoformat()})
    card = db.scalar(select(EmergencyCard).where(EmergencyCard.profile_id == profile.id))
    if card is not None:
        review = g.emergency_card_review(aware(card.reviewed_at), today)
        due = date.fromisoformat(review["due_on"])
        if (due - today).days <= days:
            out.append({"kind": "emergency_card", "id": card.id, "title": "Check your emergency card",
                        "subtitle": review["text"], "date": max(due, today).isoformat()})
    out.sort(key=lambda x: x["date"])
    return out


def sleep_text(hours: float | None) -> str | None:
    if hours is None:
        return None
    h, m = int(hours), round((hours - int(hours)) * 60)
    if m == 60:
        h, m = h + 1, 0
    return f"{h} h {m} min" if m else f"{h} h"


def today_local(profile: Profile) -> date:
    return local_today(profile)

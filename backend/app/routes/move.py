"""Workouts, sets, readiness, the exercise library, goals and recovery plans."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import guidance as g
from ..auth import User, current_user, owned_profile
from ..clock import local_today, utcnow
from ..db import get_db
from ..exercises import BY_ID, EQUIPMENT, EXERCISES, LEVELS, choose
from ..health import (
    active_goals,
    activity_week,
    by_client_id,
    commit_new,
    goal_json,
    limits_for,
    owned_row,
    plan_json,
    set_json,
    workout_json,
)
from ..models import DailyLog, Goal, PainLog, Profile, RecoveryPlan, RecoveryStep, Workout, WorkoutSet, now
from ..schemas import (
    ActivityOut,
    Exercise,
    GoalOut,
    GoalsOut,
    ReadinessOut,
    RecoveryPlanOut,
    RecoveryStepOut,
    Urgent,
    WorkoutOut,
    WorkoutPlanOut,
    WorkoutSetOut,
)

Date = date  # fields named `date` would hide the type

router = APIRouter(tags=["move"])
ClientId = Field(default=None, min_length=8, max_length=80, pattern=r"^[A-Za-z0-9_.:-]+$")
MAX_ACTIVE_GOALS = 3


def _past_day(day: date | None, profile: Profile) -> date:
    today = local_today(profile, utcnow())
    day = day or today
    if day > today:
        raise HTTPException(422, "The date cannot be in the future. Check the date and try again.")
    return day


# Exercise library -------------------------------------------------------------------------------------
@router.get("/exercises", response_model=list[Exercise])
def list_exercises(user: User = Depends(current_user),
                   equipment: Literal["none", "chair", "wall", "dumbbells", "band"] | None = None,
                   level: Literal["beginner", "intermediate"] | None = None,
                   max_minutes: int | None = Query(None, ge=1, le=120)) -> list[dict]:
    """The fixed exercise library written in the repository."""
    return [e for e in EXERCISES if (equipment is None or e["equipment"] == equipment)
            and (level is None or e["level"] == level) and (max_minutes is None or e["minutes"] <= max_minutes)]


# Workouts ------------------------------------------------------------------------------------------------
class SetIn(BaseModel):
    client_id: str | None = ClientId
    exercise_id: str = Field(min_length=1, max_length=60)
    set_no: int = Field(default=1, ge=1, le=50)
    reps: int | None = Field(default=None, ge=0, le=500)
    weight_kg: float | None = Field(default=None, ge=0, le=300)
    seconds: int | None = Field(default=None, ge=0, le=7200)
    effort: int | None = Field(default=None, ge=1, le=10)
    completed: bool = True


class WorkoutIn(BaseModel):
    client_id: str | None = ClientId
    date: Date | None = None
    kind: Literal["strength", "walk", "cardio", "mobility", "sport", "other"]
    title: str = Field(min_length=1, max_length=120)
    minutes: int = Field(ge=1, le=600)
    intensity: Literal["light", "moderate", "vigorous"] = "moderate"
    effort: int | None = Field(default=None, ge=1, le=10)
    notes: str | None = Field(default=None, max_length=1000)
    sets: list[SetIn] = Field(default_factory=list, max_length=60)


def _check_exercise(exercise_id: str) -> None:
    if exercise_id not in BY_ID and not exercise_id.startswith("custom:"):
        raise HTTPException(422, "Pick an exercise from the library, or name your own starting with custom:.")


@router.get("/profiles/{pid}/workouts", response_model=list[WorkoutOut])
def list_workouts(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db),
                  days: int = Query(28, ge=1, le=366)) -> list[dict]:
    since = local_today(profile, utcnow()) - timedelta(days=days - 1)
    rows = db.scalars(select(Workout).where(Workout.profile_id == profile.id, Workout.done_on >= since)
                      .order_by(Workout.done_on.desc(), Workout.created_at.desc())
                      .options(selectinload(Workout.sets)))
    return [workout_json(w) for w in rows]


@router.post("/profiles/{pid}/workouts", response_model=WorkoutOut, status_code=201)
def add_workout(body: WorkoutIn, response: Response, profile: Profile = Depends(owned_profile),
                db: Session = Depends(get_db)) -> dict:
    existing = by_client_id(db, Workout, profile.id, body.client_id)
    if existing:
        response.status_code = 200
        return workout_json(existing)
    for s in body.sets:
        _check_exercise(s.exercise_id)
    w = Workout(profile_id=profile.id, client_id=body.client_id, done_on=_past_day(body.date, profile),
                kind=body.kind, title=body.title.strip(), minutes=body.minutes, intensity=body.intensity,
                effort=body.effort, notes=body.notes, source="manual")
    for s in body.sets:
        w.sets.append(WorkoutSet(profile_id=profile.id, **s.model_dump()))
    w = commit_new(db, w, Workout, response)
    db.refresh(w)
    return workout_json(w)


@router.post("/profiles/{pid}/workouts/{wid}/sets", response_model=WorkoutSetOut, status_code=201)
def add_set(wid: str, body: SetIn, response: Response, profile: Profile = Depends(owned_profile),
            db: Session = Depends(get_db)) -> dict:
    w = owned_row(db, Workout, wid, profile, "We could not find that workout. Refresh the page and try again.")
    existing = by_client_id(db, WorkoutSet, profile.id, body.client_id)
    if existing:
        response.status_code = 200
        return set_json(existing)
    _check_exercise(body.exercise_id)
    s = WorkoutSet(profile_id=profile.id, workout_id=w.id, **body.model_dump())
    return set_json(commit_new(db, s, WorkoutSet, response))


@router.get("/profiles/{pid}/workouts/week", response_model=ActivityOut)
def workout_week(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db),
                 day: date | None = None) -> dict:
    return activity_week(db, profile, day or local_today(profile, utcnow()))


def _join(parts: list[str]) -> str:
    if not parts:
        return ""
    s = parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + (", and " if len(parts) > 2 else " and ") + parts[-1]
    return s[0].upper() + s[1:] + "."


def _readiness(db: Session, profile: Profile, today: date) -> tuple[dict, dict]:
    log = db.scalar(select(DailyLog).where(DailyLog.profile_id == profile.id, DailyLog.log_date == today))
    hist = db.scalars(select(DailyLog.resting_hr).where(DailyLog.profile_id == profile.id,
                                                        DailyLog.log_date < today,
                                                        DailyLog.log_date >= today - timedelta(days=28),
                                                        DailyLog.resting_hr.is_not(None))).all()
    r = g.readiness(log.sleep_hours if log else None, log.soreness if log else None, log.energy if log else None,
                    log.resting_hr if log else None, list(hist))
    return r, limits_for(db, profile, today)


def _sessions(db: Session, profile: Profile) -> dict[str, list[dict]]:
    """Per exercise, one entry per workout: completed if every set was, effort = hardest set."""
    out: dict[str, list[dict]] = {}
    rows = db.scalars(select(Workout).where(Workout.profile_id == profile.id)
                      .order_by(Workout.done_on, Workout.created_at).options(selectinload(Workout.sets)))
    for w in rows:
        per: dict[str, list[WorkoutSet]] = {}
        for s in w.sets:
            per.setdefault(s.exercise_id, []).append(s)
        for ex, sets in per.items():
            efforts = [s.effort for s in sets if s.effort is not None]
            out.setdefault(ex, []).append({"completed": all(s.completed for s in sets),
                                           "effort": max(efforts) if efforts else None,
                                           "reps": sets[-1].reps, "weight_kg": sets[-1].weight_kg})
    return out


@router.get("/profiles/{pid}/readiness", response_model=ReadinessOut)
def readiness_view(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    today = local_today(profile, utcnow())
    r, limits = _readiness(db, profile, today)
    if limits["mode"] == "none":
        headline, reasons = limits["text"], limits["reasons"]
    else:
        level = "rest" if r["level"] == "rest" else "go_lighter" if (
            r["level"] == "go_lighter" or limits["mode"] == "light") else "as_planned"
        headline = g.RULES["readiness"].texts[level]
        reasons = r["reasons"] + limits["reasons"]
    text = _join(reasons)
    if limits["mode"] == "light":
        text = f"{text} {limits['text']}".strip()
    progs = []
    if limits["mode"] == "normal" and r["level"] == "as_planned":
        for ex, sessions in _sessions(db, profile).items():
            p = g.progression(sessions, limits["mode"])
            if p:
                progs.append({"exercise_id": ex, **p})
    return {"date": today.isoformat(), "readiness": r, "limits": limits, "headline": headline, "text": text,
            "stop_signs": g.STOP_SIGNS, "progressions": progs}


@router.get("/profiles/{pid}/workouts/plan", response_model=WorkoutPlanOut)
def workout_plan(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db),
                 equipment: str = Query("none", max_length=60), minutes: int = Query(25, ge=5, le=90),
                 level: Literal["beginner", "intermediate"] = "beginner") -> dict:
    """Builds a session from the fixed library. No suggestions for people screened out; light only when
    limits or readiness say so; "go lighter" lowers weight by a quarter and drops a set."""
    gear = [e.strip() for e in equipment.split(",") if e.strip()]
    if any(e not in EQUIPMENT for e in gear):
        raise HTTPException(422, "Choose equipment from: none, chair, wall, dumbbells, band.")
    today = local_today(profile, utcnow())
    r, limits = _readiness(db, profile, today)
    base = {"minutes": minutes, "level": level, "equipment": gear, "limits": limits, "readiness": r,
            "stop_signs": g.STOP_SIGNS}
    if limits["mode"] == "none":
        return {**base, "allowed": False, "title": limits["text"], "items": []}
    light_only = limits["mode"] == "light" or r["level"] == "rest"
    lighter = r["level"] == "go_lighter"
    chosen = choose(gear, minutes, level if level in LEVELS else "beginner", light_only)
    last_weight = {}
    for ex, sessions in _sessions(db, profile).items():
        if sessions and sessions[-1]["weight_kg"]:
            last_weight[ex] = sessions[-1]["weight_kg"]
    items = []
    for e in chosen:
        sets, weight, note = e["sets"], last_weight.get(e["id"]) if e["equipment"] == "dumbbells" else None, None
        if lighter or light_only:
            sets = max(1, sets - 1)
            if weight:
                planned = weight
                weight = max(1.0, round(weight * 0.75))
                note = f"Planned {planned:g} kg, lowered for today."
        items.append({"exercise": e, "sets": sets, "reps": e["reps"], "seconds": e["seconds"], "weight_kg": weight,
                      "note": note})
    kind = "Light movement" if light_only else "Strength" if any(e["kind"] == "strength" for e in chosen) \
        else "Movement"
    return {**base, "allowed": True, "title": f"{kind}, {sum(e['minutes'] for e in chosen)} minutes", "items": items}


# Goals ----------------------------------------------------------------------------------------------------
class GoalIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    kind: Literal["activity_minutes", "sleep_nights", "custom"] = "custom"
    target: float | None = Field(default=None, gt=0, le=1000)
    per_week: int | None = Field(default=None, ge=1, le=7)
    reason: str | None = Field(default=None, max_length=300)
    linked_marker: str | None = Field(default=None, max_length=40)


class GoalPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    target: float | None = Field(default=None, gt=0, le=1000)
    reason: str | None = Field(default=None, max_length=300)
    active: bool | None = None


TOO_MANY = "You already have 3 active goals. Finish or pause one before adding another."


@router.get("/profiles/{pid}/goals", response_model=GoalsOut)
def list_goals(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    today = local_today(profile, utcnow())
    rows = db.scalars(select(Goal).where(Goal.profile_id == profile.id)
                      .order_by(Goal.active.desc(), Goal.created_at)).all()
    return {"goals": [goal_json(db, x, profile, today) for x in rows], "active_count": sum(x.active for x in rows),
            "max_active": MAX_ACTIVE_GOALS, "why": g.RULES["who_weekly_activity"].texts["why"],
            "rule": g.ref("who_weekly_activity")}


@router.post("/profiles/{pid}/goals", response_model=GoalOut, status_code=201)
def add_goal(body: GoalIn, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    if len(active_goals(db, profile)) >= MAX_ACTIVE_GOALS:
        raise HTTPException(409, TOO_MANY)
    if body.kind == "sleep_nights" and body.target and body.target > 24:
        raise HTTPException(422, "Sleep goals are in hours a night. Enter 24 or less.")
    goal = Goal(profile_id=profile.id, **body.model_dump())
    db.add(goal)
    db.commit()
    return goal_json(db, goal, profile, local_today(profile, utcnow()))


@router.patch("/profiles/{pid}/goals/{gid}", response_model=GoalOut)
def update_goal(gid: str, body: GoalPatch, profile: Profile = Depends(owned_profile),
                db: Session = Depends(get_db)) -> dict:
    goal = owned_row(db, Goal, gid, profile, "We could not find that goal. Refresh the page and try again.")
    if body.active is True and not goal.active and len(active_goals(db, profile)) >= MAX_ACTIVE_GOALS:
        raise HTTPException(409, TOO_MANY)
    for f in ("title", "target", "reason"):
        if getattr(body, f) is not None:
            setattr(goal, f, getattr(body, f))
    if body.active is not None:
        goal.active = body.active
        goal.ended_at = None if body.active else now()
    db.commit()
    return goal_json(db, goal, profile, local_today(profile, utcnow()))


@router.delete("/profiles/{pid}/goals/{gid}", status_code=204)
def delete_goal(gid: str, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> Response:
    goal = owned_row(db, Goal, gid, profile, "We could not find that goal. Refresh the page and try again.")
    db.delete(goal)
    db.commit()
    return Response(status_code=204)


# Recovery plans -------------------------------------------------------------------------------------------
class StepIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    detail: str | None = Field(default=None, max_length=300)
    slot: Literal["morning", "afternoon", "evening", "any"] = "any"


class PlanIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    clinic_name: str | None = Field(default=None, max_length=120)
    clinic_phone: str | None = Field(default=None, max_length=40)
    clinician_name: str | None = Field(default=None, max_length=120)
    starts_on: date | None = None
    days: int = Field(ge=1, le=365)
    original_text: str | None = Field(default=None, max_length=5000)
    source_note: str | None = Field(default=None, max_length=200)
    warning_signs: list[str] = Field(default_factory=list, max_length=20)
    steps: list[StepIn] = Field(default_factory=list, max_length=30)


class PainIn(BaseModel):
    client_id: str | None = ClientId
    date: Date | None = None
    pain: int | None = Field(default=None, ge=0, le=10)
    warning_signs: list[str] = Field(default_factory=list, max_length=20)
    notes: str | None = Field(default=None, max_length=1000)


class StepDoneIn(BaseModel):
    done: bool = True
    date: Date | None = None


class PainResult(BaseModel):
    saved: bool
    urgent: Urgent | None = None
    plan: RecoveryPlanOut | None = None


PLAN_404 = "We could not find that recovery plan. Refresh the page and try again."


def _plan(db: Session, profile: Profile, plan_id: str) -> RecoveryPlan:
    return owned_row(db, RecoveryPlan, plan_id, profile, PLAN_404)


@router.get("/profiles/{pid}/recovery-plans", response_model=list[RecoveryPlanOut])
def list_plans(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> list[dict]:
    today = local_today(profile, utcnow())
    rows = db.scalars(select(RecoveryPlan).where(RecoveryPlan.profile_id == profile.id)
                      .order_by(RecoveryPlan.status, RecoveryPlan.starts_on.desc())
                      .options(selectinload(RecoveryPlan.steps), selectinload(RecoveryPlan.pain_logs)))
    return [plan_json(p, today) for p in rows]


@router.post("/profiles/{pid}/recovery-plans", response_model=RecoveryPlanOut, status_code=201)
def add_plan(body: PlanIn, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    """The person types the steps from their own clinician's sheet. Each step starts unconfirmed and is only
    scheduled after they confirm it."""
    today = local_today(profile, utcnow())
    plan = RecoveryPlan(profile_id=profile.id, title=body.title.strip(), clinic_name=body.clinic_name,
                        clinic_phone=body.clinic_phone, clinician_name=body.clinician_name,
                        starts_on=body.starts_on or today, days=body.days, original_text=body.original_text,
                        source_note=body.source_note,
                        warning_signs=[w.strip() for w in body.warning_signs if w.strip()])
    for i, s in enumerate(body.steps):
        plan.steps.append(RecoveryStep(profile_id=profile.id, title=s.title.strip(), detail=s.detail, slot=s.slot,
                                       position=i, confirmed=False))
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan_json(plan, today)


@router.get("/profiles/{pid}/recovery-plans/{plan_id}", response_model=RecoveryPlanOut)
def get_plan(plan_id: str, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    return plan_json(_plan(db, profile, plan_id), local_today(profile, utcnow()))


@router.post("/profiles/{pid}/recovery-plans/{plan_id}/steps", response_model=RecoveryStepOut, status_code=201)
def add_step(plan_id: str, body: StepIn, profile: Profile = Depends(owned_profile),
             db: Session = Depends(get_db)) -> dict:
    plan = _plan(db, profile, plan_id)
    step = RecoveryStep(profile_id=profile.id, plan_id=plan.id, title=body.title.strip(), detail=body.detail,
                        slot=body.slot, position=len(plan.steps), confirmed=False)
    db.add(step)
    db.commit()
    return {"id": step.id, "title": step.title, "detail": step.detail, "slot": step.slot, "position": step.position,
            "confirmed": False, "done_today": False}


def _step(db: Session, plan: RecoveryPlan, step_id: str) -> RecoveryStep:
    step = next((s for s in plan.steps if s.id == step_id), None)
    if step is None:
        raise HTTPException(404, "We could not find that step. Refresh the page and try again.")
    return step


@router.post("/profiles/{pid}/recovery-plans/{plan_id}/steps/{step_id}/confirm", response_model=RecoveryPlanOut)
def confirm_step(plan_id: str, step_id: str, profile: Profile = Depends(owned_profile),
                 db: Session = Depends(get_db)) -> dict:
    plan = _plan(db, profile, plan_id)
    _step(db, plan, step_id).confirmed = True
    db.commit()
    return plan_json(plan, local_today(profile, utcnow()))


def _day_log(db: Session, plan: RecoveryPlan, profile: Profile, day: date) -> PainLog:
    log = next((p for p in plan.pain_logs if p.log_date == day), None)
    if log is None:
        log = PainLog(profile_id=profile.id, plan_id=plan.id, log_date=day, warning_signs=[], steps_done=[])
        plan.pain_logs.append(log)
    return log


@router.post("/profiles/{pid}/recovery-plans/{plan_id}/steps/{step_id}/done", response_model=RecoveryPlanOut)
def step_done(plan_id: str, step_id: str, body: StepDoneIn | None = None, profile: Profile = Depends(owned_profile),
              db: Session = Depends(get_db)) -> dict:
    plan = _plan(db, profile, plan_id)
    step = _step(db, plan, step_id)
    if not step.confirmed:
        raise HTTPException(409, "Confirm this step against your clinic's sheet before ticking it off.")
    body = body or StepDoneIn()
    log = _day_log(db, plan, profile, _past_day(body.date, profile))
    done = [s for s in (log.steps_done or []) if s != step.id]
    log.steps_done = done + [step.id] if body.done else done
    db.commit()
    db.refresh(plan)
    return plan_json(plan, local_today(profile, utcnow()))


@router.post("/profiles/{pid}/recovery-plans/{plan_id}/pain", response_model=PainResult, status_code=201)
def log_pain(plan_id: str, body: PainIn, response: Response, profile: Profile = Depends(owned_profile),
             db: Session = Depends(get_db)) -> dict:
    found = g.detect_emergency(body.notes)  # before saving
    if found:
        response.status_code = 200
        return {"saved": False, "urgent": g.urgent_response(found["kind"], found["matched"]), "plan": None}
    plan = _plan(db, profile, plan_id)
    today = local_today(profile, utcnow())
    if by_client_id(db, PainLog, profile.id, body.client_id):
        response.status_code = 200
        return {"saved": True, "urgent": None, "plan": plan_json(plan, today)}
    unknown = [w for w in body.warning_signs if w not in (plan.warning_signs or [])]
    if unknown:
        raise HTTPException(422, "Tick only the warning signs listed on your clinic's sheet.")
    day = _past_day(body.date, profile)
    log = next((p for p in plan.pain_logs if p.log_date == day), None)
    if log is not None:
        response.status_code = 200
    log = _day_log(db, plan, profile, day)
    if body.pain is not None:
        log.pain = body.pain
    log.warning_signs = list(dict.fromkeys(list(log.warning_signs or []) + body.warning_signs))
    if body.notes:
        log.notes = body.notes
    if body.client_id and not log.client_id:
        log.client_id = body.client_id
    db.commit()
    db.refresh(plan)
    return {"saved": True, "urgent": None, "plan": plan_json(plan, today)}


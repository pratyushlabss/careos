from __future__ import annotations

import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import ratelimit
from ..auth import User, current_user, owned_profile
from ..catalog import MARKERS
from ..clock import local_today, utcnow
from ..companion import ask, markers_in
from ..config import get_settings
from ..db import get_db
from ..idrs import idrs
from ..models import Profile, Visit, Vital
from ..rules import alerts_for
from ..schemas import AskOut
from ..scores import pressure_since, recent, scores
from ..services import age_of, confirmed_results
from ..summary import build_summary, render_pdf

router = APIRouter(tags=["insights"])


@router.get("/profiles/{pid}/alerts")
def alerts(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    return {"alerts": alerts_for(db, profile)}


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=500)


_LOG_KINDS = [
    (r"blood pressure|\bbp\b", "blood_pressure", "Log a blood pressure reading"),
    (r"sleep|slept", "sleep", "Log last night's sleep"),
    (r"weight|weigh", "weight", "Log your weight"),
    (r"heart rate|pulse", "heart_rate", "Log your heart rate"),
    (r"blood sugar|glucose|sugar level", "blood_sugar", "Log a blood sugar reading"),
    (r"walk|workout|exercise|steps", "workout", "Log a workout"),
    (r"tired|headache|pain|dizzy|sore|cough|fever|nause", "symptom", "Write down this symptom"),
]


def ask_actions(db: Session, profile: Profile, question: str, mode: str) -> list[dict]:
    """Suggested actions for Ask. Rule-based, and none of them runs until the person taps to confirm
    (the app then calls the matching endpoint). Emergencies and medicine questions get none."""
    if mode in ("emergency", "medicine"):
        return []
    visit = db.scalar(select(Visit).where(Visit.profile_id == profile.id, Visit.starts_at >= utcnow())
                      .order_by(Visit.starts_at).limit(1))
    actions = [{"type": "add_to_visit_notes", "label": "Add to visit notes",
                "payload": {"text": question, "visit_id": visit.id if visit else None, "source": "ask"}}]
    codes = markers_in(question)
    title = f"Repeat {MARKERS[codes[0]]['name']} test" if codes else f"Ask the doctor: {question[:80]}"
    actions.append({"type": "set_reminder", "label": "Set a reminder", "payload": {"title": title, "due_on": None}})
    for pattern, kind, label in _LOG_KINDS:
        if re.search(pattern, question, re.I):
            actions.append({"type": "log_this", "label": label, "payload": {"kind": kind}})
            break
    return actions


@router.post("/profiles/{pid}/ask", response_model=AskOut)
def ask_route(body: AskIn, profile: Profile = Depends(owned_profile), user: User = Depends(current_user),
              db: Session = Depends(get_db)) -> dict:
    if not body.question.strip():
        raise HTTPException(422, "Type a question first.")
    ratelimit.check(user.id, "ask", get_settings().ask_per_hour)
    out = ask(db, profile, body.question.strip())
    return {**out, "actions": ask_actions(db, profile, body.question.strip(), out["mode"])}


@router.get("/profiles/{pid}/risk/idrs")
def risk_idrs(waist_cm: float = Query(ge=40, le=200), activity: Literal["both", "either", "neither"] = Query(),
              parents_with_diabetes: int = Query(ge=0, le=2), profile: Profile = Depends(owned_profile)) -> dict:
    age = age_of(profile)
    if age is None:
        raise HTTPException(422, "Add a birth year to this profile to work out the risk score.")
    return {**idrs(age, profile.sex, waist_cm, activity, parents_with_diabetes), "age": age}


@router.get("/profiles/{pid}/risk/scores")
def risk_scores(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    """How closely confirmed results match people who have each condition. See app/scores.py."""
    bp = db.execute(select(Vital.systolic, Vital.diastolic).where(
        Vital.profile_id == profile.id, Vital.systolic.is_not(None), Vital.diastolic.is_not(None),
        Vital.taken_at >= pressure_since(utcnow())).order_by(Vital.taken_at.desc()).limit(1)).first()
    values = recent(confirmed_results(db, profile.id), local_today(profile))
    return scores(age_of(profile), profile.sex, bool(profile.pregnant), values, tuple(bp) if bp else None)


def pdf_response(summary: dict) -> Response:
    return Response(render_pdf(summary), media_type="application/pdf",
                    headers={"Content-Disposition": 'inline; filename="mycareos-summary.pdf"'})


@router.get("/profiles/{pid}/summary.pdf")
def summary_pdf(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> Response:
    return pdf_response(build_summary(db, profile))

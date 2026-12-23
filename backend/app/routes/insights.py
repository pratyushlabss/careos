from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import ratelimit
from ..auth import User, current_user, owned_profile
from ..companion import ask
from ..config import get_settings
from ..db import get_db
from ..idrs import idrs
from ..models import Profile
from ..rules import alerts_for
from ..services import age_of
from ..summary import build_summary, render_pdf

router = APIRouter(tags=["insights"])


@router.get("/profiles/{pid}/alerts")
def alerts(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    return {"alerts": alerts_for(db, profile)}


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=500)


@router.post("/profiles/{pid}/ask")
def ask_route(body: AskIn, profile: Profile = Depends(owned_profile), user: User = Depends(current_user),
              db: Session = Depends(get_db)) -> dict:
    if not body.question.strip():
        raise HTTPException(422, "Type a question first.")
    ratelimit.check(user.id, "ask", get_settings().ask_per_hour)
    return ask(db, profile, body.question.strip())


@router.get("/profiles/{pid}/risk/idrs")
def risk_idrs(waist_cm: float = Query(ge=40, le=200), activity: Literal["both", "either", "neither"] = Query(),
              parents_with_diabetes: int = Query(ge=0, le=2), profile: Profile = Depends(owned_profile)) -> dict:
    age = age_of(profile)
    if age is None:
        raise HTTPException(422, "Add a birth year to this profile to work out the risk score.")
    return {**idrs(age, profile.sex, waist_cm, activity, parents_with_diabetes), "age": age}


def pdf_response(summary: dict) -> Response:
    return Response(render_pdf(summary), media_type="application/pdf",
                    headers={"Content-Disposition": 'inline; filename="mycareos-summary.pdf"'})


@router.get("/profiles/{pid}/summary.pdf")
def summary_pdf(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> Response:
    return pdf_response(build_summary(db, profile))

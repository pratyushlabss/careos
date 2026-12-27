from __future__ import annotations

import hashlib
import json
import secrets
import uuid
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..auth import User, current_user, owned_profile
from ..db import get_db
from ..models import Medicine, Profile, RecoveryPlan, Report, Share, Visit, Workout, aware, now
from ..services import (
    audit,
    delete_profiles,
    event_json,
    medicine_json,
    profile_json,
    reminder_json,
    report_json,
    vital_json,
)
from ..summary import build_summary
from .insights import pdf_response

router = APIRouter(tags=["sharing"])


def _plain(row, skip: tuple = ("profile_id",)) -> dict:
    out = {}
    for col in row.__table__.columns:
        if col.name in skip:
            continue
        v = getattr(row, col.name)
        out[col.name] = aware(v).isoformat() if isinstance(v, datetime) else v.isoformat() \
            if isinstance(v, date) else v
    return out


def health_export(p: Profile) -> dict:
    """Every version 3 table for one profile (002_health_system.sql)."""
    return {
        "daily_logs": [_plain(x) for x in p.daily_logs],
        "workouts": [_plain(w) | {"sets": [_plain(s) for s in w.sets]} for w in p.workouts],
        "recovery_plans": [_plain(r) | {"steps": [_plain(s) for s in r.steps],
                                        "pain_logs": [_plain(x) for x in r.pain_logs]} for r in p.recovery_plans],
        "symptoms": [_plain(x) for x in p.symptoms],
        "goals": [_plain(x) for x in p.goals],
        "check_ups": [_plain(x) for x in p.check_ups],
        "visits": [_plain(v) | {"questions": [_plain(q) for q in v.questions]} for v in p.visits],
        "emergency_cards": [_plain(x) for x in p.emergency_cards],
    }


# Each table once, however many rows or profiles there are.
EVERYTHING = [
    selectinload(Profile.reports).selectinload(Report.results),
    selectinload(Profile.medicines).selectinload(Medicine.doses),
    selectinload(Profile.workouts).selectinload(Workout.sets),
    selectinload(Profile.recovery_plans).selectinload(RecoveryPlan.steps),
    selectinload(Profile.recovery_plans).selectinload(RecoveryPlan.pain_logs),
    selectinload(Profile.visits).selectinload(Visit.questions),
    *(selectinload(x) for x in (Profile.vitals, Profile.reminders, Profile.events, Profile.shares, Profile.daily_logs,
                                Profile.symptoms, Profile.goals, Profile.check_ups, Profile.emergency_cards)),
]
GONE = "This link has expired or was revoked. Ask the person who shared it for a new link."


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def share_json(s: Share) -> dict:
    t = now()
    active = s.revoked_at is None and aware(s.expires_at) > t
    return {"id": s.id, "created_at": aware(s.consented_at).isoformat(), "expires_at": aware(s.expires_at).isoformat(),
            "revoked_at": aware(s.revoked_at).isoformat() if s.revoked_at else None, "active": active}


class ShareIn(BaseModel):
    days: int = Field(ge=1, le=30)
    consent: bool = False


@router.post("/profiles/{pid}/shares", status_code=201)
def create_share(body: ShareIn, profile: Profile = Depends(owned_profile), user: User = Depends(current_user),
                 db: Session = Depends(get_db)) -> dict:
    if not body.consent:
        raise HTTPException(422, "Tick the consent box to agree to share this summary, then create the link.")
    token = secrets.token_urlsafe(32)
    s = Share(profile_id=profile.id, token_hash=token_hash(token), consented_at=now(),
              expires_at=now() + timedelta(days=body.days))
    db.add(s)
    db.flush()
    audit(db, user.id, profile.id, "share", f"share {s.id} for {body.days} days")
    db.commit()
    return {**share_json(s), "token": token, "path": f"/shared#{token}"}


@router.get("/profiles/{pid}/shares")
def list_shares(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(Share).where(Share.profile_id == profile.id).order_by(Share.consented_at.desc())).all()
    return [share_json(s) for s in rows]


@router.delete("/profiles/{pid}/shares/{sid}", status_code=204)
def revoke_share(sid: str, profile: Profile = Depends(owned_profile), user: User = Depends(current_user),
                 db: Session = Depends(get_db)) -> Response:
    msg = "We could not find that link. Refresh the page and try again."
    try:
        sid = str(uuid.UUID(sid))
    except ValueError:
        raise HTTPException(404, msg) from None
    s = db.scalar(select(Share).where(Share.id == sid, Share.profile_id == profile.id))
    if s is None:
        raise HTTPException(404, msg)
    if s.revoked_at is None:
        s.revoked_at = now()
        audit(db, user.id, profile.id, "revoke", f"share {s.id}")
        db.commit()
    return Response(status_code=204)


def _shared_profile(db: Session, token: str) -> Profile:
    if not token or len(token) > 200:
        raise HTTPException(404, GONE)
    s = db.scalar(select(Share).where(Share.token_hash == token_hash(token)))
    if s is None or s.revoked_at is not None or aware(s.expires_at) <= now():
        raise HTTPException(404, GONE)
    profile = db.get(Profile, s.profile_id)
    audit(db, None, profile.id, "shared_view", f"share {s.id}")
    db.commit()
    profile._share_expires = aware(s.expires_at).isoformat()
    return profile


@router.get("/shared/{token}")
def shared_summary(token: str, db: Session = Depends(get_db)) -> dict:
    profile = _shared_profile(db, token)
    return {**build_summary(db, profile), "expires_at": profile._share_expires}


@router.get("/shared/{token}/summary.pdf")
def shared_pdf(token: str, db: Session = Depends(get_db)) -> Response:
    profile = _shared_profile(db, token)
    return pdf_response(build_summary(db, profile))


@router.get("/me/export")
def export_me(user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    out = []
    for p in db.scalars(select(Profile).where(Profile.user_id == user.id).options(*EVERYTHING)):
        out.append({**profile_json(p), "consent_at": aware(p.consent_at).isoformat(),
                    "reports": [report_json(r, with_rows=True) | {"raw_json": r.raw_json} for r in p.reports],
                    "vitals": [vital_json(v) for v in p.vitals],
                    "medicines": [medicine_json(m) | {"doses": [d.taken_on.isoformat() for d in m.doses]}
                                  for m in p.medicines],
                    "reminders": [reminder_json(r) for r in p.reminders], "events": [event_json(e) for e in p.events],
                    "shares": [share_json(s) for s in p.shares], **health_export(p)})
    audit(db, user.id, None, "export", f"{len(out)} profiles")
    db.commit()
    body = json.dumps({"exported_at": now().isoformat(), "profiles": out}, indent=2)
    return Response(body, media_type="application/json",
                    headers={"Content-Disposition": 'attachment; filename="mycareos-export.json"'})


@router.delete("/me/data", status_code=204)
def delete_me(user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    profiles = db.scalars(select(Profile).where(Profile.user_id == user.id)).all()
    delete_profiles(db, [p.id for p in profiles])
    audit(db, user.id, None, "delete", f"all data: {len(profiles)} profiles")
    db.commit()
    return Response(status_code=204)

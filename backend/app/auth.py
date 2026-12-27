"""Sign-in.

AUTH_MODE=demo:     POST /auth/demo makes a new random user with seeded sample data and
                    returns a 24 h HS256 token signed with JWT_SECRET.
AUTH_MODE=supabase: bearer tokens are Supabase access tokens, checked against the project's
                    JWKS (ES256/RS256 only, audience "authenticated"). /auth/demo returns 404.
AUTH_MODE=both:     either kind of token. Each is checked only against its own key, algorithm and audience,
                    so neither can pass as the other. Needs a private JWT_SECRET.

owned_profile() guards every /profiles/{pid} route: 404 unless the profile is the user's.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import timedelta
from functools import lru_cache

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .db import SessionLocal, get_db
from .models import Profile, now

router = APIRouter()
log = logging.getLogger("mycareos")

DEMO_AUDIENCE = "mycareos-demo"
NOT_SIGNED_IN = "You are not signed in. Open the demo or sign in, then try again."
BAD_TOKEN = "Your session has expired or is not valid. Open the demo again or sign in."
NOT_FOUND_PROFILE = "We could not find that profile. Pick one of your own profiles and try again."


@dataclass(frozen=True)
class User:
    id: str


def issue_demo_token(user_id: str) -> str:
    s = get_settings()
    issued = now()
    claims = {"sub": user_id, "aud": DEMO_AUDIENCE, "iat": issued,
              "exp": issued + timedelta(hours=s.demo_token_hours), "role": "demo"}
    return jwt.encode(claims, s.jwt_secret, algorithm="HS256")


@lru_cache
def _jwks_client(url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(url, cache_keys=True, lifespan=3600)


def _decode(token: str) -> dict:
    s = get_settings()
    # The algorithm only picks which check to run; that check then accepts no other algorithm.
    if s.auth_mode == "supabase" or (s.auth_mode == "both" and jwt.get_unverified_header(token)["alg"] != "HS256"):
        base = s.supabase_url.rstrip("/")
        key = _jwks_client(f"{base}/auth/v1/.well-known/jwks.json").get_signing_key_from_jwt(token)
        return jwt.decode(token, key.key, algorithms=["ES256", "RS256"], audience="authenticated",
                          issuer=f"{base}/auth/v1", options={"require": ["exp", "sub"]})
    return jwt.decode(token, s.jwt_secret, algorithms=["HS256"], audience=DEMO_AUDIENCE,
                      options={"require": ["exp", "sub"]})


def current_user(request: Request) -> User:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(401, NOT_SIGNED_IN, headers={"WWW-Authenticate": "Bearer"})
    try:
        claims = _decode(token.strip())
        user_id = str(uuid.UUID(str(claims["sub"])))
    except Exception:  # expired, forged, wrong algorithm, wrong audience, JWKS unreachable, bad sub
        raise HTTPException(401, BAD_TOKEN, headers={"WWW-Authenticate": "Bearer"}) from None
    request.state.user_id = user_id
    return User(id=user_id)


def get_owned_profile(db: Session, profile_id: str, user: User) -> Profile:
    try:
        pid = str(uuid.UUID(profile_id))
    except (ValueError, AttributeError, TypeError):
        raise HTTPException(404, NOT_FOUND_PROFILE) from None
    profile = db.scalar(select(Profile).where(Profile.id == pid, Profile.user_id == user.id))
    if profile is None:
        raise HTTPException(404, NOT_FOUND_PROFILE)
    return profile


def owned_profile(pid: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Profile:
    """The one guard for every /profiles/{pid} route."""
    return get_owned_profile(db, pid, user)


def _purge_old_demos() -> None:
    from .seed import purge_old_demos

    try:
        with SessionLocal() as db:
            purge_old_demos(db)
    except Exception:  # the next sign-in tries again
        log.exception("could not remove old demo profiles")


@router.post("/auth/demo", tags=["auth"])
def demo_sign_in(background: BackgroundTasks, db: Session = Depends(get_db)) -> dict:
    if get_settings().auth_mode == "supabase":
        raise HTTPException(404, "Demo sign-in is turned off here. Sign in with your account instead.")
    from .seed import seed_demo_user

    user_id = str(uuid.uuid4())
    seed_demo_user(db, user_id)
    background.add_task(_purge_old_demos)  # after the reply, so nobody waits for it
    return {"token": issue_demo_token(user_id), "user_id": user_id}

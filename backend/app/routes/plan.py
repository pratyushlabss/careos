"""Check-ups, visits, emergency card, patterns, Sunday review, search and report explained."""

from __future__ import annotations

import re
from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import guidance as g
from ..auth import owned_profile
from ..catalog import MARKERS
from ..clock import local_date, local_today, tz_of, utcnow, week_start
from ..db import get_db
from ..health import (
    activity_week,
    bp_week,
    card_json,
    coming_up,
    doses_between,
    limits_for,
    logs_between,
    medicine_due,
    owned_row,
    question_json,
    related_low_markers,
    sleep_text,
    symptom_json,
    visit_json,
    workouts_between,
)
from ..models import (
    CheckUp,
    EmergencyCard,
    Event,
    Medicine,
    Profile,
    Reminder,
    Report,
    Result,
    Symptom,
    Visit,
    VisitQuestion,
    Vital,
    aware,
    now,
)
from ..rules import alerts_for
from ..schemas import (
    CheckUpOut,
    CheckUpsOut,
    Contact,
    EmergencyCardOut,
    ExplainedOut,
    GuidanceRule,
    PatternsOut,
    ReminderOut,
    SearchOut,
    SundayReviewOut,
    VisitOut,
    VisitPrepOut,
    VisitQuestionOut,
)
from ..services import age_of, confirmed_results, medicine_json, reminder_json
from ..standardise import fmt

router = APIRouter(tags=["plan"])


@router.get("/guidance", response_model=list[GuidanceRule], tags=["guidance"])
def guidance_rules() -> list[dict]:
    """Every alert and suggestion rule with its reason, source and review date. Public: it holds no personal data."""
    return g.all_rules()


# Check-ups -------------------------------------------------------------------------------------------
class CheckUpIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    kind: str = Field(default="other", pattern="^(test|visit|screening|vaccine|other)$")
    due_on: date | None = None
    done_on: date | None = None
    note: str | None = Field(default=None, max_length=300)


class CheckUpPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    due_on: date | None = None
    done_on: date | None = None
    note: str | None = Field(default=None, max_length=300)


def _fmt_day(d: date, year: bool = False) -> str:
    return f"{d.day} {d:%B}" + (f" {d.year}" if year else "")


def _checkup_out(c: CheckUp, today: date) -> dict:
    if c.done_on:
        sub = _fmt_day(c.done_on, True)
    elif c.due_on is None:
        sub = c.note or "No visit recorded yet"
    elif c.due_on <= today:
        sub = f"Was due {_fmt_day(c.due_on)}"
    else:
        sub = f"Due {_fmt_day(c.due_on, True)}"
    return {"id": c.id, "title": c.title, "subtitle": sub, "kind": c.kind,
            "due_on": c.due_on.isoformat() if c.due_on else None,
            "done_on": c.done_on.isoformat() if c.done_on else None, "source": c.source, "rule": None}


@router.get("/profiles/{pid}/check-ups", response_model=CheckUpsOut)
def check_ups(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    today = local_today(profile, utcnow())
    rows = list(db.scalars(select(CheckUp).where(CheckUp.profile_id == profile.id).order_by(CheckUp.created_at)))
    due, upcoming, done = [], [], []
    for r in db.scalars(select(Reminder).where(Reminder.profile_id == profile.id, Reminder.done_at.is_(None))
                        .order_by(Reminder.due_on)):
        item = {"id": r.id, "title": r.title, "kind": "other", "due_on": r.due_on.isoformat(), "done_on": None,
                "source": "reminder", "rule": None}
        if r.due_on <= today:
            due.append({**item, "subtitle": f"Was due {_fmt_day(r.due_on)}"})
        else:  # this is the only screen that lists reminders, so none may be left out
            upcoming.append({**item, "subtitle": f"Due {_fmt_day(r.due_on, True)}" + (f", {r.note}" if r.note else "")})
    for c in rows:
        out = _checkup_out(c, today)
        if c.done_on:
            if (today - c.done_on).days <= 365:
                done.append(out)
        elif c.due_on is None or c.due_on <= today:
            due.append(out)
        else:
            upcoming.append(out)
    year_ago = utcnow() - timedelta(days=365)
    recent_bp = db.scalar(select(Vital.id).where(Vital.profile_id == profile.id, Vital.systolic.is_not(None),
                                                  Vital.taken_at >= year_ago).limit(1)) is not None
    recent_sugar = any((today - r.taken_on).days <= 365
                       for r in confirmed_results(db, profile.id, ["hba1c", "glucose_fasting"]))
    have = {c.title.lower() for c in rows}
    ask = [{"id": None, "title": p["title"], "subtitle": p["subtitle"], "kind": "screening", "due_on": None,
            "done_on": None, "source": "programme", "rule": p["rule"]}
           for p in g.programme_checkups(age_of(profile, today), profile.sex, recent_bp, recent_sugar)
           if p["title"].lower() not in have]
    done.sort(key=lambda x: x["done_on"], reverse=True)
    upcoming.sort(key=lambda x: x["due_on"])
    return {"due_now": due, "ask_next_visit": ask, "done": done, "upcoming": upcoming,
            "intro": "Reminders based on your age, sex and results. Your clinic decides what you need."}


@router.post("/profiles/{pid}/check-ups", response_model=CheckUpOut, status_code=201)
def add_check_up(body: CheckUpIn, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    today = local_today(profile, utcnow())
    if body.done_on and body.done_on > today:
        raise HTTPException(422, "The done date cannot be in the future.")
    c = CheckUp(profile_id=profile.id, title=body.title.strip(), kind=body.kind, due_on=body.due_on,
                done_on=body.done_on, note=body.note, source="user")
    db.add(c)
    db.commit()
    return _checkup_out(c, today)


@router.patch("/profiles/{pid}/check-ups/{cid}", response_model=CheckUpOut)
def update_check_up(cid: str, body: CheckUpPatch, profile: Profile = Depends(owned_profile),
                    db: Session = Depends(get_db)) -> dict:
    c = owned_row(db, CheckUp, cid, profile, "We could not find that check-up. Refresh the page and try again.")
    today = local_today(profile, utcnow())
    if body.done_on and body.done_on > today:
        raise HTTPException(422, "The done date cannot be in the future.")
    for f in ("title", "due_on", "done_on", "note"):
        if getattr(body, f) is not None:
            setattr(c, f, getattr(body, f))
    db.commit()
    return _checkup_out(c, today)


# Visits ------------------------------------------------------------------------------------------------
class VisitIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    clinician: str | None = Field(default=None, max_length=120)
    place: str | None = Field(default=None, max_length=200)
    starts_at: datetime  # without a time zone it is read in the profile's time zone


class QuestionIn(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    source: str = Field(default="user", pattern="^(report|workout|symptom|ask|user)$")
    chosen: bool = True


class QuestionPatch(BaseModel):
    text: str | None = Field(default=None, min_length=1, max_length=300)
    chosen: bool | None = None
    position: int | None = Field(default=None, ge=0, le=100)


class AfterIn(BaseModel):
    notes: str = Field(min_length=1, max_length=4000)


class ReminderPick(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    due_on: date


class ConfirmRemindersIn(BaseModel):
    reminders: list[ReminderPick] = Field(default_factory=list, max_length=20)


VISIT_404 = "We could not find that visit. Refresh the page and try again."
_NUM = {"a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "eight": 8, "twelve": 12}
_WHEN = re.compile(r"\b(?:in|after|within)\s+(\d{1,3}|a|an|one|two|three|four|five|six|eight|twelve)\s+"
                   r"(day|week|month|year)s?\b|\bnext\s+(week|month|year)\b", re.I)
_DAYS = {"day": 1, "week": 7, "month": 30, "year": 365}


def propose_reminders(notes: str, visit_day: date) -> list[dict]:
    """Rule-based: a sentence with "in 3 months", "after 2 weeks" or "next month" becomes a proposed reminder.
    Nothing is created until the person confirms (POST .../reminders)."""
    out = []
    for piece in re.split(r"[\n.;]+", notes):
        m = _WHEN.search(piece)
        if not m:
            continue
        if m.group(3):
            delta = _DAYS[m.group(3).lower()]
        else:
            n = m.group(1).lower()
            delta = (int(n) if n.isdigit() else _NUM[n]) * _DAYS[m.group(2).lower()]
        title = re.sub(r"\s+", " ", (piece[:m.start()] + piece[m.end():])).strip(" ,-:•*")
        if not title:
            continue
        out.append({"title": title[0].upper() + title[1:], "due_on": (visit_day + timedelta(days=delta)).isoformat()})
    return out


@router.get("/profiles/{pid}/visits", response_model=list[VisitOut])
def list_visits(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(Visit).where(Visit.profile_id == profile.id).order_by(Visit.starts_at.desc())
                      .options(selectinload(Visit.questions)))
    return [visit_json(v, profile, utcnow()) for v in rows]


@router.post("/profiles/{pid}/visits", response_model=VisitOut, status_code=201)
def add_visit(body: VisitIn, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    starts = (body.starts_at if body.starts_at.tzinfo else body.starts_at.replace(tzinfo=tz_of(profile))) \
        .astimezone(UTC)
    v = Visit(profile_id=profile.id, title=body.title.strip(), clinician=body.clinician, place=body.place,
              starts_at=starts)
    db.add(v)
    db.commit()
    return visit_json(v, profile, utcnow())


def _visit(db: Session, profile: Profile, vid: str) -> Visit:
    return owned_row(db, Visit, vid, profile, VISIT_404)


def _latest_report(db: Session, profile: Profile) -> Report | None:
    return db.scalar(select(Report).where(Report.profile_id == profile.id, Report.status == "confirmed")
                     .order_by(Report.taken_on.desc(), Report.created_at.desc()).limit(1))


@router.get("/profiles/{pid}/visits/{vid}/prep", response_model=VisitPrepOut)
def visit_prep(vid: str, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    v = _visit(db, profile, vid)
    today = local_today(profile, utcnow())
    latest = _latest_report(db, profile)
    changed = [a for a in alerts_for(db, profile, today) if latest and a["report_id"] == latest.id]
    have = {q.text.strip().lower() for q in v.questions}
    suggested = []
    if latest:
        for q in explain(db, profile, latest)["questions"]:
            if q.lower() not in have:
                suggested.append({"text": q, "source": "report"})
    if limits_for(db, profile, today)["mode"] == "light" and "can i do harder workouts?" not in have:
        suggested.append({"text": "Can I do harder workouts?", "source": "workout"})
    labels = {"report": "From your report", "workout": "From your workout plan"}
    suggested = [{"id": f"suggested-{i}", "text": s["text"], "source": s["source"],
                  "source_label": labels[s["source"]], "chosen": False, "position": 100 + i}
                 for i, s in enumerate(suggested)]
    bpw = bp_week(db, profile, today)
    syms = [s for s in db.scalars(select(Symptom).where(Symptom.profile_id == profile.id)
                                  .order_by(Symptom.started_on.desc()))
            if s.add_to_visit or (s.ended_on is None and (today - s.started_on).days <= 60)]
    meds = [medicine_json(m, today) for m in db.scalars(
        select(Medicine).where(Medicine.profile_id == profile.id).options(selectinload(Medicine.doses)))
        if m.stopped_on is None or m.stopped_on >= today]
    if bpw["average"]:
        bp_sub = f"Average {bpw['average']['systolic']}/{bpw['average']['diastolic']} mmHg"
    elif bpw["started"]:
        bp_sub = f"Ready on {_fmt_day(date.fromisoformat(bpw['ready_on']))}"
    else:
        bp_sub = "Not started"
    if syms:
        s0 = syms[0]
        sym_sub = s0.description + (", over a week" if (today - s0.started_on).days > 7 else "")
    else:
        sym_sub = "None noted"
    packed = [
        {"key": "what_changed", "title": "What changed",
         "subtitle": f"{len(changed)} result{'s' if len(changed) != 1 else ''} need{'s' if len(changed) == 1 else ''} "
                     "attention" if changed else "Nothing new needs attention"},
        {"key": "bp_week", "title": "Blood pressure week", "subtitle": bp_sub},
        {"key": "symptoms", "title": "Symptoms", "subtitle": sym_sub},
        {"key": "medicines", "title": "Medicines", "subtitle": f"{len(meds)}, with doses taken"},
    ]
    return {"visit": visit_json(v, profile, utcnow()),
            "intro": f"{v.title}. Everything below fits on one page.", "suggested_questions": suggested,
            "packed": packed,
            "what_changed": [{"level": a["level"], "rule": a["rule"], "title": a["title"], "text": a["text"]}
                             for a in changed],
            "bp_week": bpw,
            "symptoms": [symptom_json(s, today, related_low_markers(db, profile, s.description)) for s in syms],
            "medicines": meds}


@router.post("/profiles/{pid}/visits/{vid}/questions", response_model=VisitQuestionOut, status_code=201)
def add_question(vid: str, body: QuestionIn, profile: Profile = Depends(owned_profile),
                 db: Session = Depends(get_db)) -> dict:
    v = _visit(db, profile, vid)
    q = VisitQuestion(profile_id=profile.id, visit_id=v.id, text=body.text.strip(), source=body.source,
                      chosen=body.chosen, position=len(v.questions))
    db.add(q)
    db.commit()
    return question_json(q)


@router.patch("/profiles/{pid}/visits/{vid}/questions/{qid}", response_model=VisitQuestionOut)
def update_question(vid: str, qid: str, body: QuestionPatch, profile: Profile = Depends(owned_profile),
                    db: Session = Depends(get_db)) -> dict:
    v = _visit(db, profile, vid)
    q = next((x for x in v.questions if x.id == qid), None)
    if q is None:
        raise HTTPException(404, "We could not find that question. Refresh the page and try again.")
    for f in ("text", "chosen", "position"):
        if getattr(body, f) is not None:
            setattr(q, f, getattr(body, f))
    db.commit()
    return question_json(q)


@router.delete("/profiles/{pid}/visits/{vid}/questions/{qid}", status_code=204)
def delete_question(vid: str, qid: str, profile: Profile = Depends(owned_profile),
                    db: Session = Depends(get_db)) -> Response:
    v = _visit(db, profile, vid)
    q = next((x for x in v.questions if x.id == qid), None)
    if q is None:
        raise HTTPException(404, "We could not find that question. Refresh the page and try again.")
    db.delete(q)
    db.commit()
    return Response(status_code=204)


@router.post("/profiles/{pid}/visits/{vid}/after", response_model=VisitOut)
def after_visit(vid: str, body: AfterIn, profile: Profile = Depends(owned_profile),
                db: Session = Depends(get_db)) -> dict:
    """Saves what the doctor said and proposes reminders. No reminder is created here."""
    v = _visit(db, profile, vid)
    v.after_notes = body.notes.strip()
    v.after_recorded_at = now()
    v.proposed_reminders = propose_reminders(v.after_notes, local_date(aware(v.starts_at), profile))
    db.commit()
    return visit_json(v, profile, utcnow())


@router.post("/profiles/{pid}/visits/{vid}/reminders", response_model=list[ReminderOut], status_code=201)
def confirm_visit_reminders(vid: str, body: ConfirmRemindersIn, profile: Profile = Depends(owned_profile),
                            db: Session = Depends(get_db)) -> list[dict]:
    """Creates only the reminders the person confirmed (they may edit or drop any proposal)."""
    v = _visit(db, profile, vid)
    made = []
    for r in body.reminders:
        rem = Reminder(profile_id=profile.id, title=r.title.strip(), due_on=r.due_on, source="visit", visit_id=v.id,
                       note=f"From your {v.title.lower()} visit")
        db.add(rem)
        made.append(rem)
    v.proposed_reminders = []
    db.commit()
    return [reminder_json(r) for r in made]


# Emergency card -------------------------------------------------------------------------------------------
class CardIn(BaseModel):
    blood_group: str | None = Field(default=None, max_length=12)
    allergies: str | None = Field(default=None, max_length=300)
    conditions: str | None = Field(default=None, max_length=300)
    medicines: str | None = Field(default=None, max_length=500)
    contacts: list[Contact] = Field(default_factory=list, max_length=3)
    notes: str | None = Field(default=None, max_length=500)


def _card(db: Session, profile: Profile) -> EmergencyCard | None:
    return db.scalar(select(EmergencyCard).where(EmergencyCard.profile_id == profile.id))


@router.get("/profiles/{pid}/emergency-card", response_model=EmergencyCardOut)
def get_card(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    """Typed by the person. There is no public or share link for the card."""
    return card_json(_card(db, profile), profile, db, local_today(profile, utcnow()))


@router.put("/profiles/{pid}/emergency-card", response_model=EmergencyCardOut)
def save_card(body: CardIn, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    card = _card(db, profile)
    if card is None:
        card = EmergencyCard(profile_id=profile.id)
        db.add(card)
    for f in ("blood_group", "allergies", "conditions", "medicines", "notes"):
        setattr(card, f, (getattr(body, f) or "").strip() or None)
    card.contacts = [c.model_dump() for c in body.contacts]
    card.reviewed_at = card.updated_at = now()
    db.commit()
    return card_json(card, profile, db, local_today(profile, utcnow()))


@router.post("/profiles/{pid}/emergency-card/reviewed", response_model=EmergencyCardOut)
def card_reviewed(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    card = _card(db, profile)
    if card is None:
        raise HTTPException(404, "There is no emergency card yet. Fill it in first.")
    card.reviewed_at = now()
    db.commit()
    return card_json(card, profile, db, local_today(profile, utcnow()))


# Patterns ---------------------------------------------------------------------------------------------------
WALK_STEPS = 6000
WALK_MINUTES = 20


def pattern_inputs(db: Session, profile: Profile, today: date, days: int = 60) -> tuple[list[dict], list[dict]]:
    start = today - timedelta(days=days)
    logs = logs_between(db, profile, start, today)
    ws = workouts_between(db, profile, start, today)
    walk_min: dict[date, int] = {}
    for w in ws:
        if w.kind == "walk" or (w.kind == "cardio" and w.intensity != "light"):
            walk_min[w.done_on] = walk_min.get(w.done_on, 0) + w.minutes
    rows = []
    for i in range(days + 1):
        d = start + timedelta(days=i)
        log, nxt = logs.get(d), logs.get(d + timedelta(days=1))
        walked = None
        if log is not None and log.steps is not None:
            walked = log.steps >= WALK_STEPS or walk_min.get(d, 0) >= WALK_MINUTES
        elif walk_min.get(d):
            walked = walk_min[d] >= WALK_MINUTES
        rows.append({"date": d, "walked": walked, "sleep_after": nxt.sleep_hours if nxt else None,
                     "sleep_hours": log.sleep_hours if log else None, "resting_hr": log.resting_hr if log else None})
    meds = [m for m in profile.medicines if m.time_of_day]
    taken = doses_between(db, meds, start, today)
    doses = []
    for m in meds:
        for i in range(days):  # up to yesterday: today's dose may still be taken
            d = start + timedelta(days=i)
            if medicine_due(m, d):
                doses.append({"date": d, "slot": m.time_of_day, "taken": d in taken[m.id]})
    return rows, doses


@router.get("/profiles/{pid}/patterns", response_model=PatternsOut)
def patterns(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    """Only the person's own days. Never compares medicines with results."""
    today = local_today(profile, utcnow())
    rows, doses = pattern_inputs(db, profile, today)
    out = g.find_patterns(rows, doses)
    locked = None
    if out["logged_days"] < g.PATTERN_MIN_DAYS:
        locked = (f"Log {g.PATTERN_MIN_DAYS - out['logged_days']} more days to see your patterns. "
                  f"You have {out['logged_days']} so far.")
    return {**out, "locked_text": locked}


# Sunday review --------------------------------------------------------------------------------------------
def _avg(xs: list[float]) -> float | None:
    return sum(xs) / len(xs) if xs else None


@router.get("/profiles/{pid}/sunday-review", response_model=SundayReviewOut)
def sunday_review(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db),
                  day: date | None = None) -> dict:
    """The week (Monday to Sunday) containing `day`, default today in the person's time zone."""
    now_utc = utcnow()
    today = local_today(profile, now_utc)
    start = week_start(day or today)
    end = start + timedelta(days=6)
    last = min(end, today)
    before = start - timedelta(days=7)
    logs_between(db, profile, before, end)  # load both weeks at once; the calls below reuse them
    workouts_between(db, profile, before, end)
    logs = logs_between(db, profile, start, end)
    prev_logs = logs_between(db, profile, before, start - timedelta(days=1))
    act = activity_week(db, profile, start)
    prev_act = activity_week(db, profile, start - timedelta(days=7))
    meds = list(profile.medicines)
    taken = doses_between(db, meds, start, end)
    expected = sum(1 for m in meds for i in range((last - start).days + 1)
                   if medicine_due(m, start + timedelta(days=i)))
    doses_taken = sum(1 for m in meds for d in taken[m.id] if start <= d <= last and medicine_due(m, d))
    vit = db.scalars(select(Vital).where(Vital.profile_id == profile.id, Vital.systolic.is_not(None),
                                         Vital.taken_at >= now_utc - timedelta(days=(today - start).days + 9)))
    bp_n = sum(1 for v in vit if start <= local_date(aware(v.taken_at), profile) <= end)
    syms = db.scalars(select(Symptom).where(Symptom.profile_id == profile.id, Symptom.started_on >= start,
                                            Symptom.started_on <= end)).all()
    nights = sum(1 for log in logs.values() if log.sleep_hours is not None and log.sleep_hours >= 7)
    logged_days = sum(1 for log in logs.values() if log.checked_in_at)
    logged = {"check_ins": logged_days, "workouts": len(workouts_between(db, profile, start, end)),
              "counted_minutes": act["counted_minutes"], "bp_readings": bp_n, "doses_taken": doses_taken,
              "doses_expected": expected, "symptoms": len(syms), "nights_7h": nights}
    changed = []
    s_now = _avg([x.sleep_hours for x in logs.values() if x.sleep_hours is not None])
    s_prev = _avg([x.sleep_hours for x in prev_logs.values() if x.sleep_hours is not None])
    if s_now is not None and s_prev is not None and round(s_now, 2) != round(s_prev, 2):
        changed.append({"title": "Sleep", "text": f"Average {sleep_text(s_now)} a night, "
                        f"{'up' if s_now > s_prev else 'down'} from {sleep_text(s_prev)} the week before."})
    if act["counted_minutes"] != prev_act["counted_minutes"]:
        changed.append({"title": "Movement", "text": f"{act['counted_minutes']} minutes, "
                        f"{'up' if act['counted_minutes'] > prev_act['counted_minutes'] else 'down'} from "
                        f"{prev_act['counted_minutes']} the week before."})
    h_now = _avg([x.resting_hr for x in logs.values() if x.resting_hr is not None])
    h_prev = _avg([x.resting_hr for x in prev_logs.values() if x.resting_hr is not None])
    if h_now is not None and h_prev is not None and round(h_now) != round(h_prev):
        changed.append({"title": "Resting heart rate", "text": f"Average {round(h_now)} bpm, "
                        f"{'up' if h_now > h_prev else 'down'} from {round(h_prev)} the week before."})
    for r in db.scalars(select(Report).where(Report.profile_id == profile.id, Report.status == "confirmed")):
        if r.confirmed_at and start <= local_date(aware(r.confirmed_at), profile) <= end:
            changed.append({"title": "New report", "text": f"{r.lab_name or 'A lab report'} was added and confirmed."})
    sugg = g.sunday_suggestion(act, bp_week(db, profile, today), nights, logged_days,
                               limits_for(db, profile, today)["mode"])
    upcoming = [c for c in coming_up(db, profile, today, now_utc, days=14)
                if date.fromisoformat(c["date"]) <= end + timedelta(days=7)]
    return {"week_start": start.isoformat(), "week_end": end.isoformat(), "logged": logged, "changed": changed,
            "suggestion": {"title": "One suggestion", **sugg}, "coming_up": upcoming}


# Search ------------------------------------------------------------------------------------------------------
@router.get("/profiles/{pid}/search", response_model=SearchOut)
def search(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db),
           q: str = Query(min_length=2, max_length=100)) -> dict:
    """One search across reports, results, visits, notes, medicines and symptoms."""
    needle = q.strip().lower()
    hits: list[dict] = []

    def has(*texts) -> bool:
        return any(t and needle in t.lower() for t in texts)

    def snip(text: str | None) -> str | None:
        if not text:
            return None
        i = text.lower().find(needle)
        if i < 0:
            return text[:120]
        s = max(0, i - 40)
        return ("..." if s else "") + text[s:i + len(needle) + 60] + ("..." if i + len(needle) + 60 < len(text) else "")

    reports = {r.id: r for r in db.scalars(select(Report).where(Report.profile_id == profile.id))}
    for r in reports.values():
        if has(r.lab_name, r.filename):
            hits.append({"kind": "report", "id": r.id, "title": r.lab_name or r.filename, "snippet": r.filename,
                         "date": r.taken_on.isoformat() if r.taken_on else None, "link": f"/report?id={r.id}"})
    seen = set()
    for x in db.scalars(select(Result).where(Result.profile_id == profile.id, Result.confirmed.is_(True))
                        .order_by(Result.taken_on.desc())):
        m = MARKERS.get(x.marker_code or "")
        name = m["name"] if m else x.raw_name
        if (x.marker_code, x.report_id) in seen or not has(name, x.raw_name):
            continue
        seen.add((x.marker_code, x.report_id))
        shown = fmt(x.marker_code, x.value) if m else x.raw_value
        hits.append({"kind": "result", "id": x.id, "title": f"{name} {shown} {x.unit or ''}".strip(),
                     "snippet": reports[x.report_id].lab_name if x.report_id in reports else None,
                     "date": x.taken_on.isoformat() if x.taken_on else None,
                     "link": f"/report?id={x.report_id}"})
    for v in db.scalars(select(Visit).where(Visit.profile_id == profile.id).options(selectinload(Visit.questions))):
        if has(v.title, v.clinician, v.place, v.after_notes):
            hits.append({"kind": "visit", "id": v.id, "title": v.title, "snippet": snip(v.after_notes) or v.clinician,
                         "date": local_date(aware(v.starts_at), profile).isoformat(), "link": f"/visit?id={v.id}"})
        for qn in v.questions:
            if has(qn.text):
                hits.append({"kind": "visit_question", "id": qn.id, "title": qn.text, "snippet": v.title,
                             "date": local_date(aware(v.starts_at), profile).isoformat(), "link": f"/visit?id={v.id}"})
    for e in db.scalars(select(Event).where(Event.profile_id == profile.id)):
        if has(e.title, e.notes):
            hits.append({"kind": "note", "id": e.id, "title": e.title, "snippet": snip(e.notes),
                         "date": e.happened_on.isoformat(), "link": "/timeline"})
    for m in db.scalars(select(Medicine).where(Medicine.profile_id == profile.id)):
        if has(m.name, m.dose, m.schedule):
            hits.append({"kind": "medicine", "id": m.id, "title": m.name,
                         "snippet": ", ".join(x for x in (m.dose, m.schedule) if x) or None,
                         "date": m.started_on.isoformat(), "link": "/alerts"})
    for s in db.scalars(select(Symptom).where(Symptom.profile_id == profile.id)):
        if has(s.description):
            hits.append({"kind": "symptom", "id": s.id, "title": s.description, "snippet": s.severity,
                         "date": s.started_on.isoformat(), "link": "/track/symptoms"})
    hits.sort(key=lambda h: h["date"] or "", reverse=True)
    return {"query": q, "hits": hits[:50]}


# Report explained --------------------------------------------------------------------------------------------
def _value_text(code: str, value: float, unit: str | None) -> str:
    v = fmt(code, value)
    return f"{v}%" if unit == "%" else f"{v} {unit}".strip()


def explain(db: Session, profile: Profile, report: Report) -> dict:
    today = local_today(profile, utcnow())
    rows = [r for r in report.results if r.confirmed and r.marker_code in MARKERS]
    history = {}
    for r in confirmed_results(db, profile.id, list({r.marker_code for r in rows})):
        history.setdefault(r.marker_code, []).append(r)
    reports = {r.id: r for r in profile.reports}
    items, derived, notices, labs = [], [], [], set()
    for r in rows:
        m = MARKERS[r.marker_code]
        series = [x for x in history.get(r.marker_code, []) if x.taken_on <= r.taken_on]
        prev = next((x for x in reversed(series) if x.taken_on < r.taken_on), None)
        vals = [x.value for x in series if x.report_id != r.report_id] + [r.value]
        extra = None
        if r.marker_code == "hba1c":
            extra = f"That is an average sugar of about {g.eag(r.value)['value']} mg/dL."
        items.append({"code": r.marker_code, "name": m["name"], "value": r.value,
                      "value_text": _value_text(r.marker_code, r.value, r.unit), "unit": r.unit, "status": r.status,
                      "ref_low": r.ref_low, "ref_high": r.ref_high, "bad": m["bad"], "about": m["about"],
                      "prev_value": prev.value if prev else None,
                      "prev_text": fmt(r.marker_code, prev.value) if prev else None,
                      "prev_status": prev.status if prev else None,
                      "rising": len(vals) >= 3 and vals[-3] < vals[-2] < vals[-1],
                      "min_change": m["min_change"], "extra": extra})
        n = g.repeat_test_notice(m["name"], r.taken_on, today)
        if n:
            notices.append(n)
        if prev and prev.report_id in reports and report.lab_name:
            labs.add(reports[prev.report_id].lab_name)
    by_code = {r.marker_code: r for r in rows}
    if "hba1c" in by_code:
        derived.append(g.eag(by_code["hba1c"].value))
    if "total_cholesterol" in by_code and "hdl" in by_code:
        derived.append(g.non_hdl(by_code["total_cholesterol"].value, by_code["hdl"].value))
    diff = None
    for lab in labs:
        diff = diff or g.different_lab_notice(lab, report.lab_name)
    out = g.report_explained(items)
    return {"report_id": report.id, "lab_name": report.lab_name,
            "taken_on": report.taken_on.isoformat() if report.taken_on else None, **out, "derived": derived,
            "repeat_notices": notices, "different_lab": diff, "mode": "template"}


@router.get("/profiles/{pid}/reports/{rid}/explained", response_model=ExplainedOut)
def report_explained(rid: str, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    """Three things to know, what can affect results and questions to ask, from templates in guidance.py."""
    report = owned_row(db, Report, rid, profile, "We could not find that report. Refresh the page and try again.")
    if report.status != "confirmed":
        raise HTTPException(409, "Confirm this report first, then we can explain it.")
    return explain(db, profile, report)


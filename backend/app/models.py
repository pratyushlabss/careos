"""SQLAlchemy 2 models matching supabase/migrations/001_init.sql and 002_health_system.sql."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

JSONType = JSON().with_variant(JSONB(), "postgresql")
UUID = Uuid(as_uuid=False)


def new_id() -> str:
    return str(uuid.uuid4())


def now() -> datetime:
    return datetime.now(UTC)


def aware(dt: datetime | None) -> datetime | None:
    """SQLite drops time zones; every stored time is UTC."""
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def _fk(table: str) -> ForeignKey:
    return ForeignKey(f"{table}.id", ondelete="CASCADE")


class Profile(Base):
    __tablename__ = "profiles"
    __table_args__ = (
        CheckConstraint("sex in ('female','male','other')"),
        CheckConstraint("birth_year between 1900 and 2100"),
        Index("profiles_user_id_idx", "user_id"),
    )
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(UUID, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    relation: Mapped[str] = mapped_column(Text, nullable=False, default="self")
    sex: Mapped[str | None] = mapped_column(Text)
    birth_year: Mapped[int | None] = mapped_column(Integer)
    consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now)
    # 002: dates belong to the person's time zone; workout screening answers they gave
    time_zone: Mapped[str] = mapped_column(Text, nullable=False, default="Asia/Kolkata")
    pregnant: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    heart_condition: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    recent_surgery: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    reports: Mapped[list[Report]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    vitals: Mapped[list[Vital]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    medicines: Mapped[list[Medicine]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    reminders: Mapped[list[Reminder]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    events: Mapped[list[Event]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    shares: Mapped[list[Share]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    daily_logs: Mapped[list[DailyLog]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    workouts: Mapped[list[Workout]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    recovery_plans: Mapped[list[RecoveryPlan]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    symptoms: Mapped[list[Symptom]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    goals: Mapped[list[Goal]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    check_ups: Mapped[list[CheckUp]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    visits: Mapped[list[Visit]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    emergency_cards: Mapped[list[EmergencyCard]] = relationship(cascade="all, delete-orphan", passive_deletes=True)


class Report(Base):
    __tablename__ = "reports"
    __table_args__ = (
        UniqueConstraint("profile_id", "sha256"),
        CheckConstraint("status in ('needs_review','confirmed')"),
        CheckConstraint("reader in ('pdf_text','groq_vision','nvidia_vision','manual','seed')"),
    )
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = mapped_column(UUID, _fk("profiles"), nullable=False)
    filename: Mapped[str] = mapped_column(Text, nullable=False)
    mime: Mapped[str] = mapped_column(Text, nullable=False)
    sha256: Mapped[str] = mapped_column(Text, nullable=False)
    storage_path: Mapped[str | None] = mapped_column(Text)
    lab_name: Mapped[str | None] = mapped_column(Text)
    taken_on: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="needs_review")
    reader: Mapped[str] = mapped_column(Text, nullable=False)
    message: Mapped[str | None] = mapped_column(Text)
    raw_json: Mapped[dict | None] = mapped_column(JSONType)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    results: Mapped[list[Result]] = relationship(cascade="all, delete-orphan", passive_deletes=True,
                                                 order_by="Result.id")


class Result(Base):
    __tablename__ = "results"
    __table_args__ = (
        CheckConstraint("status in ('in_range','borderline','out_of_range')"),
        CheckConstraint("not confirmed or (marker_code is not null and value is not null and taken_on is not null)"),
        Index("results_profile_marker_idx", "profile_id", "marker_code", "taken_on"),
    )
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = mapped_column(UUID, _fk("profiles"), nullable=False)
    report_id: Mapped[str] = mapped_column(UUID, _fk("reports"), nullable=False)
    raw_name: Mapped[str] = mapped_column(Text, nullable=False)
    raw_value: Mapped[str] = mapped_column(Text, nullable=False)
    raw_unit: Mapped[str | None] = mapped_column(Text)
    raw_range: Mapped[str | None] = mapped_column(Text)
    marker_code: Mapped[str | None] = mapped_column(Text)
    confidence: Mapped[float | None] = mapped_column(Float(precision=24))
    value: Mapped[float | None] = mapped_column(Float(precision=53))
    unit: Mapped[str | None] = mapped_column(Text)
    ref_low: Mapped[float | None] = mapped_column(Float(precision=53))
    ref_high: Mapped[float | None] = mapped_column(Float(precision=53))
    status: Mapped[str | None] = mapped_column(Text)
    rule: Mapped[str | None] = mapped_column(Text)
    issue: Mapped[str | None] = mapped_column(Text)
    edited: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    taken_on: Mapped[date | None] = mapped_column(Date)


class Vital(Base):
    __tablename__ = "vitals"
    __table_args__ = (
        CheckConstraint("assessment in ('usual','unusual','learning')"),
        CheckConstraint("blood_sugar_timing in ('fasting','before_meal','after_meal','random')"),
        CheckConstraint("bp_session in ('morning','evening')"),
        CheckConstraint("source in ('manual','import','seed')"),
        UniqueConstraint("profile_id", "client_id"),
        Index("vitals_profile_taken_idx", "profile_id", "taken_at"),
    )
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = mapped_column(UUID, _fk("profiles"), nullable=False)
    taken_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    heart_rate: Mapped[float | None] = mapped_column(Float(precision=24))
    systolic: Mapped[float | None] = mapped_column(Float(precision=24))
    diastolic: Mapped[float | None] = mapped_column(Float(precision=24))
    spo2: Mapped[float | None] = mapped_column(Float(precision=24))
    weight_kg: Mapped[float | None] = mapped_column(Float(precision=24))
    assessment: Mapped[str | None] = mapped_column(Text)
    unusual: Mapped[dict | None] = mapped_column(JSONType)
    # 002
    blood_sugar: Mapped[float | None] = mapped_column(Float(precision=24))  # mg/dL
    blood_sugar_timing: Mapped[str | None] = mapped_column(Text)
    bp_session: Mapped[str | None] = mapped_column(Text)  # set when part of a blood pressure week
    bp_week_start: Mapped[date | None] = mapped_column(Date)
    source: Mapped[str] = mapped_column(Text, nullable=False, default="manual")
    client_id: Mapped[str | None] = mapped_column(Text)


class Medicine(Base):
    __tablename__ = "medicines"
    __table_args__ = (CheckConstraint("time_of_day in ('morning','afternoon','evening','night')"),)
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = mapped_column(UUID, _fk("profiles"), nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    dose: Mapped[str | None] = mapped_column(Text)
    schedule: Mapped[str | None] = mapped_column(Text)
    started_on: Mapped[date] = mapped_column(Date, nullable=False, default=date.today)
    stopped_on: Mapped[date | None] = mapped_column(Date)
    time_of_day: Mapped[str | None] = mapped_column(Text)  # 002: when the dose is due

    doses: Mapped[list[DoseLog]] = relationship(cascade="all, delete-orphan", passive_deletes=True)


class DoseLog(Base):
    __tablename__ = "dose_logs"
    __table_args__ = (UniqueConstraint("medicine_id", "taken_on"),)
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    medicine_id: Mapped[str] = mapped_column(UUID, _fk("medicines"), nullable=False)
    taken_on: Mapped[date] = mapped_column(Date, nullable=False)
    taken_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # 002


class Reminder(Base):
    __tablename__ = "reminders"
    __table_args__ = (CheckConstraint("source in ('user','visit','check_up','ask')"),)
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = mapped_column(UUID, _fk("profiles"), nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    due_on: Mapped[date] = mapped_column(Date, nullable=False)
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # 002
    note: Mapped[str | None] = mapped_column(Text)
    source: Mapped[str] = mapped_column(Text, nullable=False, default="user")
    visit_id: Mapped[str | None] = mapped_column(UUID, ForeignKey("visits.id", ondelete="SET NULL"))


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (CheckConstraint("kind in ('visit','prescription','note')"),
                      UniqueConstraint("profile_id", "client_id"))
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = mapped_column(UUID, _fk("profiles"), nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    happened_on: Mapped[date] = mapped_column(Date, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text)
    client_id: Mapped[str | None] = mapped_column(Text)  # 002


class Share(Base):
    __tablename__ = "shares"
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = mapped_column(UUID, _fk("profiles"), nullable=False)
    token_hash: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    consented_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), Identity(always=True),
                                    primary_key=True)
    user_id: Mapped[str | None] = mapped_column(UUID)
    profile_id: Mapped[str | None] = mapped_column(UUID)
    action: Mapped[str] = mapped_column(String, nullable=False)
    detail: Mapped[str | None] = mapped_column(Text)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now)


# 002_health_system ----------------------------------------------------------------------
def _created() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), nullable=False, default=now)


def _profile_fk() -> Mapped[str]:
    return mapped_column(UUID, _fk("profiles"), nullable=False)


class DailyLog(Base):
    """One row per person per local day: check-in answers and daily totals (never raw sensor data)."""
    __tablename__ = "daily_logs"
    __table_args__ = (
        UniqueConstraint("profile_id", "log_date"),
        UniqueConstraint("profile_id", "client_id"),
        CheckConstraint("sleep_hours between 0 and 24"),
        CheckConstraint("sleep_quality in ('badly','okay','well')"),
        CheckConstraint("energy in ('low','okay','high')"),
        CheckConstraint("soreness in ('no','a_little','very')"),
        CheckConstraint("mood in ('low','okay','good')"),
    )
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    log_date: Mapped[date] = mapped_column(Date, nullable=False)
    client_id: Mapped[str | None] = mapped_column(Text)
    sleep_hours: Mapped[float | None] = mapped_column(Float(precision=24))  # the night before log_date
    sleep_quality: Mapped[str | None] = mapped_column(Text)
    energy: Mapped[str | None] = mapped_column(Text)
    soreness: Mapped[str | None] = mapped_column(Text)
    mood: Mapped[str | None] = mapped_column(Text)
    steps: Mapped[int | None] = mapped_column(Integer)
    active_minutes: Mapped[int | None] = mapped_column(Integer)
    resting_hr: Mapped[float | None] = mapped_column(Float(precision=24))
    checked_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sources: Mapped[dict | None] = mapped_column(JSONType)  # field -> source ("manual", "apple_health", ...)
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _created()


class Workout(Base):
    __tablename__ = "workouts"
    __table_args__ = (
        UniqueConstraint("profile_id", "client_id"),
        CheckConstraint("kind in ('strength','walk','cardio','mobility','sport','other')"),
        CheckConstraint("intensity in ('light','moderate','vigorous')"),
        CheckConstraint("minutes between 1 and 600"),
        CheckConstraint("effort between 1 and 10"),
        Index("workouts_profile_done_idx", "profile_id", "done_on"),
    )
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    client_id: Mapped[str | None] = mapped_column(Text)
    done_on: Mapped[date] = mapped_column(Date, nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    intensity: Mapped[str] = mapped_column(Text, nullable=False, default="moderate")
    effort: Mapped[int | None] = mapped_column(Integer)
    source: Mapped[str] = mapped_column(Text, nullable=False, default="manual")
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _created()

    sets: Mapped[list[WorkoutSet]] = relationship(cascade="all, delete-orphan", passive_deletes=True,
                                                  order_by="WorkoutSet.set_no")


class WorkoutSet(Base):
    __tablename__ = "workout_sets"
    __table_args__ = (
        UniqueConstraint("profile_id", "client_id"),
        CheckConstraint("effort between 1 and 10"),
        CheckConstraint("reps between 0 and 500"),
    )
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    workout_id: Mapped[str] = mapped_column(UUID, _fk("workouts"), nullable=False)
    client_id: Mapped[str | None] = mapped_column(Text)
    exercise_id: Mapped[str] = mapped_column(Text, nullable=False)
    set_no: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    reps: Mapped[int | None] = mapped_column(Integer)
    weight_kg: Mapped[float | None] = mapped_column(Float(precision=24))
    seconds: Mapped[int | None] = mapped_column(Integer)
    effort: Mapped[int | None] = mapped_column(Integer)  # 1 very easy .. 10 hardest
    completed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = _created()


class RecoveryPlan(Base):
    """Instructions from the person's own clinician, typed in by them. MyCareOS never writes these."""
    __tablename__ = "recovery_plans"
    __table_args__ = (CheckConstraint("days between 1 and 365"), CheckConstraint("status in ('active','finished')"))
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    title: Mapped[str] = mapped_column(Text, nullable=False)
    clinic_name: Mapped[str | None] = mapped_column(Text)
    clinic_phone: Mapped[str | None] = mapped_column(Text)
    clinician_name: Mapped[str | None] = mapped_column(Text)
    starts_on: Mapped[date] = mapped_column(Date, nullable=False)
    days: Mapped[int] = mapped_column(Integer, nullable=False)
    original_text: Mapped[str | None] = mapped_column(Text)
    original_path: Mapped[str | None] = mapped_column(Text)
    source_note: Mapped[str | None] = mapped_column(Text)
    warning_signs: Mapped[list | None] = mapped_column(JSONType)
    status: Mapped[str] = mapped_column(Text, nullable=False, default="active")
    created_at: Mapped[datetime] = _created()

    steps: Mapped[list[RecoveryStep]] = relationship(cascade="all, delete-orphan", passive_deletes=True,
                                                     order_by="RecoveryStep.position")
    pain_logs: Mapped[list[PainLog]] = relationship(cascade="all, delete-orphan", passive_deletes=True,
                                                    order_by="PainLog.log_date")


class RecoveryStep(Base):
    __tablename__ = "recovery_steps"
    __table_args__ = (CheckConstraint("slot in ('morning','afternoon','evening','any')"),)
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    plan_id: Mapped[str] = mapped_column(UUID, _fk("recovery_plans"), nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    detail: Mapped[str | None] = mapped_column(Text)
    slot: Mapped[str] = mapped_column(Text, nullable=False, default="any")
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = _created()


class PainLog(Base):
    """One row per plan per local day: pain 0-10, ticked warning signs, steps done."""
    __tablename__ = "pain_logs"
    __table_args__ = (
        UniqueConstraint("plan_id", "log_date"),
        UniqueConstraint("profile_id", "client_id"),
        CheckConstraint("pain between 0 and 10"),
    )
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    plan_id: Mapped[str] = mapped_column(UUID, _fk("recovery_plans"), nullable=False)
    client_id: Mapped[str | None] = mapped_column(Text)
    log_date: Mapped[date] = mapped_column(Date, nullable=False)
    pain: Mapped[int | None] = mapped_column(Integer)
    warning_signs: Mapped[list | None] = mapped_column(JSONType)
    steps_done: Mapped[list | None] = mapped_column(JSONType)
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = _created()


class Symptom(Base):
    __tablename__ = "symptoms"
    __table_args__ = (
        UniqueConstraint("profile_id", "client_id"),
        CheckConstraint("severity in ('mild','medium','severe')"),
        CheckConstraint("started_label in ('today','this_week','longer')"),
    )
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    client_id: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(Text, nullable=False, default="mild")
    started_label: Mapped[str | None] = mapped_column(Text)
    started_on: Mapped[date] = mapped_column(Date, nullable=False)
    ended_on: Mapped[date | None] = mapped_column(Date)
    add_to_visit: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = _created()


class Goal(Base):
    __tablename__ = "goals"
    __table_args__ = (CheckConstraint("kind in ('activity_minutes','sleep_nights','custom')"),)
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    title: Mapped[str] = mapped_column(Text, nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False, default="custom")
    target: Mapped[float | None] = mapped_column(Float(precision=24))
    per_week: Mapped[int | None] = mapped_column(Integer)
    reason: Mapped[str | None] = mapped_column(Text)
    linked_marker: Mapped[str | None] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = _created()
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CheckUp(Base):
    __tablename__ = "check_ups"
    __table_args__ = (CheckConstraint("kind in ('test','visit','screening','vaccine','other')"),
                      CheckConstraint("source in ('user','programme')"))
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    title: Mapped[str] = mapped_column(Text, nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False, default="other")
    due_on: Mapped[date | None] = mapped_column(Date)
    done_on: Mapped[date | None] = mapped_column(Date)
    note: Mapped[str | None] = mapped_column(Text)
    source: Mapped[str] = mapped_column(Text, nullable=False, default="user")
    created_at: Mapped[datetime] = _created()


class Visit(Base):
    __tablename__ = "visits"
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    title: Mapped[str] = mapped_column(Text, nullable=False)
    clinician: Mapped[str | None] = mapped_column(Text)
    place: Mapped[str | None] = mapped_column(Text)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    after_notes: Mapped[str | None] = mapped_column(Text)
    after_recorded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    proposed_reminders: Mapped[list | None] = mapped_column(JSONType)
    created_at: Mapped[datetime] = _created()

    questions: Mapped[list[VisitQuestion]] = relationship(cascade="all, delete-orphan", passive_deletes=True,
                                                          order_by="VisitQuestion.position")


class VisitQuestion(Base):
    __tablename__ = "visit_questions"
    __table_args__ = (CheckConstraint("source in ('report','workout','symptom','ask','user')"),)
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    visit_id: Mapped[str] = mapped_column(UUID, _fk("visits"), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False, default="user")
    chosen: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = _created()


class EmergencyCard(Base):
    """Typed by the person. Never shared by link."""
    __tablename__ = "emergency_cards"
    __table_args__ = (UniqueConstraint("profile_id"),)
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = _profile_fk()
    blood_group: Mapped[str | None] = mapped_column(Text)
    allergies: Mapped[str | None] = mapped_column(Text)
    conditions: Mapped[str | None] = mapped_column(Text)
    medicines: Mapped[str | None] = mapped_column(Text)
    contacts: Mapped[list | None] = mapped_column(JSONType)
    notes: Mapped[str | None] = mapped_column(Text)
    reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=now)

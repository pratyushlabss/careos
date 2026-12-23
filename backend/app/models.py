"""SQLAlchemy 2 models matching supabase/migrations/001_init.sql."""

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

    reports: Mapped[list[Report]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    vitals: Mapped[list[Vital]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    medicines: Mapped[list[Medicine]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    reminders: Mapped[list[Reminder]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    events: Mapped[list[Event]] = relationship(cascade="all, delete-orphan", passive_deletes=True)
    shares: Mapped[list[Share]] = relationship(cascade="all, delete-orphan", passive_deletes=True)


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


class Medicine(Base):
    __tablename__ = "medicines"
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = mapped_column(UUID, _fk("profiles"), nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    dose: Mapped[str | None] = mapped_column(Text)
    schedule: Mapped[str | None] = mapped_column(Text)
    started_on: Mapped[date] = mapped_column(Date, nullable=False, default=date.today)
    stopped_on: Mapped[date | None] = mapped_column(Date)

    doses: Mapped[list[DoseLog]] = relationship(cascade="all, delete-orphan", passive_deletes=True)


class DoseLog(Base):
    __tablename__ = "dose_logs"
    __table_args__ = (UniqueConstraint("medicine_id", "taken_on"),)
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    medicine_id: Mapped[str] = mapped_column(UUID, _fk("medicines"), nullable=False)
    taken_on: Mapped[date] = mapped_column(Date, nullable=False)


class Reminder(Base):
    __tablename__ = "reminders"
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = mapped_column(UUID, _fk("profiles"), nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    due_on: Mapped[date] = mapped_column(Date, nullable=False)
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (CheckConstraint("kind in ('visit','prescription','note')"),)
    id: Mapped[str] = mapped_column(UUID, primary_key=True, default=new_id)
    profile_id: Mapped[str] = mapped_column(UUID, _fk("profiles"), nullable=False)
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    happened_on: Mapped[date] = mapped_column(Date, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text)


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

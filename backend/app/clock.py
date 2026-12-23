"""Time in the person's own time zone. Tests replace utcnow() to move the clock."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError, available_timezones

DEFAULT_TZ = "Asia/Kolkata"


_frozen: datetime | None = None  # tests set this to move the clock


def utcnow() -> datetime:
    return _frozen or datetime.now(UTC)


def valid_tz(name: str) -> bool:
    if not name or name not in available_timezones():
        return False
    try:
        ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return False
    return True


def tz_of(profile) -> ZoneInfo:
    name = getattr(profile, "time_zone", None) or DEFAULT_TZ
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo(DEFAULT_TZ)


def local_now(profile, at: datetime | None = None) -> datetime:
    return (at or utcnow()).astimezone(tz_of(profile))


def local_today(profile, at: datetime | None = None) -> date:
    return local_now(profile, at).date()


def local_date(dt: datetime, profile) -> date:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(tz_of(profile)).date()


def week_start(d: date) -> date:
    """Monday of the week containing d."""
    return d - timedelta(days=d.weekday())


def local_datetime(d: date, hour: int, minute: int, profile) -> datetime:
    """A wall-clock time in the profile's zone, returned in UTC (SQLite stores times without a zone)."""
    return datetime(d.year, d.month, d.day, hour, minute, tzinfo=tz_of(profile)).astimezone(UTC)

from __future__ import annotations

import hashlib
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import ratelimit
from ..auth import User, current_user, owned_profile
from ..catalog import MARKERS
from ..clock import local_today, utcnow
from ..config import get_settings
from ..db import get_db
from ..extraction import EXTENSIONS, read_report, sniff
from ..ml import normalise
from ..models import Profile, Report, Result, new_id, now
from ..services import audit, confirmed_results, report_json
from ..standardise import fmt, standardise
from ..storage import get_storage

router = APIRouter(tags=["reports"])

NOT_FOUND = "We could not find that report. Go back to your reports and pick it again."


def get_report(db: Session, profile: Profile, rid: str) -> Report:
    try:
        rid = str(uuid.UUID(rid))
    except ValueError:
        raise HTTPException(404, NOT_FOUND) from None
    report = db.scalar(select(Report).where(Report.id == rid, Report.profile_id == profile.id))
    if report is None:
        raise HTTPException(404, NOT_FOUND)
    return report


@router.post("/profiles/{pid}/reports", status_code=201)
def upload_report(request: Request, file: UploadFile = File(...), profile: Profile = Depends(owned_profile),
                        user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    s = get_settings()
    limit = s.max_upload_mb * 1024 * 1024
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit + 64 * 1024:
        raise HTTPException(413, f"This file is larger than {s.max_upload_mb} MB. Use a smaller photo or PDF.")
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"This file is larger than {s.max_upload_mb} MB. Use a smaller photo or PDF.")
    if not data:
        raise HTTPException(422, "The file is empty. Choose your report file again.")
    mime = sniff(data)
    if mime is None:
        raise HTTPException(415, "This file type is not supported. Upload a PDF, JPG, PNG or WebP file.")
    digest = hashlib.sha256(data).hexdigest()
    if db.scalar(select(Report.id).where(Report.profile_id == profile.id, Report.sha256 == digest)):
        raise HTTPException(409, "You have already uploaded this file for this profile. Open it from your reports.")
    ratelimit.check(user.id, "upload", s.upload_per_hour)

    rid = new_id()
    key = f"{profile.id}/{rid}.{EXTENSIONS[mime]}"
    storage = get_storage()
    try:
        with ThreadPoolExecutor(1) as pool:  # save the file while it is being read
            saving = pool.submit(storage.put, key, data, mime)
            ex = read_report(data, mime)
        saving.result()
        filename = (file.filename or f"report.{EXTENSIONS[mime]}").replace("/", "_")[:200]
        report = Report(id=rid, profile_id=profile.id, filename=filename, mime=mime, sha256=digest, storage_path=key,
                        lab_name=ex.lab_name, taken_on=ex.taken_on, status="needs_review", reader=ex.reader,
                        message=ex.message,
                        raw_json={"lab_name": ex.lab_name, "taken_on": ex.taken_on.isoformat() if ex.taken_on else None,
                                  "rows": ex.rows, "reader": ex.reader})
        db.add(report)
        db.flush()
        for row in ex.rows:
            std = standardise(row, profile.sex, normalise)
            db.add(Result(profile_id=profile.id, report_id=rid, taken_on=ex.taken_on, confirmed=False, **std))
        audit(db, user.id, profile.id, "upload", f"report {rid} read by {ex.reader}")
        db.commit()
    except Exception:
        storage.delete(key)  # never leave a file that no report points to
        raise
    db.refresh(report)
    return report_json(report, with_rows=True)


@router.get("/profiles/{pid}/reports")
def list_reports(profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(Report).where(Report.profile_id == profile.id)
                      .order_by(Report.taken_on.desc().nulls_last(), Report.created_at.desc())
                      .options(selectinload(Report.results))).all()
    return [report_json(r) for r in rows]


@router.get("/profiles/{pid}/reports/{rid}")
def get_one_report(rid: str, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> dict:
    report = get_report(db, profile, rid)
    out = report_json(report, with_rows=True)
    if report.status == "confirmed" and report.taken_on:
        before = {r.marker_code: r for r in confirmed_results(db, profile.id) if r.taken_on < report.taken_on}
        for row in out["rows"]:
            code = row["marker_code"]
            prev = before.get(code)
            row["previous"] = ({"value": prev.value, "taken_on": prev.taken_on.isoformat(),
                                "report_id": prev.report_id,
                                "change": round(row["value"] - prev.value, 4),
                                "change_text": f"{'+' if row['value'] >= prev.value else ''}"
                                               f"{fmt(code, row['value'] - prev.value)} {row['unit']} since "
                                               f"{prev.taken_on.strftime('%d %b %Y')}"}
                               if prev and code in MARKERS else None)
    return out


@router.get("/profiles/{pid}/reports/{rid}/file")
def report_file(rid: str, profile: Profile = Depends(owned_profile), db: Session = Depends(get_db)) -> Response:
    report = get_report(db, profile, rid)
    data = get_storage().get(report.storage_path) if report.storage_path else None
    if data is None:
        raise HTTPException(404, "There is no file for this report. Sample reports have no file.")
    return Response(data, media_type=report.mime,
                    headers={"Content-Disposition": f'inline; filename="{report.filename}"'})


class ConfirmRow(BaseModel):
    model_config = {"extra": "ignore"}  # status, value and unit from the browser are never used
    raw_name: str = Field(default="", max_length=200)
    raw_value: str = Field(default="", max_length=200)
    raw_unit: str | None = Field(default=None, max_length=60)
    raw_range: str | None = Field(default=None, max_length=100)
    marker_code: str | None = None

    @field_validator("raw_name", "raw_value", "raw_unit", "raw_range", mode="before")
    @classmethod
    def _text(cls, v):
        return None if v is None else str(v)


class ConfirmIn(BaseModel):
    taken_on: date
    lab_name: str | None = Field(default=None, max_length=200)
    rows: list[ConfirmRow] = Field(max_length=100)


def _key(row: dict) -> tuple:
    return tuple((str(row.get(k) or "")).strip().lower() for k in ("raw_name", "raw_value", "raw_unit", "raw_range"))


@router.post("/profiles/{pid}/reports/{rid}/confirm")
def confirm_report(rid: str, body: ConfirmIn, profile: Profile = Depends(owned_profile),
                   user: User = Depends(current_user), db: Session = Depends(get_db)):
    report = get_report(db, profile, rid)
    if report.status == "confirmed":
        raise HTTPException(409, "This report is already confirmed. Delete it and upload again to change it.")
    if body.taken_on > local_today(profile, utcnow()):  # the person's own day, not the server's
        raise HTTPException(422, "The test date cannot be in the future. Check the date on your report.")
    if not body.rows:
        raise HTTPException(422, "Add at least one result before confirming.")
    std_rows, problems = [], []
    for i, row in enumerate(body.rows, start=1):
        std = standardise(row.model_dump(), profile.sex, normalise)
        if std["issue"]:
            problems.append({"row": i, "raw_name": std["raw_name"], "issue": std["issue"]})
        std_rows.append(std)
    if problems:
        listed = "; ".join(f"row {p['row']} ({p['raw_name'] or 'no name'}): {p['issue']}" for p in problems)
        return _issues_response(f"Fix these rows before confirming: {listed}", problems)
    original = {_key(r) for r in (report.raw_json or {}).get("rows", [])}
    for old in list(report.results):
        db.delete(old)
    db.flush()
    for std, row in zip(std_rows, body.rows, strict=True):
        db.add(Result(profile_id=profile.id, report_id=report.id, taken_on=body.taken_on, confirmed=True,
                      edited=_key(row.model_dump()) not in original or bool(row.marker_code), **std))
    report.taken_on, report.lab_name = body.taken_on, (body.lab_name or report.lab_name)
    report.status, report.confirmed_at, report.message = "confirmed", now(), None
    audit(db, user.id, profile.id, "confirm", f"report {report.id}, {len(std_rows)} results")
    db.commit()
    db.refresh(report)
    return report_json(report, with_rows=True)


def _issues_response(detail: str, problems: list[dict]):
    from fastapi.responses import JSONResponse

    return JSONResponse(status_code=422, content={"detail": detail, "issues": problems})


@router.delete("/profiles/{pid}/reports/{rid}", status_code=204)
def delete_report(rid: str, profile: Profile = Depends(owned_profile), user: User = Depends(current_user),
                  db: Session = Depends(get_db)) -> Response:
    report = get_report(db, profile, rid)
    if report.storage_path:
        get_storage().delete(report.storage_path)
    db.delete(report)
    audit(db, user.id, profile.id, "delete", f"report {rid}")
    db.commit()
    return Response(status_code=204)

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import ml
from ..auth import User, current_user

router = APIRouter(tags=["models"])


class NormaliseIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class VitalsReading(BaseModel):
    heart_rate: float | None = None
    systolic: float | None = None
    diastolic: float | None = None
    spo2: float | None = None
    weight_kg: float | None = None


class AnomalyIn(BaseModel):
    history: list[VitalsReading] = Field(max_length=500)
    reading: VitalsReading


class Point(BaseModel):
    date: date
    value: float


class TrendIn(BaseModel):
    points: list[Point] = Field(max_length=500)
    min_change: float = Field(gt=0)


@router.post("/normalise")
def normalise(body: NormaliseIn, user: User = Depends(current_user)) -> dict:
    code, conf = ml.normalise(body.name)
    return {"name": body.name, "marker_code": code, "confidence": conf}


@router.post("/anomaly")
def anomaly(body: AnomalyIn, user: User = Depends(current_user)) -> dict:
    return ml.anomaly([h.model_dump() for h in body.history], body.reading.model_dump())


@router.post("/trend")
def trend(body: TrendIn, user: User = Depends(current_user)) -> dict:
    return ml.trend([p.model_dump() for p in body.points], body.min_change)


@router.get("/markers")
def markers(user: User = Depends(current_user)) -> list[dict]:
    """The catalog, for the test picker in the review table."""
    from ..catalog import MARKERS

    return [{"code": c, "name": m["name"], "unit": m["unit"], "area": m["area"], "loinc": m["loinc"],
             "units": sorted(m["conversions"])} for c, m in MARKERS.items()]

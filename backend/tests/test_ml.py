from datetime import date, timedelta

import pytest

from app.ml import anomaly, normalise, trend


@pytest.mark.parametrize(
    "name,code",
    [
        ("Glycated Haemoglobin (HbA1c)", "hba1c"),
        ("S. Cholesterol", "total_cholesterol"),
        ("Vit D", "vitamin_d"),
        ("T.S.H", "tsh"),
        ("SGPT (ALT)", "alt"),
        ("Haemoglobn", "haemoglobin"),
        ("Serum Creatinine", "creatinine"),
    ],
)
def test_normalise_known(name, code):
    got, conf = normalise(name)
    assert got == code and conf >= 0.6


@pytest.mark.parametrize("name", ["Patient name", "Referred by", "Page 1 of 2", ""])
def test_normalise_rejects_junk(name):
    assert normalise(name)[0] is None


def _hist(n, hr=70.0):
    return [{"heart_rate": hr + (i % 3) - 1, "systolic": 120 + (i % 5) - 2, "spo2": 98} for i in range(n)]


def test_anomaly_learning_then_usual_then_unusual():
    assert anomaly(_hist(3), {"heart_rate": 71})["assessment"] == "learning"
    assert anomaly(_hist(14), {"heart_rate": 71, "systolic": 121})["assessment"] == "usual"
    res = anomaly(_hist(14), {"heart_rate": 112, "systolic": 121})
    assert res["assessment"] == "unusual" and "heart_rate" in res["unusual"]


def _pts(values, step=180):
    start = date(2024, 1, 1)
    return [{"date": (start + timedelta(days=step * i)).isoformat(), "value": v} for i, v in enumerate(values)]


def test_trend_rising_with_change_point():
    res = trend(_pts([5.4, 5.4, 5.5, 5.6, 5.6, 5.9, 6.2]), 0.3)
    assert res["direction"] == "rising" and res["slope_per_year"] > 0
    assert len(res["change_points"]) == 1


def test_trend_stable_and_insufficient():
    assert trend(_pts([100, 102, 99, 101]), 15)["direction"] == "stable"
    assert trend(_pts([100]), 15)["direction"] == "insufficient"
    assert trend(_pts([200, 180, 160, 140]), 15)["direction"] == "falling"

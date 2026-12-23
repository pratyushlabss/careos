from datetime import date

import pytest

from app.catalog import MARKERS
from app.ml import normalise
from app.standardise import grade, is_critical, parse_date, parse_range, parse_value, standardise


def test_catalog_has_32_complete_markers():
    assert len(MARKERS) == 32
    for code, m in MARKERS.items():
        for key in (
            "name",
            "loinc",
            "unit",
            "area",
            "aliases",
            "conversions",
            "ref",
            "plausible",
            "bad",
            "min_change",
            "about",
        ):
            assert key in m, (code, key)


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("4.0 - 5.6", (4.0, 5.6)),
        ("70–99 mg/dL", (70, 99)),
        ("<200", (None, 200)),
        ("> 40", (40, None)),
        ("up to 5", (None, 5)),
        ("", (None, None)),
        ("see note", (None, None)),
        ("10 to 2", (2, 10)),
    ],
)
def test_parse_range(raw, expected):
    assert parse_range(raw) == expected


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("12/03/2025", date(2025, 3, 12)),
        ("2025-03-12", date(2025, 3, 12)),
        ("12-Mar-2025", date(2025, 3, 12)),
        ("Mar 12, 2025", date(2025, 3, 12)),
        ("12.03.25", date(2025, 3, 12)),
        ("nonsense", None),
        ("31/02/2025", None),
    ],
)
def test_parse_date(raw, expected):
    assert parse_date(raw) == expected


@pytest.mark.parametrize(
    "raw,expected", [("6.2", 6.2), ("1,234", 1234), ("<0.5", 0.5), ("14.2 H", 14.2), ("abc", None), ("", None)]
)
def test_parse_value(raw, expected):
    assert parse_value(raw) == expected


def test_hba1c_grades():
    assert grade("hba1c", 5.4, "female")[0] == "in_range"
    assert grade("hba1c", 6.2, "female")[0] == "borderline"
    assert "prediabetes" in grade("hba1c", 6.2, "female")[1]
    assert grade("hba1c", 6.5, "female")[0] == "out_of_range"


def test_sex_specific_haemoglobin():
    assert grade("haemoglobin", 12.5, "female")[0] == "in_range"
    assert grade("haemoglobin", 12.5, "male")[0] != "in_range"
    assert grade("haemoglobin", 11.4, "female")[0] == "out_of_range"


def test_critical_is_strict():
    assert is_critical("potassium", 6.6) and not is_critical("potassium", 6.5)
    assert is_critical("haemoglobin", 6.9) and not is_critical("haemoglobin", 7.0)


def test_standardise_converts_units():
    r = standardise({"raw_name": "Fasting Blood Sugar", "raw_value": "5.5", "raw_unit": "mmol/L"}, "female", normalise)
    assert r["marker_code"] == "glucose_fasting" and r["issue"] is None
    assert r["value"] == pytest.approx(99.09, abs=0.01) and r["unit"] == "mg/dL"
    r = standardise({"raw_name": "Platelet count", "raw_value": "2.5", "raw_unit": "lakhs/cumm"}, "male", normalise)
    assert r["value"] == pytest.approx(250)


def test_standardise_issues():
    assert (
        standardise({"raw_name": "Vit D", "raw_value": "18"}, "female", normalise)["issue"]
        == "Unit missing, please add."
    )
    assert (
        "not a number"
        in standardise({"raw_name": "HbA1c", "raw_value": "high", "raw_unit": "%"}, None, normalise)["issue"]
    )
    assert (
        "not used" in standardise({"raw_name": "HbA1c", "raw_value": "6", "raw_unit": "g/L"}, None, normalise)["issue"]
    )
    assert (
        "impossible" in standardise({"raw_name": "HbA1c", "raw_value": "62", "raw_unit": "%"}, None, normalise)["issue"]
    )
    assert (
        "not recognised"
        in standardise({"raw_name": "patient name", "raw_value": "1", "raw_unit": "%"}, None, normalise)["issue"]
    )


def test_user_choice_of_marker_overrides_name():
    r = standardise(
        {"raw_name": "mystery", "raw_value": "6.1", "raw_unit": "%", "marker_code": "hba1c"}, None, normalise
    )
    assert r["marker_code"] == "hba1c" and r["issue"] is None and r["status"] == "borderline"


def test_browser_values_are_ignored():
    r = standardise(
        {"raw_name": "HbA1c", "raw_value": "7.1", "raw_unit": "%", "status": "in_range", "value": 5}, None, normalise
    )
    assert r["status"] == "out_of_range" and r["value"] == 7.1

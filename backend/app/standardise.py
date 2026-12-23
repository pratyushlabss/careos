"""Turn a raw report row into a standard, graded result.

standardise(row, sex, normalise) never trusts converted values or status from outside:
it always starts again from raw_name, raw_value, raw_unit and raw_range.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from datetime import date, datetime

from .catalog import MARKERS

CONFIDENT = 0.6  # below this the user must confirm which test a row is

_NUM = r"[-+]?\d+(?:[.,]\d+)?"
_MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], start=1)}


# Units --------------------------------------------------------------------------------
def clean_unit(unit: str | None) -> str:
    if not unit:
        return ""
    u = unit.strip().lower().replace("µ", "u").replace("μ", "u").replace(" ", "")
    u = u.replace("×", "x").replace("*", "x").replace("e3", "^3").replace("e6", "^6").replace("e9", "^9")
    u = u.replace("10³", "10^3").replace("10⁶", "10^6").replace("10⁹", "10^9").replace("10¹²", "10^12")
    u = re.sub(r"^x(?=10)", "x", u)
    u = u.replace("mm³", "mm3").replace("cu.mm", "cumm").replace("cmm", "cumm")
    u = u.replace("mcg", "ug").replace("μiu", "uiu").replace("µiu", "uiu")
    return u.strip(".")


def convert(code: str, value: float, unit: str | None) -> tuple[float | None, str | None]:
    """Convert to the marker's standard unit. Returns (value, None) or (None, issue)."""
    m = MARKERS[code]
    cu = clean_unit(unit)
    if not cu:
        return None, "Unit missing, please add."
    table = {clean_unit(k): v for k, v in m["conversions"].items()}
    table.setdefault(clean_unit(m["unit"]), (1, 0))
    if cu not in table:
        units = ", ".join(sorted({k for k in m["conversions"]}))
        return None, f"Unit '{unit}' is not used for {m['name']}. Use one of: {units}."
    a, b = table[cu]
    return a * value + b, None


# Parsing ------------------------------------------------------------------------------
def parse_value(raw: str | None) -> float | None:
    if raw is None:
        return None
    s = str(raw).strip().replace(",", "").replace("\u2212", "-")
    s = re.sub(r"^[<>≤≥=]+\s*", "", s)
    m = re.fullmatch(rf"({_NUM})\s*(?:[HhLl*]|high|low|\(h\)|\(l\))?", s, flags=re.I)
    if not m:
        return None
    try:
        return float(m.group(1))
    except ValueError:
        return None


def parse_range(raw: str | None) -> tuple[float | None, float | None]:
    """'4.0 - 5.6', '<200', '> 40', 'up to 5' -> (low, high). (None, None) if unreadable."""
    if not raw:
        return None, None
    s = str(raw).strip().lower().replace(",", "").replace("\u2013", "-").replace("\u2014", "-")
    s = s.replace("\u2212", "-")
    s = re.sub(rf"({_NUM})\s+to\s+({_NUM})", r"\1-\2", s)
    m = re.search(rf"({_NUM})\s*-\s*({_NUM})", s)
    if m:
        lo, hi = float(m.group(1)), float(m.group(2))
        return (lo, hi) if lo <= hi else (hi, lo)
    m = re.search(rf"(?:<=|<|≤|up to|upto|below|less than)\s*({_NUM})", s)
    if m:
        return None, float(m.group(1))
    m = re.search(rf"(?:>=|>|≥|above|more than|greater than)\s*({_NUM})", s)
    if m:
        return float(m.group(1)), None
    return None, None


def parse_date(raw: str | date | None) -> date | None:
    """Day-first dates as used in India and Australia, plus ISO and month names."""
    if raw is None:
        return None
    if isinstance(raw, datetime):
        return raw.date()
    if isinstance(raw, date):
        return raw
    s = str(raw).strip().lower()
    if not s:
        return None
    m = re.search(r"(\d{4})-(\d{1,2})-(\d{1,2})", s)
    if m:
        return _safe_date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    m = re.search(r"(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})", s)
    if m:
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        y = y + 2000 if y < 100 else y
        return _safe_date(y, mo, d) or _safe_date(y, d, mo)
    m = re.search(r"(\d{1,2})(?:st|nd|rd|th)?[\s\-/]*([a-z]{3})[a-z]*[\s\-/,]*(\d{2,4})", s)
    if m and m.group(2) in _MONTHS:
        y = int(m.group(3))
        return _safe_date(y + 2000 if y < 100 else y, _MONTHS[m.group(2)], int(m.group(1)))
    m = re.search(r"([a-z]{3})[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})", s)
    if m and m.group(1) in _MONTHS:
        return _safe_date(int(m.group(3)), _MONTHS[m.group(1)], int(m.group(2)))
    return None


def _safe_date(y: int, m: int, d: int) -> date | None:
    try:
        return date(y, m, d)
    except ValueError:
        return None


# Grading ------------------------------------------------------------------------------
def reference(code: str, sex: str | None) -> tuple[float | None, float | None, str]:
    ref = MARKERS[code]["ref"]
    if "any" in ref:
        return (*ref["any"], "adults")
    if sex in ("female", "male"):
        return (*ref[sex], "women" if sex == "female" else "men")
    lows = [r[0] for r in ref.values() if r[0] is not None]
    highs = [r[1] for r in ref.values() if r[1] is not None]
    return (min(lows) if lows else None, max(highs) if highs else None, "adults")


def fmt(code: str, v: float | None) -> str:
    if v is None:
        return ""
    d = MARKERS[code].get("decimals", 1)
    return f"{v:.{d}f}"


def range_text(code: str, low: float | None, high: float | None) -> str:
    unit = MARKERS[code]["unit"]
    if low is not None and high is not None:
        return f"{fmt(code, low)} to {fmt(code, high)} {unit}"
    if high is not None:
        return f"{fmt(code, high)} {unit} or lower"
    return f"{fmt(code, low)} {unit} or higher"


def is_critical(code: str, value: float) -> bool:
    lo, hi = MARKERS[code].get("critical", (None, None))
    return (lo is not None and value < lo) or (hi is not None and value > hi)


def grade(code: str, value: float, sex: str | None) -> tuple[str, str, float | None, float | None]:
    """Returns (status, rule, ref_low, ref_high) for a value already in the standard unit."""
    m = MARKERS[code]
    low, high, who = reference(code, sex)
    rtxt = range_text(code, low, high)
    v = fmt(code, value)
    width = (high - low) if (low is not None and high is not None) else None
    if high is not None and value > high:
        limit = m.get("borderline_high", high + 0.1 * (width if width else high))
        if value <= limit:
            label = m.get("borderline_label") or f"the borderline zone up to {fmt(code, limit)} {m['unit']}"
            return "borderline", f"{v} is just above the usual range for {who} ({rtxt}); it is in {label}.", low, high
        return "out_of_range", f"{v} is above the usual range for {who} ({rtxt}).", low, high
    if low is not None and value < low:
        limit = m.get("borderline_low", low - 0.1 * (width if width else low))
        if value >= limit:
            return ("borderline", f"{v} is just below the usual range for {who} ({rtxt}); "
                    f"the borderline zone goes down to {fmt(code, limit)} {m['unit']}.", low, high)
        return "out_of_range", f"{v} is below the usual range for {who} ({rtxt}).", low, high
    return "in_range", f"{v} is within the usual range for {who} ({rtxt}).", low, high


# The whole step -----------------------------------------------------------------------
def standardise(row: dict, sex: str | None, normalise: Callable[[str], tuple[str | None, float]]) -> dict:
    """row: raw_name, raw_value, raw_unit, raw_range and optionally marker_code chosen by the user."""
    raw_name = (row.get("raw_name") or "").strip()
    out = {
        "raw_name": raw_name, "raw_value": str(row.get("raw_value") or "").strip(),
        "raw_unit": (row.get("raw_unit") or "").strip() or None,
        "raw_range": (row.get("raw_range") or "").strip() or None,
        "marker_code": None, "confidence": None, "value": None, "unit": None, "ref_low": None,
        "ref_high": None, "status": None, "rule": None, "issue": None,
    }
    chosen = row.get("marker_code")
    if chosen:
        if chosen not in MARKERS:
            out["issue"] = "Choose a test from the list."
            return out
        code, conf = chosen, 1.0
    else:
        if not raw_name:
            out["issue"] = "Test name missing, please add."
            return out
        code, conf = normalise(raw_name)
    out["marker_code"], out["confidence"] = code, round(float(conf), 3)
    if code is None:
        out["issue"] = "Test name not recognised. Choose which test this is."
        return out
    m = MARKERS[code]
    if conf < CONFIDENT:
        out["issue"] = f"Not sure which test this is (best guess: {m['name']}). Choose the test to confirm."
    raw_v = parse_value(out["raw_value"])
    if raw_v is None:
        out["issue"] = out["issue"] or "Value is not a number. Type the number only."
        return out
    value, unit_issue = convert(code, raw_v, out["raw_unit"])
    if unit_issue:
        out["issue"] = out["issue"] or unit_issue
        return out
    p_lo, p_hi = m["plausible"]
    if not (p_lo <= value <= p_hi):
        out["issue"] = out["issue"] or (
            f"{raw_v:g} {out['raw_unit']} looks impossible for {m['name']}. Check the number and the decimal point.")
        return out
    value = round(value, m.get("decimals", 1) + 2)
    status, rule, low, high = grade(code, value, sex)
    out.update(value=value, unit=m["unit"], ref_low=low, ref_high=high, status=status, rule=rule)
    return out

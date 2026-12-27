"""Doctor summary: the same content as JSON (shared page) and as a one-page PDF."""

from __future__ import annotations

import io
from datetime import date
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .catalog import AREAS, MARKERS
from .clock import utcnow
from .guidance import eag, egfr_ckd_epi_2021, non_hdl
from .ml import trend
from .models import Medicine, Profile, Visit
from .rules import alerts_for
from .services import age_of, by_marker, confirmed_results, latest_vital, medicine_json, vital_json
from .standardise import fmt, range_text

FOOTER = "MyCareOS explains results. It does not diagnose."
STATUS_WORDS = {"in_range": "In range", "borderline": "Borderline", "out_of_range": "Out of range"}
MAX_QUESTIONS = 5


def visit_questions(db: Session, profile: Profile) -> list[str]:
    """The questions the person ticked for their next visit, as plain text, and nothing else from the visit.
    web/features/compare/summary.ts picks the same ones, so Share can show exactly what will be sent."""
    visit = db.scalar(select(Visit).where(Visit.profile_id == profile.id, Visit.starts_at >= utcnow())
                      .order_by(Visit.starts_at, Visit.id).limit(1).options(selectinload(Visit.questions)))
    if visit is None:
        return []
    chosen = sorted((q for q in visit.questions if q.chosen), key=lambda q: (q.position, q.id))
    return [t for t in (" ".join(q.text.split()) for q in chosen) if t][:MAX_QUESTIONS]


def build_summary(db: Session, profile: Profile) -> dict:
    series = by_marker(confirmed_results(db, profile.id))
    markers = []
    for code, rows in series.items():
        if code not in MARKERS:
            continue
        m, last = MARKERS[code], rows[-1]
        tr = trend([{"date": r.taken_on, "value": r.value} for r in rows], m["min_change"])
        markers.append({
            "code": code, "name": m["name"], "area": m["area"], "loinc": m["loinc"], "value": last.value,
            "unit": last.unit, "status": last.status, "ref_low": last.ref_low, "ref_high": last.ref_high,
            "range_text": range_text(code, last.ref_low, last.ref_high), "taken_on": last.taken_on.isoformat(),
            "report_id": last.report_id, "direction": tr["direction"],
            "history": [{"taken_on": r.taken_on.isoformat(), "value": r.value, "status": r.status} for r in rows]})
    markers.sort(key=lambda x: (AREAS.index(x["area"]), x["name"]))
    meds = db.scalars(select(Medicine).where(Medicine.profile_id == profile.id)
                      .options(selectinload(Medicine.doses))).all()
    vital = latest_vital(db, profile.id)
    return {"profile": {"name": profile.name, "sex": profile.sex, "age": age_of(profile),
                        "is_sample": profile.is_demo},
            "calculated": calculated(series, profile),
            "generated_on": date.today().isoformat(), "markers": markers,
            "alerts": alerts_for(db, profile),
            "medicines": [medicine_json(x) for x in meds if x.stopped_on is None or x.stopped_on >= date.today()],
            "latest_vitals": vital_json(vital) if vital else None,
            "questions": visit_questions(db, profile), "footer": FOOTER}


def calculated(series: dict, profile: Profile) -> list[dict]:
    """Values MyCareOS works out from the latest results, each marked as calculated, not from the lab.
    eGFR (CKD-EPI 2021) appears only here, in the doctor summary, and only for adults."""
    out = []

    def latest(code):
        rows = series.get(code) or []
        return rows[-1] if rows else None

    cr = latest("creatinine")
    if cr is not None:
        e = egfr_ckd_epi_2021(cr.value, age_of(profile, cr.taken_on), profile.sex)
        if e:
            out.append({**e, "from": f"Creatinine {fmt('creatinine', cr.value)} {cr.unit} on {cr.taken_on}"})
    a1c = latest("hba1c")
    if a1c is not None:
        out.append({**eag(a1c.value), "from": f"HbA1c {fmt('hba1c', a1c.value)} % on {a1c.taken_on}"})
    tc, hdl = latest("total_cholesterol"), latest("hdl")
    if tc is not None and hdl is not None and tc.report_id == hdl.report_id:
        out.append({**non_hdl(tc.value, hdl.value), "from": f"Same report, {tc.taken_on}"})
    return out


INK = colors.HexColor("#1d1530")
MAIN = colors.HexColor("#5b3a8c")
STATUS_COLOURS = {"in_range": "#1a7f4b", "borderline": "#9a5b00", "out_of_range": "#b3261e"}


def render_pdf(summary: dict) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=12 * mm,
                            bottomMargin=12 * mm, title="MyCareOS summary")
    h = ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=15, textColor=INK, spaceAfter=2)
    sub = ParagraphStyle("s", fontName="Helvetica", fontSize=8.5, textColor=INK, leading=11)
    small = ParagraphStyle("x", fontName="Helvetica", fontSize=7.5, textColor=INK, leading=9.5)
    sec = ParagraphStyle("sec", fontName="Helvetica-Bold", fontSize=10, textColor=MAIN, spaceBefore=6, spaceAfter=3)
    p = summary["profile"]
    who = ", ".join(x for x in [p["name"], f"{p['age']} years" if p.get("age") else None,
                                (p.get("sex") or "").capitalize() or None] if x)
    story = [Paragraph("MyCareOS health summary", h),
             Paragraph(f"{escape(who)}. Generated {summary['generated_on']}. Results confirmed by the patient from "
                       "their lab reports.", sub)]
    if p.get("is_sample"):
        story.append(Paragraph("Sample data for a made-up person.", sub))
    markers = summary["markers"]
    max_rows = 30
    if markers:
        story.append(Paragraph("Latest results", sec))
        data = [["Test", "Result", "Usual range", "Status", "Date", "Trend"]]
        for mk in markers[:max_rows]:
            data.append([mk["name"], f"{fmt(mk['code'], mk['value'])} {mk['unit']}", mk["range_text"],
                         STATUS_WORDS.get(mk["status"], ""), mk["taken_on"], mk["direction"]])
        t = Table(data, colWidths=[44 * mm, 28 * mm, 42 * mm, 24 * mm, 22 * mm, 20 * mm], repeatRows=1)
        style = [("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 7.5), ("FONT", (0, 1), (-1, -1), "Helvetica", 7.5),
                 ("TEXTCOLOR", (0, 0), (-1, -1), INK), ("LINEBELOW", (0, 0), (-1, 0), 0.6, MAIN),
                 ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f1f8")]),
                 ("TOPPADDING", (0, 0), (-1, -1), 1.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5)]
        for i, mk in enumerate(markers[:max_rows], start=1):
            style.append(("TEXTCOLOR", (3, i), (3, i), colors.HexColor(STATUS_COLOURS.get(mk["status"], "#1d1530"))))
        t.setStyle(TableStyle(style))
        story.append(t)
        if len(markers) > max_rows:
            story.append(Paragraph(f"{len(markers) - max_rows} more results are on the shared page.", small))
    else:
        story.append(Paragraph("No confirmed results yet.", sub))
    if summary.get("calculated"):
        story.append(Paragraph("Calculated by MyCareOS, not your lab", sec))
        story.append(Paragraph("; ".join(f"{c['name']}: {c['value']:g} {c['unit']} ({c['formula']}; {c['from']})"
                                         for c in summary["calculated"]), small))
    if summary["alerts"]:
        story.append(Paragraph("Alerts", sec))
        for a in summary["alerts"][:6]:
            story.append(Paragraph(f"<b>{a['level'].capitalize()}:</b> {escape(a['title'])}", small))
    if summary["medicines"]:
        story.append(Paragraph("Medicines (as entered by the patient)", sec))
        meds = "; ".join(", ".join(x for x in (m["name"], m["dose"], m["schedule"]) if x) for m in summary["medicines"])
        story.append(Paragraph(escape(meds), small))
    v = summary.get("latest_vitals")
    if v:
        bits = [f"heart rate {v['heart_rate']:g}" if v["heart_rate"] else None,
                f"BP {v['systolic']:g}/{v['diastolic']:g}" if v["systolic"] and v["diastolic"] else None,
                f"SpO2 {v['spo2']:g}%" if v["spo2"] else None,
                f"weight {v['weight_kg']:g} kg" if v["weight_kg"] else None]
        story.append(Paragraph("Latest home reading", sec))
        story.append(Paragraph(f"{v['taken_at'][:10]}: " + ", ".join(b for b in bits if b), small))
    if summary.get("questions"):
        story.append(Paragraph("Questions from the patient", sec))
        story += [Paragraph(f"{i}. {escape(q)}", small) for i, q in enumerate(summary["questions"], start=1)]
    story += [Spacer(1, 6), Paragraph(FOOTER + " Ranges are general adult reference ranges.", small)]
    doc.build(story)
    return buf.getvalue()

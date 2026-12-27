"""The questions a person ticked for their next visit, on the shared page and in the PDF."""

import io
from datetime import timedelta

import pytest
from pypdf import PdfReader
from sqlalchemy import select

from app.models import Medicine, Profile, Visit, VisitQuestion, now
from app.summary import build_summary, render_pdf


@pytest.fixture()
def people(user_a, user_b, db_session):
    """Two accounts with their seeded visits removed, so each test sets up its own."""
    _, (asha, father) = user_a
    _, (other, _) = user_b
    for v in db_session.scalars(select(Visit)):
        db_session.delete(v)
    db_session.commit()
    return asha["id"], father["id"], other["id"]


def visit(db, pid, days, questions, **extra):
    v = Visit(profile_id=pid, title="Clinic", starts_at=now() + timedelta(days=days), **extra)
    v.questions = [VisitQuestion(profile_id=pid, text=t, chosen=c, position=i) for i, (t, c) in enumerate(questions)]
    db.add(v)
    db.commit()
    return v


def summary(db, pid):
    db.expire_all()
    return build_summary(db, db.get(Profile, pid))


def pdf_text(s):
    return " ".join(" ".join(p.extract_text() for p in PdfReader(io.BytesIO(render_pdf(s))).pages).split())


def test_only_chosen_questions_in_order_and_at_most_five(people, db_session):
    pid = people[0]
    v = visit(db_session, pid, 3, [("Second?", True), ("Not this one?", False), ("First?", True)])
    v.questions[0].position, v.questions[2].position = 2, 0
    db_session.commit()
    s = summary(db_session, pid)
    assert s["questions"] == ["First?", "Second?"]
    text = pdf_text(s)
    assert "Questions from the patient 1. First? 2. Second?" in text and "Not this one" not in text
    for i in range(6):
        db_session.add(VisitQuestion(profile_id=pid, visit_id=v.id, text=f"More {i}?", chosen=True, position=10 + i))
    db_session.commit()
    assert summary(db_session, pid)["questions"] == ["First?", "Second?", "More 0?", "More 1?", "More 2?"]


def test_only_the_soonest_upcoming_visit(people, db_session):
    pid = people[0]
    visit(db_session, pid, -1, [("Past?", True)])
    assert summary(db_session, pid)["questions"] == []
    visit(db_session, pid, 20, [("Later?", True)])
    visit(db_session, pid, 2, [("Soon?", True)])
    assert summary(db_session, pid)["questions"] == ["Soon?"]
    # The next visit has nothing ticked: a later visit's questions do not take its place.
    visit(db_session, pid, 1, [("Unticked?", False)])
    s = summary(db_session, pid)
    assert s["questions"] == [] and "Questions from the patient" not in pdf_text(s)


def test_markup_is_shown_as_text_in_the_pdf(people, db_session):
    pid = people[0]
    rude = 'Is <b>5 < 6</b> & <img src="file:///etc/passwd"/> </para> ok?'
    visit(db_session, pid, 2, [(rude, True), ("Two\n  lines?", True)])
    db_session.add(Medicine(profile_id=pid, name="Iron <b>", dose="1 & 2", started_on=now().date()))
    db_session.get(Profile, pid).name = "A <i> & B"
    db_session.commit()
    s = summary(db_session, pid)
    assert s["questions"] == [rude, "Two lines?"]
    text = pdf_text(s)
    assert rude in text and "Iron <b>, 1 & 2" in text and "A <i> & B" in text


def test_nothing_else_from_the_visit_and_nobody_elses(people, client, user_a, db_session):
    pid, father, other = people
    visit(db_session, pid, 2, [("Mine?", True)], clinician="Dr Private", place="Secret place",
          after_notes="Private note")
    visit(db_session, father, 1, [("Father's?", True)])
    visit(db_session, other, 1, [("Someone else's?", True)])
    h, _ = user_a
    token = client.post(f"/profiles/{pid}/shares", headers=h, json={"days": 7, "consent": True}).json()["token"]
    shared = client.get(f"/shared/{token}")
    assert shared.json()["questions"] == ["Mine?"]
    pages = PdfReader(io.BytesIO(client.get(f"/shared/{token}/summary.pdf").content)).pages
    everything = shared.text + " ".join(p.extract_text() for p in pages)
    for private in ("Dr Private", "Secret place", "Private note", "Father's?", "Someone else's?"):
        assert private not in everything

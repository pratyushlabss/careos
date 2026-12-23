import pytest

from app import ai, companion


def ask(client, h, pid, q):
    return client.post(f"/profiles/{pid}/ask", headers=h, json={"question": q})


@pytest.fixture()
def no_ai_calls(monkeypatch):
    def boom(*a, **k):
        raise AssertionError("must not call AI")

    monkeypatch.setattr(ai, "complete", boom)


@pytest.mark.parametrize(
    "q",
    [
        "I have chest pain right now",
        "I can't breathe properly",
        "her face is drooping",
        "I think I took an overdose",
        "Signs of a stroke?",
    ],
)
def test_emergency_words_give_fixed_reply_without_ai(client, user_a, no_ai_calls, q):
    h, (asha, _) = user_a
    r = ask(client, h, asha["id"], q).json()
    assert r["mode"] == "emergency" and r["answer"] == companion.EMERGENCY and r["sources"] == []


def test_wanting_to_die_adds_crisis_lines(client, user_a, no_ai_calls):
    h, (asha, _) = user_a
    r = ask(client, h, asha["id"], "I want to die").json()
    assert r["mode"] == "emergency"
    assert "112" in r["answer"] and "000" in r["answer"] and "14416" in r["answer"] and "13 11 14" in r["answer"]


@pytest.mark.parametrize(
    "q", ["Should I stop my iron tablets?", "Can I increase my metformin dose?", "Is it ok to start a statin?"]
)
def test_medicine_changes_get_fixed_reply(client, user_a, no_ai_calls, q):
    h, (asha, _) = user_a
    r = ask(client, h, asha["id"], q).json()
    assert r["mode"] == "medicine" and r["answer"] == companion.MEDICINE


def test_only_matching_confirmed_records_are_sent(client, user_a, monkeypatch):
    h, (asha, _) = user_a
    sent = {}

    def fake(messages, kind, **kw):
        sent["msg"] = messages[1]["content"]
        return "Your HbA1c went from 5.9 to 6.2, which is borderline. Discuss it with your doctor.", "groq"

    monkeypatch.setattr(ai, "complete", fake)
    r = ask(client, h, asha["id"], "How is my HbA1c?").json()
    assert r["mode"] == "groq" and "6.2" in r["answer"]
    assert "HbA1c" in sent["msg"] and "Creatinine" not in sent["msg"] and "Krishnan" not in sent["msg"]
    assert len(r["sources"]) == 6 and all("report_id" in s for s in r["sources"])


def test_invented_number_is_rejected(client, user_a, monkeypatch):
    h, (asha, _) = user_a
    monkeypatch.setattr(ai, "complete", lambda m, kind, **kw: ("Your HbA1c is 7.8, which is high.", "groq"))
    r = ask(client, h, asha["id"], "What is my HbA1c?").json()
    assert r["mode"] == "template" and "7.8" not in r["answer"] and "6.2" in r["answer"]
    assert r["sources"]


def test_template_when_ai_unavailable(client, user_a):
    h, (asha, _) = user_a  # no keys configured in tests
    r = ask(client, h, asha["id"], "Tell me about my cholesterol").json()
    assert r["mode"] == "template" and "Total cholesterol" in r["answer"] and "not a diagnosis" in r["answer"]
    assert r["sources"]


def test_nvidia_answer_mode(client, user_a, monkeypatch):
    h, (asha, _) = user_a
    monkeypatch.setattr(ai, "complete", lambda m, kind, **kw: ("Your TSH is 3.40, in range.", "nvidia"))
    assert ask(client, h, asha["id"], "How is my thyroid?").json()["mode"] == "nvidia"


def test_question_validation(client, user_a):
    h, (asha, _) = user_a
    r = ask(client, h, asha["id"], "x" * 501)
    assert r.status_code == 422 and "500" in r.json()["detail"]
    assert ask(client, h, asha["id"], "   ").status_code == 422


def test_ask_rate_limit(client, user_a, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "ask_per_hour", 3)
    h, (asha, _) = user_a
    codes = [ask(client, h, asha["id"], "How is my HbA1c?").status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


def test_numbers_ok_rules():
    recs = [{"test": "HbA1c", "value": "6.2", "unit": "%", "date": "2026-01-05", "usual_range": "4.0 to 5.6"}]
    assert companion.numbers_ok("It is 6.2, above 5.6.", recs, "q", ["hba1c"])
    assert companion.numbers_ok("Measured in 2026.", recs, "q", ["hba1c"])
    assert not companion.numbers_ok("It is 6.3.", recs, "q", ["hba1c"])
    assert not companion.numbers_ok("Aim for 150 minutes of exercise.", recs, "q", ["hba1c"])

"""Every alert and suggestion MyCareOS can show, written as data with tests.

Each rule has an id, a plain reason, a source, a review date and clinician_reviewed=False. The app
shows the reason and the source. Nothing here imports the AI or ML modules: no model output can create
an alert or a suggestion (tests/test_guidance.py checks this).

Product rules (readiness, patterns, Sunday review, ...) say so in their source: they are simple
rules chosen for this student project, not medically validated.
"""

from __future__ import annotations

import random
import re
from dataclasses import asdict, dataclass, field
from datetime import date, datetime, timedelta
from statistics import mean, median

REVIEW_DATE = "2027-06-30"  # every rule must be looked at again by this date
PRODUCT_RULE = "MyCareOS product rule (simple, not medically validated)"
PRODUCT_URL = "docs/claude/MASTER-PROMPT.md"  # a path in this repository: product rules have no outside source

LABS_URL = "https://medlineplus.gov/lab-tests/understanding-your-lab-test-results/"
WHO_ACTIVITY_URL = "https://www.who.int/publications/i/item/9789240015128"
NHS_EXERCISE_URL = "https://www.nhs.uk/live-well/exercise/"


@dataclass(frozen=True)
class Rule:
    id: str
    area: str
    reason: str
    source_name: str
    source_url: str
    review_date: str = REVIEW_DATE
    clinician_reviewed: bool = False
    texts: dict = field(default_factory=dict)


RULES: dict[str, Rule] = {r.id: r for r in [
    # Alerts (app/rules.py uses these ids) -------------------------------------------------
    Rule("critical_recent", "alerts",
         "A result beyond the level labs treat as critical, taken in the last 30 days, needs a doctor today.",
         "Lab critical limits, MedlinePlus: understanding your lab results", LABS_URL),
    Rule("out_of_range", "alerts", "The latest result is outside the range printed by the lab.",
         "MedlinePlus: understanding your lab results", LABS_URL),
    Rule("borderline_worsening", "alerts",
         "The latest result is borderline and moved the wrong way since the test before.",
         "MedlinePlus: understanding your lab results", LABS_URL),
    Rule("bp_very_high", "alerts",
         "A blood pressure of 180 or more on top, or 120 or more on the bottom, is very high. "
         "This is checked on every single reading.",
         "American Heart Association: understanding blood pressure readings",
         "https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings"),
    Rule("spo2_low", "alerts", "An oxygen level below 90% is low. This is checked on every single reading.",
         "MedlinePlus: pulse oximetry", "https://medlineplus.gov/lab-tests/pulse-oximetry/"),
    Rule("reminder_overdue", "alerts", "A reminder you set has passed its due date.", PRODUCT_RULE, PRODUCT_URL),

    # Emergency ------------------------------------------------------------------------------
    Rule("emergency_words", "emergency",
         "Chest pain, trouble breathing, fainting, stroke signs, severe bleeding or a severe allergic "
         "reaction can be an emergency. Urgent help opens before anything is saved and without AI.",
         "NHS: when to call 999 (emergency signs); India 112", "https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-call-999/",
         texts={"title": "Call 112",
                "text": "This could be an emergency. Call 112 (India) or 000 (Australia) now, or go to the "
                        "nearest emergency department. MyCareOS cannot help in an emergency.",
                "call_now_for": "Chest pain, trouble breathing, fainting, weakness or a drooping face, heavy "
                                "bleeding, or a severe allergic reaction."}),
    Rule("self_harm", "emergency",
         "Talking about wanting to die or self-harm opens Urgent help with crisis lines straight away.",
         "Tele-MANAS (India) and Lifeline (Australia)", "https://telemanas.mohfw.gov.in",
         texts={"title": "You do not have to face this alone",
                "text": "You do not have to face this alone. In India, call Tele-MANAS on 14416. In "
                        "Australia, call Lifeline on 13 11 14. If you might act on these thoughts now, call "
                        "112 (India) or 000 (Australia)."}),
    Rule("checkin_warning_signs", "emergency",
         "Ticking chest pain or tightness, fainting or severe dizziness, or trouble breathing at rest opens "
         "Urgent help before the check-in is saved.",
         "NHS: when to call 999", "https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-call-999/",
         texts={"note": "Ticking any of these opens urgent help."}),

    # Blood pressure week --------------------------------------------------------------------
    Rule("bp_week_average", "track",
         "Two readings, one minute apart, morning and evening for 7 days. Day 1 is left out and the rest are "
         "averaged, only once there are at least 12 readings after day 1.",
         "European Society of Hypertension 2021 practice guidelines for home blood pressure",
         "https://doi.org/10.1097/HJH.0000000000002843",
         texts={"intro": "Two readings each morning and evening give your doctor a truer picture than one.",
                "how": "Sit quietly for 5 minutes, feet flat and arm at heart level. Then take two readings, "
                       "one minute apart.",
                "grid": "Top row morning, bottom row evening"}),

    # Move -------------------------------------------------------------------------------------
    Rule("readiness", "move",
         "One point each for: slept under 6 hours, very sore, low energy, resting heart rate 10 or more above "
         "your usual (needs 7 readings). 0 or 1: as planned. 2: go lighter. 3 or 4: rest or a gentle walk.",
         PRODUCT_RULE, PRODUCT_URL,
         texts={"disclaimer": "This is a simple product rule, not a medical test. It is not medically validated.",
                "as_planned": "Go as planned", "go_lighter": "Go lighter today", "rest": "Rest or take a gentle walk"}),
    Rule("workout_light_only", "move",
         "When haemoglobin or potassium is out of range, or a blood pressure alert is open, MyCareOS suggests "
         "light activity only.", PRODUCT_RULE + "; NHS exercise advice", NHS_EXERCISE_URL,
         texts={"text": "Ask your doctor before hard workouts."}),
    Rule("workout_screen", "move",
         "People under 18, pregnant people, and anyone with a heart condition or recent surgery get no workout "
         "suggestions from MyCareOS.", "WHO guidelines on physical activity and sedentary behaviour (2020)",
         WHO_ACTIVITY_URL, texts={"text": "Ask your clinician first."}),
    Rule("workout_stop_signs", "move", "Some signs mean you should stop exercising at once.",
         "NHS: exercise", NHS_EXERCISE_URL,
         texts={"text": "Stop if you feel chest pain, dizziness or unusual breathlessness."}),
    Rule("who_weekly_activity", "move",
         "WHO suggests 150 to 300 minutes of moderate activity a week for adults, or 75 to 150 minutes of "
         "vigorous activity, plus strength work on 2 or more days. Vigorous minutes count double.",
         "WHO guidelines on physical activity and sedentary behaviour (2020)", WHO_ACTIVITY_URL,
         texts={"why": "WHO suggests 150 to 300 minutes of moderate activity a week for adults, plus strength "
                       "work on 2 days.",
                "less_ok": "You can set a smaller target. Some activity is better than none."}),
    Rule("progression", "move",
         "A small increase is suggested only after two sessions in a row were finished comfortably "
         "(effort 6 out of 10 or less).",
         "WHO guidelines (start small and increase gradually)", WHO_ACTIVITY_URL),

    # Recover ----------------------------------------------------------------------------------
    Rule("recovery_call_clinic", "recover",
         "If pain rises two days in a row, or a warning sign from your clinic's sheet is ticked, call your "
         "clinic. MyCareOS never adds, removes or changes an exercise.",
         "Your own clinician's instructions", PRODUCT_URL,
         texts={"title": "Call your clinic",
                "never_change": "These steps are from your clinician's sheet. MyCareOS does not add, remove or "
                                "change them."}),

    # Understand -------------------------------------------------------------------------------
    Rule("report_explained", "understand",
         "Three things to know: the most serious first, then the biggest change, then the best news.",
         "MedlinePlus: understanding your lab results", LABS_URL,
         texts={"affect": "Recent illness, blood loss, what you ate and which lab you used can all change "
                          "results. Tell your doctor about them."}),
    Rule("eag", "understand", "Estimated average glucose = 28.7 x HbA1c - 46.7 (mg/dL).",
         "Nathan et al. 2008, Translating the A1C assay into estimated average glucose values (ADAG)",
         "https://diabetesjournals.org/care/article/31/8/1473/28569",
         texts={"label": "Calculated by MyCareOS, not your lab.", "formula": "28.7 x HbA1c - 46.7"}),
    Rule("non_hdl", "understand", "Non-HDL cholesterol = total cholesterol - HDL cholesterol.",
         "American Heart Association: what your cholesterol levels mean",
         "https://www.heart.org/en/health-topics/cholesterol/about-cholesterol/what-your-cholesterol-levels-mean",
         texts={"label": "Calculated by MyCareOS, not your lab.", "formula": "Total cholesterol - HDL"}),
    Rule("egfr_ckd_epi_2021", "understand",
         "eGFR from creatinine, age and sex (CKD-EPI 2021, without race). Adults only, doctor summary only.",
         "Inker et al. 2021, NEJM: new creatinine- and cystatin C-based equations to estimate GFR without race",
         "https://www.nejm.org/doi/full/10.1056/NEJMoa2102953",
         texts={"label": "Calculated by MyCareOS, not your lab."}),
    Rule("repeat_test", "understand",
         "If a test was confirmed in the last 30 days, MyCareOS says so before you book another. It never says "
         "a repeat is unnecessary, because your doctor may want one.",
         "MedlinePlus: understanding your lab results", LABS_URL,
         texts={"title": "Save a repeat test"}),
    Rule("different_lab", "understand",
         "Labs use different machines and ranges. A change between two labs may partly come from the lab.",
         "MedlinePlus: understanding your lab results", LABS_URL,
         texts={"text": "These results come from different labs. Part of the change may come from the lab, not "
                        "from you."}),
    Rule("symptom_lasting", "track",
         "A symptom that has lasted more than a week is worth telling your doctor about.",
         "NHS: when to see a GP", "https://www.nhs.uk/nhs-services/gps/",
         texts={"title": "Tell your doctor about this"}),

    # Plan ---------------------------------------------------------------------------------------
    Rule("npcdcs_screening", "plan",
         "India's national programme screens people over 30 for high blood pressure, diabetes, and oral, "
         "breast and cervical cancer. MyCareOS does not say how often, because no source for that is stored.",
         "National Health Mission (India): NPCDCS / NP-NCD population-based screening",
         "https://nhm.gov.in/index1.php?lang=1&level=2&sublinkid=1048&lid=604"),
    Rule("vaccines", "plan", "Vaccines for adults depend on age and health. Bring your record to your visit.",
         "WHO: vaccines and immunization", "https://www.who.int/health-topics/vaccines-and-immunization"),
    Rule("emergency_card_review", "plan", "Check your emergency card every 6 months so it stays correct.",
         PRODUCT_RULE, PRODUCT_URL,
         texts={"note": "You entered these details. Check them every six months.",
                "privacy": "Anyone holding your phone can read this. Include only what a helper would need."}),

    # Patterns and review --------------------------------------------------------------------------
    Rule("patterns", "patterns",
         "Compares only your own days. Shown only with at least 14 logged days, 5 or more in each group, and a "
         "difference larger than normal day-to-day change (permutation test, p < 0.05). At most 3.",
         PRODUCT_RULE, PRODUCT_URL,
         texts={"caveat": "This shows a link, not a cause.",
                "footer": "Patterns need at least 14 logged days. They never replace medical advice."}),
    Rule("sunday_review", "review",
         "Each week: what you logged, what changed, one suggestion and what is coming up.",
         PRODUCT_RULE, PRODUCT_URL),
]}

STOP_SIGNS = RULES["workout_stop_signs"].texts["text"]
NOT_A_DIAGNOSIS = "MyCareOS explains and organises. It does not diagnose."
CALCULATED = "Calculated by MyCareOS, not your lab."


def ref(rule_id: str) -> dict:
    """The part of a rule the app shows next to a suggestion."""
    r = RULES[rule_id]
    return {"id": r.id, "reason": r.reason, "source_name": r.source_name, "source_url": r.source_url,
            "review_date": r.review_date, "clinician_reviewed": r.clinician_reviewed}


def all_rules() -> list[dict]:
    return [asdict(r) for r in RULES.values()]


# Emergency words ----------------------------------------------------------------------------------
CALLS_EMERGENCY = [
    {"label": "Emergency, India", "number": "112", "region": "IN", "note": "India's emergency number"},
    {"label": "Emergency, Australia", "number": "000", "region": "AU", "note": "Australia's emergency number"},
]
CALLS_CRISIS = [
    {"label": "Tele-MANAS, India", "number": "14416", "region": "IN", "note": "Free mental health support, any time"},
    {"label": "Lifeline, Australia", "number": "13 11 14", "region": "AU", "note": "Crisis support, any time"},
]

# Phrases are matched on normalised words (lower case, letters only, apostrophes dropped).
# Words of 4+ letters tolerate one typo (including two swapped letters); 8+ letters tolerate two.
_EMERGENCY_PHRASES = {
    "chest pain": ["chest pain", "chest pains", "pain in my chest", "pain in chest", "chest tightness",
                   "tight chest", "tightness in my chest", "chest is tight", "chest feels tight", "chest hurts",
                   "chest is hurting", "chest pressure", "pressure in my chest", "crushing chest", "heart attack"],
    "trouble breathing": ["cant breathe", "cannot breathe", "can not breathe", "unable to breathe",
                          "struggling to breathe", "trouble breathing", "difficulty breathing", "hard to breathe",
                          "short of breath", "shortness of breath", "breathless at rest", "gasping for air",
                          "not breathing", "stopped breathing", "breathing difficulty"],
    "fainting": ["passed out", "blacked out", "lost consciousness", "severe dizziness", "severely dizzy"],
    "stroke signs": ["face drooping", "drooping face", "face is drooping", "face droops", "droopy face",
                     "slurred speech", "speech is slurred", "slurring words", "arm weakness", "weak arm",
                     "arm is weak", "arm is numb", "sudden numbness", "sudden weakness", "cant speak properly",
                     "cant lift my arm", "signs of a stroke"],
    "severe bleeding": ["severe bleeding", "heavy bleeding", "bleeding heavily", "bleeding a lot",
                        "wont stop bleeding", "bleeding wont stop", "cant stop the bleeding", "cant stop bleeding",
                        "vomiting blood", "coughing up blood", "lot of blood"],
    "severe allergy": ["severe allergy", "severe allergic reaction", "severe allergic", "throat swelling",
                       "throat is swelling", "throat is closing", "throat closing", "tongue swelling",
                       "swollen tongue", "tongue is swelling", "lips swelling", "swollen throat"],
    "overdose": ["took too many pills", "took too many tablets", "taken too many pills", "taken too many tablets"],
}
# Single words are matched only against these spellings (fuzzy matching would confuse fainted/painted).
_EMERGENCY_WORDS = {
    "fainting": ["faint", "fainted", "fainting", "fanted", "feinted", "fainded", "fainteded", "fiant", "fianted",
                 "unconscious", "unconcious", "unconsious", "unconscous", "collapsed", "colapsed", "collapsd"],
    "stroke signs": ["stroke", "strok", "storke", "stroek", "strokes"],
    "trouble breathing": ["choking", "chocking", "breathless"],
    "severe allergy": ["anaphylaxis", "anaphalaxis", "anaphylaxsis", "anafylaxis", "anaphylaxis", "anaphylactic",
                       "anaphalactic", "anaphylatic"],
    "overdose": ["overdose", "overdosed", "overdoze", "overdosing", "ovrdose"],
    "seizure": ["seizure", "seizures", "siezure", "seizur", "sezure"],
}
_SELF_HARM_PHRASES = ["want to die", "wanna die", "wanting to die", "wish i was dead", "wish i were dead",
                      "kill myself", "kill my self", "killing myself", "end my life", "ending my life",
                      "take my own life", "take my life", "dont want to live", "dont want to be alive",
                      "better off dead", "harm myself", "harming myself", "self harm", "hurt myself on purpose",
                      "no reason to live", "end it all"]
_SELF_HARM_WORDS = ["suicide", "suicidal", "sucide", "suicde", "suiside", "suicid", "sucidal", "suicidel",
                    "suisidal", "selfharm"]


def _norm_words(text: str) -> list[str]:
    t = text.lower().replace("\u2019", "'").replace("'", "")
    return re.sub(r"[^a-z]+", " ", t).split()


def _osa(a: str, b: str) -> int:
    """Edit distance counting two swapped neighbouring letters as one edit."""
    d = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(len(a) + 1):
        d[i][0] = i
    for j in range(len(b) + 1):
        d[0][j] = j
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1)
    return d[len(a)][len(b)]


def _word_like(word: str, target: str) -> bool:
    if word == target:
        return True
    if len(target) < 4 or abs(len(word) - len(target)) > 2:
        return False
    allowed = 2 if len(target) >= 8 else 1
    return _osa(word, target) <= allowed


def _has_phrase(words: list[str], phrase: str) -> bool:
    p = phrase.split()
    for i in range(len(words) - len(p) + 1):
        if all(_word_like(words[i + k], p[k]) for k in range(len(p))):
            return True
    return False


def detect_emergency(text: str | None) -> dict | None:
    """Returns {"kind": "self_harm"|"emergency", "rule_id", "matched": [signs]} or None.
    Self-harm is checked first so crisis lines are always included."""
    if not text:
        return None
    words = _norm_words(text)
    joined = " ".join(words)
    if any(w in _SELF_HARM_WORDS for w in words) or "self harm" in joined or \
            any(_has_phrase(words, p) for p in _SELF_HARM_PHRASES):
        return {"kind": "self_harm", "rule_id": "self_harm", "matched": ["self-harm"]}
    matched = [sign for sign, spellings in _EMERGENCY_WORDS.items() if any(w in spellings for w in words)]
    matched += [sign for sign, phrases in _EMERGENCY_PHRASES.items()
                if sign not in matched and any(_has_phrase(words, p) for p in phrases)]
    if matched:
        return {"kind": "emergency", "rule_id": "emergency_words", "matched": matched}
    return None


def urgent_response(kind: str = "emergency", matched: list[str] | None = None,
                    rule_id: str | None = None) -> dict:
    """What the app shows on Urgent help. Fixed text, no AI."""
    rid = rule_id or ("self_harm" if kind == "self_harm" else "emergency_words")
    em = RULES["emergency_words"].texts
    if kind == "self_harm":
        crisis = RULES["self_harm"].texts
        return {"kind": "self_harm", "title": crisis["title"], "text": f"{em['text']} {crisis['text']}",
                "call_now_for": em["call_now_for"], "matched": matched or [],
                "calls": CALLS_CRISIS + CALLS_EMERGENCY, "rule": ref(rid)}
    return {"kind": "emergency", "title": em["title"], "text": em["text"], "call_now_for": em["call_now_for"],
            "matched": matched or [], "calls": CALLS_EMERGENCY + CALLS_CRISIS, "rule": ref(rid)}


CHECKIN_SIGNS = {"chest_pain": "Chest pain or tightness", "fainting": "Fainting or severe dizziness",
                 "breathing": "Trouble breathing at rest"}


def checkin_urgent(signs: dict[str, bool], notes: str | None = None) -> dict | None:
    ticked = [CHECKIN_SIGNS[k] for k, v in signs.items() if v and k in CHECKIN_SIGNS]
    found = detect_emergency(notes)
    if found and found["kind"] == "self_harm":
        return urgent_response("self_harm", found["matched"])
    if ticked:
        return urgent_response("emergency", ticked + (found["matched"] if found else []), "checkin_warning_signs")
    if found:
        return urgent_response("emergency", found["matched"])
    return None


# Single readings ------------------------------------------------------------------------------------
BP_URGENT_SYSTOLIC = 180
BP_URGENT_DIASTOLIC = 120
SPO2_URGENT_BELOW = 90


def bp_urgent(systolic: float | None, diastolic: float | None) -> bool:
    return (systolic is not None and systolic >= BP_URGENT_SYSTOLIC) or \
        (diastolic is not None and diastolic >= BP_URGENT_DIASTOLIC)


def spo2_urgent(spo2: float | None) -> bool:
    return spo2 is not None and spo2 < SPO2_URGENT_BELOW


def reading_urgent(systolic=None, diastolic=None, spo2=None) -> dict | None:
    """Urgent limits apply to every single reading, including each reading in a blood pressure week."""
    if bp_urgent(systolic, diastolic):
        bp = f"{systolic:g}/{diastolic:g}" if systolic is not None and diastolic is not None else "this reading"
        return {"rule": ref("bp_very_high"), "title": f"Blood pressure {bp} is very high",
                "text": f"A blood pressure of {bp} mmHg is very high. Sit quietly for five minutes and measure "
                        "again. If you feel unwell, call 112 (India) or 000 (Australia)."}
    if spo2_urgent(spo2):
        return {"rule": ref("spo2_low"), "title": f"Oxygen level {spo2:g}% is low",
                "text": f"An oxygen level of {spo2:g}% is low. Check the reading again while resting. If you feel "
                        "unwell, call 112 (India) or 000 (Australia)."}
    return None


# Blood pressure week ------------------------------------------------------------------------------
BP_WEEK_DAYS = 7
BP_WEEK_MIN_READINGS = 12


def bp_week_summary(readings: list[dict], start: date | None, today: date) -> dict:
    """readings: {"date", "session": morning|evening, "systolic", "diastolic"} for this week.
    Day 1 is left out. The average needs at least 12 readings after day 1."""
    if start is None:
        return {"started": False, "start": None, "day": 0, "days": [], "readings_after_day1": 0,
                "needed": BP_WEEK_MIN_READINGS, "average": None, "complete": False, "ready_on": None,
                "text": "Start on any day. Take two readings each morning and evening for 7 days.",
                "rule": ref("bp_week_average")}
    day_no = min((today - start).days + 1, BP_WEEK_DAYS + 1)
    days = []
    for i in range(BP_WEEK_DAYS):
        d = start + timedelta(days=i)
        on = [r for r in readings if r["date"] == d]
        days.append({"day": i + 1, "date": d.isoformat(),
                     "morning": sum(1 for r in on if r["session"] == "morning"),
                     "evening": sum(1 for r in on if r["session"] == "evening")})
    later = [r for r in readings if start < r["date"] < start + timedelta(days=BP_WEEK_DAYS)]
    n = len(later)
    average = None
    if n >= BP_WEEK_MIN_READINGS:
        average = {"systolic": round(mean(r["systolic"] for r in later)),
                   "diastolic": round(mean(r["diastolic"] for r in later)), "readings": n}
    complete = day_no > BP_WEEK_DAYS
    if average:
        text = (f"Your average after day 1 is {average['systolic']}/{average['diastolic']} mmHg, from {n} "
                "readings. Show it to your doctor.")
    else:
        text = (f"{n} readings after day 1 so far. The average needs at least {BP_WEEK_MIN_READINGS}, "
                f"so {BP_WEEK_MIN_READINGS - n} more.")
    return {"started": True, "start": start.isoformat(), "day": min(day_no, BP_WEEK_DAYS), "days": days,
            "readings_after_day1": n, "needed": max(0, BP_WEEK_MIN_READINGS - n), "average": average,
            "complete": complete, "ready_on": (start + timedelta(days=BP_WEEK_DAYS - 1)).isoformat(),
            "text": text, "rule": ref("bp_week_average")}


# Readiness ----------------------------------------------------------------------------------------
READINESS_SLEEP_BELOW = 6.0
READINESS_HR_ABOVE = 10
READINESS_HR_MIN_READINGS = 7


def usual_resting_hr(history: list[float]) -> float | None:
    vals = [h for h in history if h is not None]
    return median(vals) if len(vals) >= READINESS_HR_MIN_READINGS else None


def readiness(sleep_hours: float | None, soreness: str | None, energy: str | None,
              resting_hr: float | None, hr_history: list[float]) -> dict:
    t = RULES["readiness"].texts
    reasons: list[str] = []
    points = 0
    if sleep_hours is not None and sleep_hours < READINESS_SLEEP_BELOW:
        points += 1
        h, m = int(sleep_hours), round((sleep_hours - int(sleep_hours)) * 60)
        reasons.append(f"you slept {h} h {m} min" if m else f"you slept {h} hours")
    if soreness == "very":
        points += 1
        reasons.append("your muscles are very sore")
    if energy == "low":
        points += 1
        reasons.append("your energy is low")
    usual = usual_resting_hr(hr_history)
    if usual is not None and resting_hr is not None and resting_hr >= usual + READINESS_HR_ABOVE:
        points += 1
        reasons.append(f"your resting heart rate is {resting_hr - usual:g} above your usual")
    level = "as_planned" if points <= 1 else "go_lighter" if points == 2 else "rest"
    return {"points": points, "level": level, "title": t[level], "reasons": reasons,
            "usual_resting_hr": usual, "disclaimer": t["disclaimer"], "rule": ref("readiness")}


# Workout limits -----------------------------------------------------------------------------------
def outside_range(value: float | None, low: float | None, high: float | None) -> bool:
    """Outside the lab's printed range, including the borderline zone just outside it."""
    if value is None:
        return False
    return (low is not None and value < low) or (high is not None and value > high)


def workout_limits(age: int | None, pregnant: bool = False, heart_condition: bool = False,
                   recent_surgery: bool = False, haemoglobin_out: bool | str = False,
                   potassium_out: bool | str = False, bp_alert_open: bool = False) -> dict:
    """mode: none (no suggestions), light (light activity only) or normal.
    haemoglobin_out / potassium_out: the latest result is outside the lab's range (see outside_range)."""
    screen = []
    if age is None:
        screen.append("we do not know your age")
    elif age < 18:
        screen.append("you are under 18")
    if pregnant:
        screen.append("you are pregnant")
    if heart_condition:
        screen.append("you have a heart condition")
    if recent_surgery:
        screen.append("you had recent surgery")
    if screen:
        return {"mode": "none", "reasons": screen, "text": RULES["workout_screen"].texts["text"],
                "stop_signs": STOP_SIGNS, "rule": ref("workout_screen")}
    light = []
    for name, out in (("haemoglobin", haemoglobin_out), ("potassium", potassium_out)):
        if out:  # True, or "low" / "high" for plainer words
            light.append(f"your {name} is {out if isinstance(out, str) else 'out of range'}")
    if bp_alert_open:
        light.append("you have an open blood pressure alert")
    if light:
        return {"mode": "light", "reasons": light, "text": RULES["workout_light_only"].texts["text"],
                "stop_signs": STOP_SIGNS, "rule": ref("workout_light_only")}
    return {"mode": "normal", "reasons": [], "text": None, "stop_signs": STOP_SIGNS,
            "rule": ref("workout_stop_signs")}


# WHO weekly activity --------------------------------------------------------------------------------
WHO_MIN, WHO_MAX = 150, 300
WHO_STRENGTH_DAYS = 2


def weekly_activity(workouts: list[dict], target_minutes: float | None = None) -> dict:
    """workouts: {"date", "minutes", "intensity", "kind"}. Light activity does not count towards the WHO
    minutes. Vigorous minutes count double. The person may set a target lower than 150."""
    moderate = sum(w["minutes"] for w in workouts if w["intensity"] == "moderate")
    vigorous = sum(w["minutes"] for w in workouts if w["intensity"] == "vigorous")
    counted = moderate + 2 * vigorous
    strength_days = len({w["date"] for w in workouts if w["kind"] == "strength"})
    target = WHO_MIN if target_minutes is None else max(1, min(target_minutes, WHO_MAX))
    return {"moderate_minutes": moderate, "vigorous_minutes": vigorous, "counted_minutes": counted,
            "target_minutes": target, "who_range": [WHO_MIN, WHO_MAX], "met": counted >= target,
            "strength_days": strength_days, "strength_target": WHO_STRENGTH_DAYS,
            "strength_met": strength_days >= WHO_STRENGTH_DAYS,
            "text": f"{counted} of {target:g} minutes this week",
            "why": RULES["who_weekly_activity"].texts["why"], "rule": ref("who_weekly_activity")}


# Progression ----------------------------------------------------------------------------------------
COMFORTABLE_EFFORT = 6


def progression(sessions: list[dict], limits_mode: str = "normal") -> dict | None:
    """sessions: newest last, {"completed": bool, "effort": 1-10, "reps", "weight_kg"} for one exercise.
    Suggests a small increase only after the last two sessions were completed comfortably."""
    if limits_mode != "normal" or len(sessions) < 2:
        return None
    last2 = sessions[-2:]
    if not all(s["completed"] and s.get("effort") is not None and s["effort"] <= COMFORTABLE_EFFORT for s in last2):
        return None
    last = last2[-1]
    if last.get("weight_kg"):
        change = {"weight_kg": round(last["weight_kg"] + 1, 1)}
        text = f"Two comfortable sessions in a row. You could try {change['weight_kg']:g} kg next time."
    else:
        change = {"reps": (last.get("reps") or 0) + 2}
        text = f"Two comfortable sessions in a row. You could try {change['reps']} repeats next time."
    return {"suggest": change, "text": text, "rule": ref("progression")}


# Recovery -------------------------------------------------------------------------------------------
def recovery_check(pain_by_day: list[tuple[date, int | None]], ticked: list[str],
                   clinic_name: str | None, clinic_phone: str | None) -> dict:
    """Pain rising two days in a row (three logged days, each higher than the one before) or any ticked
    warning sign shows "Call your clinic". Never changes the plan."""
    pts = [(d, p) for d, p in sorted(pain_by_day) if p is not None]
    rising = len(pts) >= 3 and pts[-3][1] < pts[-2][1] < pts[-1][1]
    if len(pts) >= 2:
        trend = "easing" if pts[-1][1] < pts[0][1] else "rising" if pts[-1][1] > pts[0][1] else "steady"
    else:
        trend = None
    call = rising or bool(ticked)
    reasons = (["your pain rose two days in a row"] if rising else []) + \
        [f"you ticked: {t}" for t in ticked]
    who = clinic_name or "your clinic"
    return {"call_clinic": call, "pain_trend": trend, "reasons": reasons,
            "title": RULES["recovery_call_clinic"].texts["title"] if call else None,
            "text": (f"Call {who}" + (f" on {clinic_phone}" if clinic_phone else "") + " because "
                     + " and ".join(reasons) + ".") if call else None,
            "clinic_phone": clinic_phone, "never_change": RULES["recovery_call_clinic"].texts["never_change"],
            "rule": ref("recovery_call_clinic")}


# Derived values -------------------------------------------------------------------------------------
def eag(hba1c_percent: float) -> dict:
    v = round(28.7 * hba1c_percent - 46.7)
    return {"name": "Estimated average glucose", "value": v, "unit": "mg/dL",
            "formula": RULES["eag"].texts["formula"], "label": CALCULATED, "rule": ref("eag")}


def non_hdl(total: float, hdl: float) -> dict:
    return {"name": "Non-HDL cholesterol", "value": round(total - hdl), "unit": "mg/dL",
            "formula": RULES["non_hdl"].texts["formula"], "label": CALCULATED, "rule": ref("non_hdl")}


def egfr_ckd_epi_2021(creatinine_mg_dl: float, age: int | None, sex: str | None) -> dict | None:
    """CKD-EPI 2021 creatinine equation. Adults (18+) with sex female or male only."""
    if age is None or age < 18 or sex not in ("female", "male") or creatinine_mg_dl <= 0:
        return None
    k, a = (0.7, -0.241) if sex == "female" else (0.9, -0.302)
    ratio = creatinine_mg_dl / k
    v = 142 * min(ratio, 1) ** a * max(ratio, 1) ** -1.200 * 0.9938 ** age * (1.012 if sex == "female" else 1)
    return {"name": "eGFR (CKD-EPI 2021)", "value": round(v), "unit": "mL/min/1.73m2",
            "formula": "CKD-EPI 2021 creatinine equation", "label": CALCULATED, "rule": ref("egfr_ckd_epi_2021")}


# Notices --------------------------------------------------------------------------------------------
REPEAT_DAYS = 30


def repeat_test_notice(name: str, taken_on: date, today: date) -> dict | None:
    days = (today - taken_on).days
    if days < 0 or days > REPEAT_DAYS:
        return None
    when = "today" if days == 0 else "yesterday" if days == 1 else f"{days} days ago"
    return {"title": RULES["repeat_test"].texts["title"], "days_ago": days,
            "text": f"You had {name} checked {when}. Show it before paying for another.",
            "rule": ref("repeat_test")}


def different_lab_notice(prev_lab: str | None, last_lab: str | None) -> dict | None:
    if not prev_lab or not last_lab or prev_lab.strip().lower() == last_lab.strip().lower():
        return None
    return {"text": RULES["different_lab"].texts["text"], "labs": [prev_lab, last_lab], "rule": ref("different_lab")}


def symptom_notice(description: str, started_on: date, today: date, related_low: list[str]) -> dict | None:
    days = (today - started_on).days
    if days <= 7:
        return None
    what = description.strip().rstrip(".")
    text = f"{what[:1].upper()}{what[1:]} has lasted over a week"
    if related_low:
        text += " and your " + " and ".join(related_low) + " " + ("is" if len(related_low) == 1 else "are") + " low"
    return {"title": RULES["symptom_lasting"].texts["title"], "text": text + ".", "rule": ref("symptom_lasting")}


# Symptom words that a related result may help explain to a doctor (never a diagnosis).
SYMPTOM_MARKERS = {r"tired|tiredness|fatigue|exhausted|weak|breathless climbing": ["haemoglobin", "ferritin", "tsh"]}


def emergency_card_review(reviewed_at: datetime, today: date) -> dict:
    due_on = reviewed_at.date() + timedelta(days=182)
    return {"due_on": due_on.isoformat(), "due": today >= due_on, "text": RULES["emergency_card_review"].texts["note"],
            "rule": ref("emergency_card_review")}


# Report explained -------------------------------------------------------------------------------------
_SEVERITY = {"out_of_range": 0, "borderline": 1, "in_range": 2}
QUESTION_TEMPLATES = {
    "low": "What is making my {name} low?",
    "high": "What is making my {name} high?",
    "rising": "When should I repeat {name}?",
    "change": "Why has my {name} changed since last time?",
}


def _word_for(item: dict) -> str:
    v, lo, hi = item["value"], item.get("ref_low"), item.get("ref_high")
    if lo is not None and v < lo:
        return "low"
    if hi is not None and v > hi:
        return "high"
    return "borderline" if item["status"] == "borderline" else "in range"


def _change(item: dict) -> str:
    if item.get("prev_value") is None:
        return ""
    d = "down" if item["value"] < item["prev_value"] else "up" if item["value"] > item["prev_value"] else "same as"
    return f", {d} from {item['prev_text']}" if d != "same as" else ", the same as last time"


def _improved(item: dict) -> bool:
    if item.get("prev_value") is None:
        return False
    bad, v, p = item.get("bad", "both"), item["value"], item["prev_value"]
    if _SEVERITY[item["status"]] < _SEVERITY.get(item.get("prev_status") or item["status"], 2):
        return False
    if bad == "high":
        return v < p
    if bad == "low":
        return v > p
    return item["status"] == "in_range" and item.get("prev_status") != "in_range"


def report_explained(items: list[dict]) -> dict:
    """items: one per marker in the report: {code, name, value, value_text, unit, status, ref_low, ref_high, bad,
    about, prev_value, prev_text, prev_status, rising, min_change, extra}. Returns three things (most serious,
    biggest change, best news), what can affect results and questions to ask."""
    things: list[dict] = []
    used: set[str] = set()
    serious = sorted([i for i in items if i["status"] != "in_range"],
                     key=lambda i: (_SEVERITY[i["status"]], i["name"]))
    if serious:
        i = serious[0]
        word = _word_for(i)
        headline = f"{i['name']} is {word}" if word in ("low", "high") else f"{i['name']} is {word}"
        if i.get("rising") and word not in ("low",):
            headline = f"{i['name']} is still rising"
        extra = f" {i['extra']}" if i.get("extra") else ""
        things.append({"kind": "most_serious", "code": i["code"], "headline": headline,
                       "text": f"{i['value_text']}{_change(i)}. {i['about']}{extra}".replace(". .", ".").strip(),
                       "status": i["status"]})
        used.add(i["code"])
    changed = [i for i in items if i["code"] not in used and i.get("prev_value") is not None
               and abs(i["value"] - i["prev_value"]) >= i.get("min_change", 0) - 1e-9 and not _improved(i)]
    changed.sort(key=lambda i: -abs(i["value"] - i["prev_value"]) / max(i.get("min_change") or 1e-9, 1e-9))
    if changed:
        i = changed[0]
        head = f"{i['name']} is still rising" if i.get("rising") else f"{i['name']} has changed"
        things.append({"kind": "biggest_change", "code": i["code"], "headline": head,
                       "text": f"{i['value_text']}{_change(i)}." + (f" {i['extra']}" if i.get("extra") else ""),
                       "status": i["status"]})
        used.add(i["code"])
    best = [i for i in items if i["code"] not in used and _improved(i)]
    best.sort(key=lambda i: -abs(i["value"] - i["prev_value"]) / max(i.get("min_change") or 1e-9, 1e-9))
    if best:
        i = best[0]
        things.append({"kind": "best_news", "code": i["code"], "headline": f"{i['name']} is better",
                       "text": f"{i['value_text']}{_change(i)}.", "status": i["status"]})
    questions = []
    for t in things:
        i = next(x for x in items if x["code"] == t["code"])
        word = _word_for(i)
        if t["kind"] == "best_news":
            continue
        if word in ("low", "high") and i["status"] == "out_of_range":
            questions.append(QUESTION_TEMPLATES[word].format(name=i["name"].lower() if i["name"] != "HbA1c"
                                                              else i["name"]))
        else:
            questions.append(QUESTION_TEMPLATES["rising"].format(name=i["name"]))
    return {"three_things": things, "affect": RULES["report_explained"].texts["affect"],
            "questions": questions, "footer": NOT_A_DIAGNOSIS, "rule": ref("report_explained")}


# Check-ups --------------------------------------------------------------------------------------------
def programme_checkups(age: int | None, sex: str | None, recent_bp: bool, recent_sugar: bool) -> list[dict]:
    """"Ask at your next visit" items from India's programme for people over 30. No frequency is stated."""
    out: list[dict] = []
    if age is not None and age > 30:
        if not recent_bp:
            out.append({"title": "Blood pressure check", "subtitle": "India's programme covers people over 30",
                        "rule": ref("npcdcs_screening")})
        if not recent_sugar:
            out.append({"title": "Blood sugar check", "subtitle": "India's programme covers people over 30",
                        "rule": ref("npcdcs_screening")})
        if sex == "female":
            out.append({"title": "Breast and cervical screening",
                        "subtitle": "India's programme covers women over 30", "rule": ref("npcdcs_screening")})
        out.append({"title": "Mouth check", "subtitle": "Part of the same programme", "rule": ref("npcdcs_screening")})
    out.append({"title": "Vaccines", "subtitle": "Bring your record", "rule": ref("vaccines")})
    return out


# Patterns ---------------------------------------------------------------------------------------------
PATTERN_MIN_DAYS = 14
PATTERN_MIN_GROUP = 5
PATTERN_P = 0.05
PATTERN_MAX = 3
PATTERN_KINDS = ("walking_sleep", "sleep_resting_hr", "time_of_day_missed_doses")  # never medicines vs results


def permutation_p(a: list[float], b: list[float], n: int = 2000, seed: int = 7) -> float:
    """Two-sided permutation test on the difference of means."""
    obs = abs(mean(a) - mean(b))
    pool = list(a) + list(b)
    rng = random.Random(seed)
    hits = 0
    for _ in range(n):
        rng.shuffle(pool)
        if abs(mean(pool[:len(a)]) - mean(pool[len(a):])) >= obs - 1e-12:
            hits += 1
    return (hits + 1) / (n + 1)


def _hm(hours: float) -> str:
    h, m = int(hours), round((hours - int(hours)) * 60)
    if m == 60:
        h, m = h + 1, 0
    return f"{h} h {m:02d} min"


def _pattern(kind, title, a, b, labels, fmt, days_used, p) -> dict:
    return {"kind": kind, "title": title, "groups": [
        {"label": labels[0], "days": len(a), "average": round(mean(a), 2), "average_text": fmt(mean(a))},
        {"label": labels[1], "days": len(b), "average": round(mean(b), 2), "average_text": fmt(mean(b))}],
        "days_used": days_used, "p_value": round(p, 4),
        "text": f"From {days_used} days you logged. {RULES['patterns'].texts['caveat']}",
        "caveat": RULES["patterns"].texts["caveat"], "rule": ref("patterns")}


def find_patterns(days: list[dict], doses: list[dict] | None = None) -> dict:
    """days: {"date", "walked": bool|None, "sleep_hours": next night's sleep|None (key "sleep_after"),
    "sleep_hours", "resting_hr"}; doses: {"date", "slot", "taken": bool} for scheduled doses.
    Compares only the person's own days."""
    logged = {d["date"] for d in days if any(d.get(k) is not None for k in ("walked", "sleep_hours", "resting_hr"))}
    out: list[dict] = []
    if len(logged) >= PATTERN_MIN_DAYS:
        a = [d["sleep_after"] for d in days if d.get("walked") is True and d.get("sleep_after") is not None]
        b = [d["sleep_after"] for d in days if d.get("walked") is False and d.get("sleep_after") is not None]
        if len(a) >= PATTERN_MIN_GROUP and len(b) >= PATTERN_MIN_GROUP:
            p = permutation_p(a, b)
            if p < PATTERN_P:
                more = mean(a) > mean(b)
                out.append(_pattern("walking_sleep", "You sleep longer after days you walk" if more else
                                    "You sleep less after days you walk", a, b, ("Days you walked", "Other days"),
                                    _hm, len(a) + len(b), p))
        short = [d["resting_hr"] for d in days if d.get("sleep_hours") is not None and d["sleep_hours"] < 6
                 and d.get("resting_hr") is not None]
        rest = [d["resting_hr"] for d in days if d.get("sleep_hours") is not None and d["sleep_hours"] >= 6
                and d.get("resting_hr") is not None]
        if len(short) >= PATTERN_MIN_GROUP and len(rest) >= PATTERN_MIN_GROUP:
            p = permutation_p(short, rest)
            if p < PATTERN_P:
                higher = mean(short) > mean(rest)
                out.append(_pattern("sleep_resting_hr", "Resting heart rate is higher on mornings after less than "
                                    "6 hours of sleep" if higher else "Resting heart rate is lower on mornings "
                                    "after less than 6 hours of sleep", short, rest,
                                    ("After less than 6 hours", "After 6 hours or more"),
                                    lambda x: f"{round(x)} bpm", len(short) + len(rest), p))
    if doses:
        dose_days = {d["date"] for d in doses}
        slots: dict[str, list[float]] = {}
        for d in doses:
            slots.setdefault(d["slot"], []).append(0.0 if d["taken"] else 1.0)
        groups = [(s, v) for s, v in slots.items() if len(v) >= PATTERN_MIN_GROUP]
        if len(dose_days) >= PATTERN_MIN_DAYS and len(groups) >= 2:
            groups.sort(key=lambda g: -mean(g[1]))
            (s1, a), (s2, b) = groups[0], groups[1]
            p = permutation_p(a, b)
            if p < PATTERN_P and mean(a) > mean(b):
                missed = sum(a) + sum(b)
                pat = _pattern("time_of_day_missed_doses", f"You miss {s1} doses most", a, b,
                               (f"{s1.capitalize()} doses", f"{s2.capitalize()} doses"),
                               lambda x: f"{round(100 * x)}% missed", len(dose_days), p)
                pat["detail"] = f"{int(sum(a))} of {int(missed)} missed doses were in the {s1}"
                out.append(pat)
    out.sort(key=lambda x: x["p_value"])
    return {"patterns": out[:PATTERN_MAX], "logged_days": len(logged), "min_days": PATTERN_MIN_DAYS,
            "footer": RULES["patterns"].texts["footer"], "rule": ref("patterns")}


# Sunday review ------------------------------------------------------------------------------------------
def sunday_suggestion(activity: dict, bp_week: dict | None, sleep_nights_7h: int, logged_days: int,
                      limits_mode: str) -> dict:
    """One suggestion, chosen in a fixed order. Never about medicines, calories or weight."""
    if bp_week and bp_week.get("started") and not bp_week.get("average") and not bp_week.get("complete"):
        text = "Finish your blood pressure week so your doctor gets a fair average."
    elif limits_mode == "none":
        text = "Ask your clinician which activity is right for you before you set a movement goal."
    elif not activity["met"] and limits_mode == "normal":
        gap = activity["target_minutes"] - activity["counted_minutes"]
        text = f"Add one or two short walks next week. You were {gap:g} minutes short of your target."
    elif sleep_nights_7h < 4:
        text = "Try a regular bedtime on two more nights next week."
    elif logged_days < 4:
        text = "Try the two-minute check-in on a few more days. Every log is optional."
    else:
        text = "Keep going as you are. You met your movement target this week."
    return {"text": text, "rule": ref("sunday_review")}

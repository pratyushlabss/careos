"""Typed response shapes for the version 3 routes, so /openapi.json gives the front end real types."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class RuleRef(BaseModel):
    id: str
    reason: str
    source_name: str
    source_url: str
    review_date: str
    clinician_reviewed: bool


class Call(BaseModel):
    label: str
    number: str
    region: str
    note: str


class Urgent(BaseModel):
    kind: Literal["emergency", "self_harm"]
    title: str
    text: str
    call_now_for: str
    matched: list[str]
    calls: list[Call]
    rule: RuleRef


class ReadingUrgent(BaseModel):
    title: str
    text: str
    rule: RuleRef


class Notice(BaseModel):
    title: str | None = None
    text: str
    labs: list[str] | None = None  # different-lab notice only
    days_ago: int | None = None  # repeat-test notice only
    rule: RuleRef


# Profile -------------------------------------------------------------------------------------
class ProfileOut(BaseModel):
    id: str
    name: str
    relation: str
    sex: str | None
    birth_year: int | None
    age: int | None
    is_demo: bool
    created_at: str
    time_zone: str
    pregnant: bool
    heart_condition: bool
    recent_surgery: bool


# Daily logs and check-in ---------------------------------------------------------------------------
class DailyLogOut(BaseModel):
    id: str
    date: str
    client_id: str | None
    sleep_hours: float | None
    sleep_quality: str | None
    energy: str | None
    soreness: str | None
    mood: str | None
    steps: int | None
    active_minutes: int | None
    resting_hr: float | None
    checked_in: bool
    sources: dict[str, str]
    notes: str | None


class CheckInResult(BaseModel):
    saved: bool
    urgent: Urgent | None = None
    log: DailyLogOut | None = None


# Vitals --------------------------------------------------------------------------------------------
class VitalOut(BaseModel):
    id: str
    taken_at: str
    heart_rate: float | None
    systolic: float | None
    diastolic: float | None
    spo2: float | None
    weight_kg: float | None
    blood_sugar: float | None
    blood_sugar_timing: str | None
    bp_session: str | None
    bp_week_start: str | None
    source: str
    client_id: str | None
    assessment: str | None
    unusual: dict
    urgent: ReadingUrgent | None = None


class BpDay(BaseModel):
    day: int
    date: str
    morning: int
    evening: int


class BpAverage(BaseModel):
    systolic: int
    diastolic: int
    readings: int


class BpWeekOut(BaseModel):
    started: bool
    start: str | None
    day: int
    days: list[BpDay]
    readings_after_day1: int
    needed: int
    average: BpAverage | None
    complete: bool
    ready_on: str | None
    text: str
    intro: str
    how: str
    grid: str
    readings: list[VitalOut]
    rule: RuleRef


# Symptoms ------------------------------------------------------------------------------------------
class SymptomOut(BaseModel):
    id: str
    client_id: str | None
    description: str
    severity: str
    started_label: str | None
    started_on: str
    ended_on: str | None
    add_to_visit: bool
    created_at: str
    notice: Notice | None = None


class SymptomResult(BaseModel):
    saved: bool
    urgent: Urgent | None = None
    symptom: SymptomOut | None = None


# Today ---------------------------------------------------------------------------------------------
class TubeStep(BaseModel):
    key: Literal["check_in", "movement", "sleep", "medicines"]
    label: str
    done: bool


class TubeDay(BaseModel):
    date: str
    weekday: str
    done: int
    total: int
    is_today: bool


class TodayTask(BaseModel):
    kind: Literal["medicine", "check_in", "workout", "recovery", "bp_week", "reminder"]
    id: str | None
    title: str
    subtitle: str | None
    done: bool


class ComingUp(BaseModel):
    kind: Literal["visit", "reminder", "check_up", "emergency_card"]
    id: str | None
    title: str
    subtitle: str | None
    date: str


class AlertBrief(BaseModel):
    level: str
    rule: str
    title: str
    text: str


class TodayOut(BaseModel):
    date: str
    time_zone: str
    greeting: str
    profile_name: str
    steps: list[TubeStep]
    week: list[TubeDay]
    week_done: int
    week_total: int
    week_text: str
    tasks: list[TodayTask]
    coming_up: list[ComingUp]
    top_alert: AlertBrief | None
    footer: str


# Move ----------------------------------------------------------------------------------------------
class Exercise(BaseModel):
    id: str
    name: str
    kind: Literal["strength", "cardio", "mobility"]
    equipment: Literal["none", "chair", "wall", "dumbbells", "band"]
    level: Literal["beginner", "intermediate"]
    intensity: Literal["light", "moderate", "vigorous"]
    minutes: int
    sets: int
    reps: int | None
    seconds: int | None
    how: str


class WorkoutSetOut(BaseModel):
    id: str
    client_id: str | None
    exercise_id: str
    set_no: int
    reps: int | None
    weight_kg: float | None
    seconds: int | None
    effort: int | None
    completed: bool


class WorkoutOut(BaseModel):
    id: str
    client_id: str | None
    date: str
    kind: str
    title: str
    minutes: int
    intensity: str
    effort: int | None
    source: str
    notes: str | None
    sets: list[WorkoutSetOut]


class ActivityOut(BaseModel):
    week_start: str
    moderate_minutes: int
    vigorous_minutes: int
    counted_minutes: int
    target_minutes: float
    who_range: list[int]
    met: bool
    strength_days: int
    strength_target: int
    strength_met: bool
    text: str
    why: str
    rule: RuleRef


class Limits(BaseModel):
    mode: Literal["none", "light", "normal"]
    reasons: list[str]
    text: str | None
    stop_signs: str
    rule: RuleRef


class Readiness(BaseModel):
    points: int
    level: Literal["as_planned", "go_lighter", "rest"]
    title: str
    reasons: list[str]
    usual_resting_hr: float | None
    disclaimer: str
    rule: RuleRef


class Progression(BaseModel):
    exercise_id: str
    suggest: dict[str, float]
    text: str
    rule: RuleRef


class ReadinessOut(BaseModel):
    date: str
    readiness: Readiness
    limits: Limits
    headline: str
    text: str
    stop_signs: str
    progressions: list[Progression]


class PlanItem(BaseModel):
    exercise: Exercise
    sets: int
    reps: int | None
    seconds: int | None
    weight_kg: float | None
    note: str | None


class WorkoutPlanOut(BaseModel):
    allowed: bool
    title: str
    minutes: int
    level: str
    equipment: list[str]
    items: list[PlanItem]
    limits: Limits
    readiness: Readiness
    stop_signs: str


class GoalOut(BaseModel):
    id: str
    title: str
    kind: str
    target: float | None
    per_week: int | None
    reason: str | None
    linked_marker: str | None
    active: bool
    progress: float | None
    progress_text: str | None
    week: list[bool] | None


class GoalsOut(BaseModel):
    goals: list[GoalOut]
    active_count: int
    max_active: int
    why: str
    rule: RuleRef


# Recovery -----------------------------------------------------------------------------------------
class RecoveryStepOut(BaseModel):
    id: str
    title: str
    detail: str | None
    slot: str
    position: int
    confirmed: bool
    done_today: bool


class PainLogOut(BaseModel):
    id: str
    client_id: str | None
    date: str
    pain: int | None
    warning_signs: list[str]
    steps_done: list[str]
    notes: str | None


class RecoveryCheck(BaseModel):
    call_clinic: bool
    pain_trend: str | None
    reasons: list[str]
    title: str | None
    text: str | None
    clinic_phone: str | None
    never_change: str
    rule: RuleRef


class RecoveryPlanOut(BaseModel):
    id: str
    title: str
    clinic_name: str | None
    clinic_phone: str | None
    clinician_name: str | None
    starts_on: str
    days: int
    day: int
    status: str
    original_text: str | None
    source_note: str | None
    warning_signs: list[str]
    steps: list[RecoveryStepOut]
    pain_logs: list[PainLogOut]
    check: RecoveryCheck


# Plan ----------------------------------------------------------------------------------------------
class CheckUpOut(BaseModel):
    id: str | None
    title: str
    subtitle: str | None
    kind: str
    due_on: str | None
    done_on: str | None
    source: Literal["user", "programme", "reminder"]
    rule: RuleRef | None = None


class CheckUpsOut(BaseModel):
    due_now: list[CheckUpOut]
    ask_next_visit: list[CheckUpOut]
    done: list[CheckUpOut]
    upcoming: list[CheckUpOut]
    intro: str


class VisitQuestionOut(BaseModel):
    id: str
    text: str
    source: str
    source_label: str
    chosen: bool
    position: int


class ProposedReminder(BaseModel):
    title: str
    due_on: str


class VisitOut(BaseModel):
    id: str
    title: str
    clinician: str | None
    place: str | None
    starts_at: str
    local_text: str
    upcoming: bool
    after_notes: str | None
    after_recorded_at: str | None
    proposed_reminders: list[ProposedReminder]
    questions: list[VisitQuestionOut]


class Adherence(BaseModel):
    taken: int
    expected: int
    percent: int | None


class MedicineOut(BaseModel):
    id: str
    name: str
    dose: str | None
    schedule: str | None
    started_on: str
    stopped_on: str | None
    active: bool
    taken_today: bool
    time_of_day: str | None
    adherence_7d: Adherence


class PackedItem(BaseModel):
    key: Literal["what_changed", "bp_week", "symptoms", "medicines"]
    title: str
    subtitle: str


class VisitPrepOut(BaseModel):
    visit: VisitOut
    intro: str
    suggested_questions: list[VisitQuestionOut]
    packed: list[PackedItem]
    what_changed: list[AlertBrief]
    bp_week: BpWeekOut
    symptoms: list[SymptomOut]
    medicines: list[MedicineOut]


class ReminderOut(BaseModel):
    id: str
    title: str
    due_on: str
    done: bool
    done_at: str | None
    overdue: bool
    note: str | None
    source: str
    visit_id: str | None


class Contact(BaseModel):
    name: str
    relation: str | None = None
    phone: str | None = None


class EmergencyCardOut(BaseModel):
    exists: bool
    profile_name: str
    age: int | None
    blood_group: str | None
    allergies: str | None
    conditions: str | None
    medicines: str | None
    medicines_suggestion: str | None
    contacts: list[Contact]
    notes: str | None
    reviewed_at: str | None
    review: dict | None
    note: str
    privacy: str
    calls: list[Call]


class PatternGroup(BaseModel):
    label: str
    days: int
    average: float
    average_text: str


class Pattern(BaseModel):
    kind: Literal["walking_sleep", "sleep_resting_hr", "time_of_day_missed_doses"]
    title: str
    groups: list[PatternGroup]
    days_used: int
    p_value: float
    text: str
    caveat: str
    detail: str | None = None
    rule: RuleRef


class PatternsOut(BaseModel):
    patterns: list[Pattern]
    logged_days: int
    min_days: int
    locked_text: str | None
    footer: str
    rule: RuleRef


class ReviewLogged(BaseModel):
    check_ins: int
    workouts: int
    counted_minutes: int
    bp_readings: int
    doses_taken: int
    doses_expected: int
    symptoms: int
    nights_7h: int


class ReviewChange(BaseModel):
    title: str
    text: str


class SundayReviewOut(BaseModel):
    week_start: str
    week_end: str
    logged: ReviewLogged
    changed: list[ReviewChange]
    suggestion: Notice
    coming_up: list[ComingUp]


class SearchHit(BaseModel):
    kind: Literal["report", "result", "visit", "visit_question", "note", "medicine", "symptom"]
    id: str
    title: str
    snippet: str | None
    date: str | None
    link: str


class SearchOut(BaseModel):
    query: str
    hits: list[SearchHit]


class ThreeThing(BaseModel):
    kind: Literal["most_serious", "biggest_change", "best_news"]
    code: str
    headline: str
    text: str
    status: str


class Derived(BaseModel):
    name: str
    value: float
    unit: str
    formula: str
    label: str
    rule: RuleRef


class ExplainedOut(BaseModel):
    report_id: str
    lab_name: str | None
    taken_on: str | None
    three_things: list[ThreeThing]
    affect: str
    questions: list[str]
    derived: list[Derived]
    repeat_notices: list[Notice]
    different_lab: Notice | None
    footer: str
    rule: RuleRef
    mode: str


class AskAction(BaseModel):
    type: Literal["add_to_visit_notes", "set_reminder", "log_this"]
    label: str
    payload: dict


class AskOut(BaseModel):
    answer: str
    sources: list[dict]
    mode: str
    urgent: Urgent | None = None
    actions: list[AskAction] = []


class ImportResult(BaseModel):
    added: int
    updated: int
    duplicates: int
    kept_existing: int
    days: int


class Deleted(BaseModel):
    deleted: bool = True


class GuidanceRule(BaseModel):
    id: str
    area: str
    reason: str
    source_name: str
    source_url: str
    review_date: str
    clinician_reviewed: bool
    texts: dict[str, str]

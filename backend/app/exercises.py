"""The fixed exercise library. Written here, never generated. Each entry: equipment, time, level."""

from __future__ import annotations

EXERCISES: list[dict] = [
    dict(id="easy_walk", name="Easy walk", kind="cardio", equipment="none", level="beginner", intensity="moderate",
         minutes=20, sets=1, reps=None, seconds=1200, how="Walk at a pace where you can still talk."),
    dict(id="brisk_walk", name="Brisk walk", kind="cardio", equipment="none", level="intermediate",
         intensity="moderate", minutes=30, sets=1, reps=None, seconds=1800,
         how="Walk fast enough to breathe harder, but still able to say a sentence."),
    dict(id="gentle_walk", name="Gentle walk", kind="cardio", equipment="none", level="beginner", intensity="light",
         minutes=10, sets=1, reps=None, seconds=600, how="A slow, relaxed walk. Stop whenever you like."),
    dict(id="march_on_spot", name="March on the spot", kind="cardio", equipment="none", level="beginner",
         intensity="light", minutes=5, sets=2, reps=None, seconds=120, how="Lift your knees gently, arms swinging."),
    dict(id="chair_squat", name="Chair squat", kind="strength", equipment="chair", level="beginner",
         intensity="moderate", minutes=5, sets=2, reps=10, seconds=None,
         how="Sit down onto a chair and stand up again without using your hands, if you can."),
    dict(id="wall_push_up", name="Wall push-up", kind="strength", equipment="wall", level="beginner",
         intensity="moderate", minutes=5, sets=2, reps=8, seconds=None,
         how="Hands on the wall at shoulder height. Bend your elbows, then push back."),
    dict(id="dumbbell_row", name="Dumbbell row", kind="strength", equipment="dumbbells", level="beginner",
         intensity="moderate", minutes=6, sets=2, reps=10, seconds=None,
         how="One hand on a chair, pull the dumbbell towards your hip, then lower it slowly."),
    dict(id="dumbbell_press", name="Dumbbell shoulder press", kind="strength", equipment="dumbbells",
         level="intermediate", intensity="moderate", minutes=6, sets=3, reps=10, seconds=None,
         how="Sit tall. Press the dumbbells up above your shoulders, then lower them."),
    dict(id="goblet_squat", name="Goblet squat", kind="strength", equipment="dumbbells", level="intermediate",
         intensity="vigorous", minutes=6, sets=3, reps=10, seconds=None,
         how="Hold one dumbbell at your chest and squat as low as is comfortable."),
    dict(id="band_pull_apart", name="Band pull-apart", kind="strength", equipment="band", level="beginner",
         intensity="light", minutes=4, sets=2, reps=12, seconds=None,
         how="Hold the band in front of you and pull your hands apart, squeezing your shoulder blades."),
    dict(id="calf_raise", name="Calf raise", kind="strength", equipment="wall", level="beginner",
         intensity="light", minutes=3, sets=2, reps=12, seconds=None,
         how="Hold the wall, rise onto your toes, then lower slowly."),
    dict(id="step_ups", name="Step-ups", kind="cardio", equipment="none", level="intermediate",
         intensity="vigorous", minutes=8, sets=3, reps=12, seconds=None,
         how="Step up onto a low, steady step and down again, leading with each leg in turn."),
    dict(id="seated_stretch", name="Seated stretch", kind="mobility", equipment="chair", level="beginner",
         intensity="light", minutes=5, sets=1, reps=None, seconds=300,
         how="Sitting tall, reach gently for your toes and hold without bouncing."),
    dict(id="cat_cow", name="Cat and cow", kind="mobility", equipment="none", level="beginner", intensity="light",
         minutes=3, sets=1, reps=8, seconds=None, how="On hands and knees, slowly round then arch your back."),
]
BY_ID = {e["id"]: e for e in EXERCISES}
EQUIPMENT = ("none", "chair", "wall", "dumbbells", "band")
LEVELS = ("beginner", "intermediate")


def choose(equipment: list[str], minutes: int, level: str, light_only: bool) -> list[dict]:
    """Pick exercises that fit the equipment, time and level. Light only when limits say so."""
    have = set(equipment) | {"none"}
    allowed_levels = {"beginner"} if level == "beginner" else {"beginner", "intermediate"}
    pool = [e for e in EXERCISES if e["equipment"] in have and e["level"] in allowed_levels
            and (not light_only or e["intensity"] == "light")]
    # strength first, then cardio, then mobility; fill the time
    pool.sort(key=lambda e: ({"strength": 0, "cardio": 1, "mobility": 2}[e["kind"]], e["level"] != level, e["id"]))
    out, used = [], 0
    for e in pool:
        if used + e["minutes"] <= minutes:
            out.append(e)
            used += e["minutes"]
    return out

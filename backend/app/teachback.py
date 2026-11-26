"""Teach-back: short questions built only from the fields the patient confirmed.

No free-form AI here. Questions and answer options come from fixed templates, so the app can
never "teach" something that is not on the confirmed label. Wrong or "not sure" answers tell the
pharmacist, who can follow up.
"""
import random

from .pipeline.validate import SLOT_ORDER

NOT_SURE = {"id": "not_sure", "label": "I'm not sure", "icon": "question"}

WHEN_OPTIONS = {
    "morning": {"label": "Morning", "sub": "after waking up", "icon": "sunrise"},
    "noon": {"label": "Noon", "sub": "around lunch", "icon": "sun"},
    "evening": {"label": "Evening", "sub": "around dinner", "icon": "sunset"},
    "night": {"label": "At night", "sub": "before bedtime", "icon": "moon"},
}
PAIN = {"id": "prn", "label": "Only when I feel pain", "icon": "bolt"}


def _when_label(slots: list[str], timing: str | None) -> dict:
    if len(slots) == 1:
        o = dict(WHEN_OPTIONS[slots[0]])
        if timing:
            o["sub"] = timing.lower()
        return o
    names = [WHEN_OPTIONS[s]["label"].replace("At night", "night").lower() for s in slots]
    return {"label": " and ".join(names).capitalize(), "sub": f"{len(slots)} times a day", "icon": "clock"}


def build(med: dict) -> list[dict]:
    rng = random.Random(med["id"])
    qs = []

    # Q1 when
    slots = med["slots"]
    if med.get("frequency") == "Only when needed":
        correct = {**PAIN, "label": "Only when I need it"}
        wrong = [{"id": "morning", **WHEN_OPTIONS["morning"]}, {"id": "night", **WHEN_OPTIONS["night"]}]
    elif slots:
        correct = {"id": "+".join(slots), **_when_label(slots, med.get("timing"))}
        others = [s for s in SLOT_ORDER if s not in slots]
        pick = [s for s in ("morning", "night", "noon", "evening") if s in others][:1]
        wrong = [{"id": s, **WHEN_OPTIONS[s]} for s in pick] + [PAIN]
    else:
        correct = None
    if correct:
        opts = [correct] + wrong
        rng.shuffle(opts)
        qs.append({"id": "when", "prompt": "When will you take this medicine?", "options": opts + [NOT_SURE],
                   "correct": correct["id"], "answer_text": f"{correct['label']}, {correct.get('sub', '')}".strip(", ")})

    # Q2 how much
    dose = med.get("dose_amount")
    if dose:
        form = "capsule" if "capsule" in dose.lower() else "tablet"
        pool = [f"1 {form}", f"2 {form}s", f"Half a {form}"]
        if dose not in pool:
            pool = [dose] + pool[:2]
        rng.shuffle(pool)
        opts = [{"id": p, "label": p, "icon": "pill"} for p in pool]
        qs.append({"id": "how_much", "prompt": "How many will you take each time?", "options": opts + [NOT_SURE],
                   "correct": dose, "answer_text": dose})

    # Q3 food, only if the label says
    food = (med.get("with_food") or "").lower()
    if food:
        correct_id = "empty" if "empty" in food or "before food" in food else "with_food"
        opts = [{"id": "with_food", "label": "With food", "icon": "food"},
                {"id": "empty", "label": "On an empty stomach", "icon": "glass"}]
        qs.append({"id": "food", "prompt": "Should you take it with food?", "options": opts + [NOT_SURE],
                   "correct": correct_id, "answer_text": med["with_food"]})
    return qs


def public(qs: list[dict]) -> list[dict]:
    """Questions as sent to the app: without the right answer."""
    return [{k: v for k, v in q.items() if k not in ("correct", "answer_text")} for q in qs]


def grade(qs: list[dict], answers: dict[str, str]) -> list[dict]:
    out = []
    for q in qs:
        a = answers.get(q["id"])
        if a == q["correct"]:
            result = "correct"
        elif a in (None, "not_sure"):
            result = "unsure"
        else:
            result = "wrong"
        out.append({"id": q["id"], "prompt": q["prompt"], "answer": a, "correct": q["correct"],
                    "result": result, "answer_text": q["answer_text"]})
    return out

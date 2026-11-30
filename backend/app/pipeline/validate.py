"""Step 3 of the label pipeline: check what the model returned, in plain code.

Each field gets a status the app shows on the "Is this right?" screen:
- ok       printed on the label, quoted evidence found in the transcription, looks plausible
- check    something is off (low confidence, evidence not found, implausible value): ask the patient
- missing  not printed on the label ("Not on label"), the pharmacist gets told if it stays unclear

The model can still misread a word, which is why the patient confirms every field before it is used.
"""
import re

SLOTS = {
    "morning": {"label": "Morning", "time": "08:00"},
    "noon": {"label": "Noon", "time": "13:00"},
    "evening": {"label": "Evening", "time": "19:00"},
    "night": {"label": "Night", "time": "21:30"},
}
SLOT_ORDER = list(SLOTS)

NUM_WORDS = {"half": 0.5, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
             "1/2": 0.5, "½": 0.5}
FORMS = ["tablet", "capsule", "ml", "drop", "puff", "sachet", "patch", "spoon", "teaspoon", "unit"]
UNITS = r"(mg|mcg|µg|g|ml|iu|units?|%)"


def _norm(s: str | None) -> str:
    s = (s or "").upper()
    s = re.sub(r"[^A-Z0-9%./ ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


FORM_WORDS = r"(tabs?|tablets?|caps?|capsules?|syrup|suspension|solution|oral|cream|ointment|gel|drops?|inhaler|" \
             r"injection|film[- ]?coated|enteric[- ]?coated|extended[- ]?release|modified[- ]?release|er|sr|xr|mr|xl|la|cr|hcl)"


def clean_drug_name(text: str | None) -> str | None:
    """'METOPROLOL TAB 25MG TAB' -> 'Metoprolol'; '50 Mcg Tablets' -> None (that's a strength, not a name)."""
    if not text:
        return None
    t = re.sub(rf"\d+(?:\.\d+)?\s*{UNITS}(?:\s*/\s*\d+(?:\.\d+)?\s*{UNITS})?", " ", text, flags=re.I)
    t = re.sub(rf"\b{FORM_WORDS}\b\.?", " ", t, flags=re.I)
    t = re.sub(r"[^A-Za-z\- ]+", " ", t)
    t = re.sub(r"\s+", " ", t).strip(" -")
    if len(t) < 3:
        return None
    return " ".join(w.capitalize() if w.isupper() or w.islower() else w for w in t.split())


def evidence_found(evidence: str | None, raw_text: str) -> bool:
    """Is the quoted evidence really in the transcription? Guards against invented fields."""
    if not evidence:
        return False
    ev, raw = _norm(evidence), _norm(raw_text)
    if ev and ev in raw:
        return True
    tokens = ev.split()
    raw_tokens = set(raw.split())
    return bool(tokens) and sum(t in raw_tokens for t in tokens) / len(tokens) >= 0.8


def parse_strength(text: str | None) -> str | None:
    m = re.search(rf"(\d+(?:\.\d+)?)\s*{UNITS}(?:\s*/\s*(\d+(?:\.\d+)?)\s*{UNITS})?", (text or ""), re.I)
    if not m:
        return None
    s = f"{m.group(1)} {m.group(2).lower()}"
    if m.group(3):
        s += f" / {m.group(3)} {m.group(4).lower()}"
    return s


def parse_dose(text: str | None) -> dict | None:
    t = (text or "").lower()
    m = re.search(r"(\d+(?:\.\d+)?|half|one|two|three|four|five|six|1/2|½)\s*(?:x\s*)?([a-z]+)?", t)
    if not m:
        return None
    raw = m.group(1)
    count = NUM_WORDS.get(raw)
    if count is None:
        count = float(raw)
    form = next((f for f in FORMS if f in t), "tablet")
    if count <= 0 or count > (20 if form == "ml" else 6):
        return None
    n = int(count) if count == int(count) else count
    if n == 0.5:
        label = f"Half a {form}"
    else:
        label = f"{n} {form}" + ("" if n == 1 or form == "ml" else "s")
    return {"count": count, "form": form, "label": label}


def parse_frequency(text: str | None) -> dict | None:
    t = (text or "").lower()
    if not t:
        return None
    if re.search(r"\b(prn|when needed|as needed|when necessary|if needed|when required)\b", t):
        return {"per_day": None, "prn": True, "label": "Only when needed"}
    m = re.search(r"every\s*(\d+)\s*(?:hours|hrs|hr|h)\b", t)
    if m:
        h = int(m.group(1))
        if 4 <= h <= 24:
            n = max(1, round(24 / h))
            return {"per_day": n, "prn": False, "label": f"Every {h} hours"}
    # Check the larger counts first: "twice daily" also contains "daily".
    for pat, n in [(r"\b(four times|4 times|qds|qid)\b", 4),
                   (r"\b(three times|3 times|tds|tid)\b", 3),
                   (r"\b(twice|2 times|two times|bd|bid)\b", 2),
                   (r"\b(once|1 time|one time|daily|every day)\b", 1)]:
        if re.search(pat, t):
            return {"per_day": n, "prn": False,
                    "label": {1: "Once a day", 2: "Twice a day", 3: "3 times a day", 4: "4 times a day"}[n]}
    if re.search(r"\b(every night|nightly|every morning)\b", t):
        return {"per_day": 1, "prn": False, "label": "Once a day"}
    return None


def parse_timing(text: str | None) -> list[str]:
    t = (text or "").lower()
    slots = []
    if re.search(r"morning|breakfast|\bam\b|on waking", t):
        slots.append("morning")
    if re.search(r"noon|lunch|midday|afternoon", t):
        slots.append("noon")
    if re.search(r"evening|dinner|supper", t):
        slots.append("evening")
    if re.search(r"night|bed ?time|sleep|\bpm\b", t):
        slots.append("night")
    return slots


def default_slots(per_day: int) -> list[str]:
    return {1: ["morning"], 2: ["morning", "night"], 3: ["morning", "noon", "night"],
            4: ["morning", "noon", "evening", "night"]}.get(per_day, ["morning"])


def derive_slots(frequency: dict | None, timing_slots: list[str]) -> tuple[list[str], bool]:
    """Returns (slots, assumed). assumed=True means frequency was unclear and we guessed from timing."""
    if frequency and frequency.get("prn"):
        return [], False
    per_day = frequency.get("per_day") if frequency else None
    if per_day:
        if timing_slots and len(timing_slots) >= per_day:
            return timing_slots[:per_day], False
        slots = list(timing_slots)
        for s in default_slots(per_day):
            if len(slots) >= per_day:
                break
            if s not in slots:
                slots.append(s)
        return sorted(slots, key=SLOT_ORDER.index), False
    if timing_slots:
        return timing_slots, True
    return [], True


def check(raw: dict) -> dict:
    """Turns the model output into the fields the app shows, each with a status."""
    raw_text = raw.get("raw_text") or ""
    f = raw.get("fields") or {}
    out: dict[str, dict] = {}

    def base(name):
        src = f.get(name) or {}
        value, evidence, conf = src.get("value"), src.get("evidence"), src.get("confidence", "low")
        if not value:
            return {"value": None, "status": "missing", "reason": "Not on label", "evidence": None}
        status, reason = "ok", None
        if not evidence_found(evidence, raw_text):
            status, reason = "check", "Could not match this to the label text"
        elif conf == "low":
            status, reason = "check", "Hard to read"
        return {"value": value, "status": status, "reason": reason, "evidence": evidence}

    for name in ["drug_name", "strength", "dose_amount", "route", "frequency", "timing", "with_food", "duration"]:
        out[name] = base(name)

    d = out["drug_name"]
    if d["value"]:
        raw_name = d["value"]
        cleaned = clean_drug_name(raw_name)
        if cleaned:
            d["value"] = cleaned
        else:
            d.update(value=None, status="check", reason="Please type the medicine name")
        # A strength printed inside the name ("ATENOLOL 100MG") fills a missing strength.
        if out["strength"]["status"] == "missing" and parse_strength(raw_name):
            out["strength"] = {"value": parse_strength(raw_name), "status": "ok", "reason": None, "evidence": raw_name}

    s = out["strength"]
    if s["value"]:
        parsed = parse_strength(s["value"]) or parse_strength(s["evidence"])
        if parsed:
            s["value"] = parsed
        else:
            s.update(status="check", reason="Strength looks unusual")

    dose = out["dose_amount"]
    if dose["value"]:
        p = parse_dose(dose["value"]) or parse_dose(dose["evidence"])
        if p:
            dose["value"] = p["label"]
            dose["count"] = p["count"]
        else:
            dose.update(status="check", reason="Amount looks unusual")

    freq = out["frequency"]
    fparsed = (parse_frequency(freq["value"]) or parse_frequency(freq["evidence"])) if freq["value"] else None
    if freq["value"]:
        if fparsed:
            freq["value"] = fparsed["label"]
        else:
            freq.update(status="check", reason="Could not understand how often")

    tim = out["timing"]
    tslots = parse_timing(tim["value"]) + [s for s in parse_timing(tim["evidence"]) if s not in parse_timing(tim["value"])]
    tslots = sorted(set(tslots), key=SLOT_ORDER.index)
    if tim["value"]:
        tim["value"] = tim["value"].strip().capitalize()

    route = out["route"]
    if route["value"]:
        route["value"] = route["value"].strip().capitalize()

    slots, assumed = derive_slots(fparsed, tslots)
    problems = [k for k, v in out.items() if v["status"] != "ok" and k in ("drug_name", "strength", "dose_amount", "frequency", "timing", "route")]
    if not raw.get("is_medication_label", True):
        problems.insert(0, "not_a_label")
    return {
        "is_medication_label": bool(raw.get("is_medication_label", True)),
        "fields": out,
        "slots": slots,
        "slots_assumed": assumed,
        "prn": bool(fparsed and fparsed.get("prn")),
        "warnings": raw.get("warnings") or [],
        "needs_attention": problems,
    }

"""Dosely API."""
import json
from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from . import care, clock, config, db, enrol, explain, seed, teachback
from .pipeline import extract, preprocess, validate

@asynccontextmanager
async def lifespan(_app):
    seed.ensure_seeded()
    yield


app = FastAPI(title="Dosely API", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=config.ALLOWED_ORIGINS, allow_methods=["*"], allow_headers=["*"])


def _patient(pid: int) -> dict:
    p = db.q1("SELECT * FROM patients WHERE id=?", (pid,))
    if not p:
        raise HTTPException(404, "patient not found")
    return p


def _team() -> list[dict]:
    return db.q("SELECT id, name, title FROM pharmacists ORDER BY id")


def _staff(staff_id: int | None) -> dict:
    return db.q1("SELECT id, name, title FROM pharmacists WHERE id=?", (staff_id or 1,)) or _team()[0]


def _pharmacist(pid: int) -> dict:
    """The patient's care team (kept under the old key name). Patients see the team, not one person."""
    p = _patient(pid)
    ph = db.q1("SELECT id, name, title FROM pharmacists WHERE id=?", (p["pharmacist_id"],))
    return {**ph, "team": _team(), "open": clock.pharmacy_open(), "open_hour": config.PHARMACY_OPEN_HOUR,
            "close_hour": config.PHARMACY_CLOSE_HOUR}


# ---------------- general ----------------
@app.get("/api/health")
def health():
    # Safe to show: whether a key is set, never the key itself.
    return {"ok": True, "extractor": config.EXTRACTOR, "now": clock.iso(),
            "env_file_found": config.ENV_FILE.exists(), "openai_key_set": bool(config.OPENAI_API_KEY),
            "openai_key_looks_valid": config.OPENAI_API_KEY.startswith("sk-"),
            "openai_key_source": config.KEY_SOURCE, "system_key_also_set": config._SYSTEM_KEY,
            "openai_key_length": len(config.OPENAI_API_KEY)}


@app.get("/api/config")
def get_config():
    return {"extractor": config.EXTRACTOR, "emergency_number": config.EMERGENCY_NUMBER,
            "pharmacy_open": clock.pharmacy_open(), "open_hour": config.PHARMACY_OPEN_HOUR,
            "close_hour": config.PHARMACY_CLOSE_HOUR, "languages": explain.LANGS, "now": clock.iso()}


# ---------------- scan ----------------
@app.post("/api/patients/{pid}/scan")
async def scan(pid: int, image: UploadFile = File(...)):
    _patient(pid)
    data = await image.read()
    if len(data) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Photo is too large")
    try:
        prepared = preprocess.prepare(data)
    except Exception:
        raise HTTPException(400, "Could not open this photo. Please try again.")
    try:
        raw, extractor = extract.extract(prepared.jpeg)
    except extract.ExtractError as e:
        raise HTTPException(502, f"Could not read the label right now ({e}). Please try again.")
    result = validate.check(raw)
    with db.tx() as c:
        cur = c.execute("INSERT INTO scans (patient_id, created_at, extractor, result_json, quality_json, thumb) "
                        "VALUES (?,?,?,?,?,?)", (pid, clock.iso(), extractor, json.dumps(result),
                                                 json.dumps(prepared.quality.as_dict()), prepared.thumb))
        scan_id = cur.lastrowid
    care.add_points(pid, "scan")
    return {"scan_id": scan_id, "extractor": extractor, "quality": prepared.quality.as_dict(), **result,
            "thumb_url": f"/api/scans/{scan_id}/thumb.jpg"}


@app.get("/api/scans/{scan_id}/thumb.jpg")
def scan_thumb(scan_id: int):
    row = db.q1("SELECT thumb FROM scans WHERE id=?", (scan_id,))
    if not row or not row["thumb"]:
        raise HTTPException(404)
    return Response(row["thumb"], media_type="image/jpeg", headers={"Cache-Control": "max-age=3600"})


class ConfirmBody(BaseModel):
    drug_name: str
    strength: str | None = None
    dose_amount: str | None = None
    route: str | None = None
    frequency: str | None = None
    timing: str | None = None
    with_food: str | None = None
    unclear: list[str] = []   # fields the patient could not confirm, e.g. ["frequency"]


@app.post("/api/scans/{scan_id}/confirm")
def confirm(scan_id: int, body: ConfirmBody):
    s = db.q1("SELECT * FROM scans WHERE id=?", (scan_id,))
    if not s:
        raise HTTPException(404, "scan not found")
    pid = s["patient_id"]
    freq = validate.parse_frequency(body.frequency) if body.frequency else None
    tslots = validate.parse_timing(body.timing)
    slots, assumed = validate.derive_slots(freq, tslots)
    if not slots and not (freq and freq.get("prn")):
        slots, assumed = ["morning"], True
    unclear = sorted(set(body.unclear + (["frequency"] if not body.frequency else [])))
    if freq:
        body.frequency = freq["label"]
    with db.tx() as c:
        # Scanning the same medicine again replaces the old entry instead of duplicating it.
        old = c.execute("SELECT id FROM medications WHERE patient_id=? AND active=1 AND lower(drug_name)=lower(?)",
                        (pid, body.drug_name)).fetchone()
        start = clock.today().isoformat()
        if old:
            c.execute("UPDATE medications SET scan_id=?, strength=?, dose_amount=?, route=?, frequency=?, timing=?, "
                      "with_food=?, slots_json=?, unclear_json=? WHERE id=?",
                      (scan_id, body.strength, body.dose_amount, body.route, body.frequency, body.timing,
                       body.with_food, json.dumps(slots), json.dumps(unclear), old["id"]))
            med_id = old["id"]
        else:
            cur = c.execute(
                "INSERT INTO medications (patient_id, scan_id, created_at, start_date, drug_name, strength, dose_amount, "
                "route, frequency, timing, with_food, slots_json, unclear_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (pid, scan_id, clock.iso(), start, body.drug_name, body.strength, body.dose_amount, body.route,
                 body.frequency, body.timing, body.with_food, json.dumps(slots), json.dumps(unclear)))
            med_id = cur.lastrowid
    if not old:
        care.create_alert(pid, "added", f"Added at home: {body.drug_name}",
                          f"{body.drug_name} {body.strength or ''}".strip() + ": please check it was prescribed for this patient.",
                          ref_id=med_id)
    if unclear:
        names = {"frequency": "how often", "dose_amount": "how much", "timing": "when", "strength": "strength",
                 "route": "how to take"}
        what = ", ".join(names.get(u, u) for u in unclear)
        care.create_alert(pid, "label", f"Label unclear: {what}", f"{body.drug_name}: patient could not confirm {what}.",
                          ref_id=med_id)
    return {"medication_id": med_id, "slots": slots, "slots_assumed": assumed, "unclear": unclear}


# ---------------- patient: home, medicine, teach-back ----------------
@app.get("/api/patients/{pid}/home")
def home(pid: int):
    p = _patient(pid)
    unread = db.q1("SELECT COUNT(*) n FROM messages WHERE patient_id=? AND sender='pharmacist' AND seen_at IS NULL",
                   (pid,))["n"]
    last = db.q1("SELECT kind, text, sender_name, sender_role FROM messages WHERE patient_id=? AND sender='pharmacist' ORDER BY id DESC LIMIT 1",
                 (pid,))
    return {"patient": {"id": p["id"], "name": p["name"], "short_name": p["short_name"], "points": p["points"]},
            "pharmacist": _pharmacist(pid), "unread": unread, "last_from_pharmacist": last,
            "checks_due": checks_due(pid), "clinic": config.CLINIC_NAME,
            "streak": (s := care.streak(pid)), "encouragement": care.encouragement(s), **care.today_view(pid)}


def checks_due(pid: int) -> list[dict]:
    """Medicines whose quick check is due: never done, last one not passed, or older than RECHECK_DAYS."""
    out = []
    for m in care.active_meds(pid):
        qc = db.q1("SELECT passed, created_at FROM quickchecks WHERE medication_id=? ORDER BY id DESC LIMIT 1", (m["id"],))
        if not qc:
            reason = "new"
        elif not qc["passed"]:
            reason = "retry"
        elif clock.parse(qc["created_at"]) < clock.now() - timedelta(days=config.RECHECK_DAYS):
            reason = "weekly"
        else:
            continue
        out.append({"medication_id": m["id"], "drug_name": m["drug_name"], "reason": reason})
    return out


class DoseBody(BaseModel):
    medication_id: int
    slot: str
    date: str | None = None   # today (default) or yesterday, for a dose taken but not marked


def _dose_date(body: DoseBody):
    if not body.date:
        return None
    from datetime import date as _date
    try:
        d = _date.fromisoformat(body.date)
    except ValueError:
        raise HTTPException(400, "bad date")
    if not (clock.today() - timedelta(days=1) <= d <= clock.today()):
        raise HTTPException(400, "Only today's or yesterday's doses can be marked")
    return d


@app.post("/api/patients/{pid}/doses")
def take(pid: int, body: DoseBody):
    med = care.get_med(body.medication_id)
    if not med or med["patient_id"] != pid:
        raise HTTPException(404, "medicine not found")
    if not care.take_dose(body.medication_id, body.slot, _dose_date(body)):
        raise HTTPException(400, "no dose at that time")
    care.check_missed(pid)
    return care.today_view(pid)


@app.post("/api/patients/{pid}/doses/undo")
def untake(pid: int, body: DoseBody):
    med = care.get_med(body.medication_id)
    if not med or med["patient_id"] != pid:
        raise HTTPException(404, "medicine not found")
    if not care.undo_dose(body.medication_id, body.slot, _dose_date(body)):
        raise HTTPException(400, "This can only be undone for a few minutes after marking it")
    care.check_missed(pid)
    return care.today_view(pid)


@app.get("/api/patients/{pid}/medications")
def meds(pid: int):
    _patient(pid)
    return care.active_meds(pid)


def _med_or_404(mid: int) -> dict:
    m = care.get_med(mid)
    if not m:
        raise HTTPException(404, "medicine not found")
    return m


@app.get("/api/medications/{mid}")
def med(mid: int):
    m = _med_or_404(mid)
    slots = [{"slot": s, **validate.SLOTS[s]} for s in m["slots"]]
    return {**m, "slot_details": slots, "thumb_url": f"/api/scans/{m['scan_id']}/thumb.jpg" if m["scan_id"] else None}


class MedEdit(BaseModel):
    drug_name: str | None = None
    dose_amount: str | None = None
    timing: str | None = None
    frequency: str | None = None
    route: str | None = None


FIELD_NAMES = {"drug_name": "name", "dose_amount": "how much", "timing": "when", "frequency": "how often", "route": "how"}


@app.patch("/api/medications/{mid}")
def med_edit(mid: int, body: MedEdit):
    """The patient corrects a medicine. The schedule is worked out again and the care team is told."""
    m = _med_or_404(mid)
    changes = {k: v.strip() for k, v in body.model_dump().items() if v is not None and v.strip() and v.strip() != (m.get(k) or "")}
    if not changes:
        return med(mid)
    new = {**m, **changes}
    freq = validate.parse_frequency(new.get("frequency")) if new.get("frequency") else None
    slots, _ = validate.derive_slots(freq, validate.parse_timing(new.get("timing")))
    if not slots and not (freq and freq.get("prn")):
        slots = m["slots"] or ["morning"]
    if freq:
        new["frequency"] = freq["label"]
    unclear = [u for u in m["unclear"] if u not in changes]
    with db.tx() as c:
        c.execute("UPDATE medications SET drug_name=?, dose_amount=?, timing=?, frequency=?, route=?, slots_json=?, unclear_json=? "
                  "WHERE id=?", (new["drug_name"], new["dose_amount"], new["timing"], new["frequency"], new["route"],
                                 json.dumps(slots), json.dumps(unclear), mid))
    what = ", ".join(f"{FIELD_NAMES[k]} → {new[k]}" for k in changes)
    care.create_alert(m["patient_id"], "changed", f"Patient changed {m['drug_name']}", what, ref_id=mid)
    return med(mid)


@app.delete("/api/medications/{mid}")
def med_remove(mid: int):
    m = _med_or_404(mid)
    with db.tx() as c:
        c.execute("UPDATE medications SET active=0 WHERE id=?", (mid,))
    care.create_alert(m["patient_id"], "changed", f"Patient removed {m['drug_name']}",
                      "Check whether they stopped it on purpose.", ref_id=mid)
    care.check_missed(m["patient_id"])
    return {"ok": True}


class SettingsBody(BaseModel):
    share_adherence: bool


@app.patch("/api/patients/{pid}/settings")
def patient_settings(pid: int, body: SettingsBody):
    """Whether the care team may see if doses were taken. Off: no missed-dose alerts."""
    _patient(pid)
    with db.tx() as c:
        c.execute("UPDATE patients SET share_adherence=? WHERE id=?", (int(body.share_adherence), pid))
    if not body.share_adherence:
        care.resolve_alerts(pid, ["missed"])
    return {"share_adherence": body.share_adherence}


@app.get("/api/medications/{mid}/explain")
def med_explain(mid: int, lang: str = "en"):
    return explain.explain(_med_or_404(mid), lang)


@app.get("/api/medications/{mid}/quickcheck")
def quickcheck_get(mid: int):
    return {"questions": teachback.public(teachback.build(_med_or_404(mid)))}


class QuickBody(BaseModel):
    answers: dict[str, str]


class OneAnswer(BaseModel):
    question_id: str
    answer: str


@app.post("/api/medications/{mid}/quickcheck/answer")
def quickcheck_one(mid: int, body: OneAnswer):
    """Grades one answer straight away so the app can show right or wrong before the next question.
    Nothing is saved here; the full set is saved by POST /quickcheck at the end."""
    qs = {q["id"]: q for q in teachback.build(_med_or_404(mid))}
    q = qs.get(body.question_id)
    if not q:
        raise HTTPException(404, "question not found")
    return teachback.grade([q], {q["id"]: body.answer})[0]


@app.post("/api/medications/{mid}/quickcheck")
def quickcheck_post(mid: int, body: QuickBody):
    m = _med_or_404(mid)
    qs = teachback.build(m)
    results = teachback.grade(qs, body.answers)
    passed = all(r["result"] == "correct" for r in results)
    # The app shows the right answer straight away. The care team is only told if the patient is still
    # wrong on a later check of the same medicine, so staff are not flooded with first-try mistakes.
    earlier = db.q1("SELECT COUNT(*) n FROM quickchecks WHERE medication_id=?", (mid,))["n"]
    with db.tx() as c:
        cur = c.execute("INSERT INTO quickchecks (medication_id, created_at, results_json, passed) VALUES (?,?,?,?)",
                        (mid, clock.iso(), json.dumps(results), int(passed)))
        qc_id = cur.lastrowid
    care.add_points(m["patient_id"], "quickcheck")
    care_team_told = not passed and earlier > 0
    if care_team_told:
        missed = [r for r in results if r["result"] != "correct"]
        what = {"when": "when to take it", "how_much": "how much to take", "food": "food"}
        detail = "; ".join(f"{what.get(r['id'], r['id'])}: {'not sure' if r['result'] == 'unsure' else 'wrong answer'}"
                           for r in missed)
        care.create_alert(m["patient_id"], "quickcheck", f"Quick check: still unsure about {what.get(missed[0]['id'])}",
                          f"{m['drug_name']}. Still not right on a later check. {detail}", ref_id=qc_id)
    return {"passed": passed, "results": results, "care_team_told": care_team_told}


@app.get("/api/patients/{pid}/rewards")
def rewards(pid: int):
    p = _patient(pid)
    wk = care.week_view(pid)
    streak = care.streak(pid)
    return {"points": p["points"], "milestones": care.milestones(p["points"]), "week": wk["days"],
            "streak": streak, "encouragement": care.encouragement(streak), "earn": [{"label": "Scan a medicine", "points": care.POINTS["scan"], "icon": "camera"},
                                       {"label": "Finish a quick check", "points": care.POINTS["quickcheck"], "icon": "check"},
                                       {"label": "Ask for help", "points": care.POINTS["ask"], "icon": "question"},
                                       {"label": "Take a dose", "points": care.POINTS["dose"], "icon": "pill"}]}


# ---------------- messages ----------------
def _message_out(m: dict, thread: list[dict]) -> dict:
    out = {k: v for k, v in m.items() if k != "image"}
    out["has_image"] = bool(m.get("image"))
    if m["sender"] == "patient":
        answered = any(x["sender"] == "pharmacist" and x["kind"] == "text" and x["id"] > m["id"] for x in thread)
        out["status"] = "answered" if answered else ("seen" if m["seen_at"] else "sent")
    return out


def _thread(pid: int) -> list[dict]:
    rows = db.q("SELECT * FROM messages WHERE patient_id=? ORDER BY id", (pid,))
    return [_message_out(m, rows) for m in rows]


@app.get("/api/patients/{pid}/messages")
def messages(pid: int, mark_seen: bool = True):
    _patient(pid)
    if mark_seen:
        with db.tx() as c:
            c.execute("UPDATE messages SET seen_at=? WHERE patient_id=? AND sender='pharmacist' AND seen_at IS NULL",
                      (clock.iso(), pid))
    return {"pharmacist": _pharmacist(pid), "emergency_number": config.EMERGENCY_NUMBER, "messages": _thread(pid),
            "share_adherence": bool(_patient(pid)["share_adherence"])}


@app.post("/api/patients/{pid}/messages")
async def send_message(pid: int, text: str = Form(""), topic: str = Form("other"), kind: str = Form("text"),
                       image: UploadFile | None = File(None)):
    _patient(pid)
    if topic not in ("how_to_take", "unwell", "other"):
        topic = "other"
    img = None
    if image is not None:
        data = await image.read()
        if data:
            img = preprocess.to_jpeg(_small(data), 80)
    text = text.strip()[:1000]
    if not text and img is None:
        raise HTTPException(400, "Message is empty")
    after = not clock.pharmacy_open()
    with db.tx() as c:
        cur = c.execute("INSERT INTO messages (patient_id, sender, kind, topic, text, created_at, image, after_hours) "
                        "VALUES (?,?,?,?,?,?,?,?)", (pid, "patient", kind, topic, text or "(photo)", clock.iso(), img,
                                                     int(after)))
        mid = cur.lastrowid
    care.add_points(pid, "ask")
    if topic == "unwell":
        care.create_alert(pid, "unwell", "Feels unwell", text, ref_id=mid)
    else:
        care.create_alert(pid, "question", "Asked a question", text, ref_id=mid)
    return {"id": mid, "after_hours": after, "messages": _thread(pid)}


def _small(data: bytes):
    im = preprocess.load(data)
    im.thumbnail((800, 800))
    return im


@app.get("/api/messages/{mid}/image.jpg")
def message_image(mid: int):
    row = db.q1("SELECT image FROM messages WHERE id=?", (mid,))
    if not row or not row["image"]:
        raise HTTPException(404)
    return Response(row["image"], media_type="image/jpeg")


class CheckinAnswer(BaseModel):
    answer: str  # "yes" or "not_yet"


@app.post("/api/messages/{mid}/answer")
def answer_checkin(mid: int, body: CheckinAnswer):
    m = db.q1("SELECT * FROM messages WHERE id=? AND kind='checkin'", (mid,))
    if not m:
        raise HTTPException(404)
    if body.answer not in ("yes", "not_yet"):
        raise HTTPException(400)
    with db.tx() as c:
        c.execute("UPDATE messages SET answer=?, seen_at=COALESCE(seen_at, ?) WHERE id=?", (body.answer, clock.iso(), mid))
    care.resolve_alerts(m["patient_id"], ["checkin"])
    if body.answer == "not_yet":
        care.create_alert(m["patient_id"], "checkin", "Check-in: has not taken it", "Answered 'Not yet' to your check-in.",
                          ref_id=mid)
    return {"messages": _thread(m["patient_id"])}


# ---------------- joining at the counter ----------------
class JoinBody(BaseModel):
    token: str | None = None
    code: str | None = None


@app.post("/api/join")
def join(body: JoinBody):
    row = enrol.redeem(body.token, body.code)
    if not row:
        raise HTTPException(400, "This code has expired or was already used. Please ask the counter for a new one.")
    p = _patient(row["patient_id"])
    return {"patient_id": p["id"], "name": p["name"], "clinic": config.CLINIC_NAME, "team": _team()}


# ---------------- staff ----------------
@app.get("/api/staff/dashboard")
def dashboard():
    patients = db.q("SELECT id, name, short_name, phone FROM patients ORDER BY id")
    for p in patients:
        care.check_missed(p["id"])
    alerts = care.open_alerts()
    by_patient: dict[int, list] = {}
    for a in alerts:
        by_patient.setdefault(a["patient_id"], []).append(a)
    attention, clear = [], []
    for p in patients:
        al = by_patient.get(p["id"])
        if al:
            top = al[0]
            item = {**p, "alert": top, "alert_count": len(al)}
            if top["kind"] == "missed":
                item["week"] = care.week_view(p["id"])["days"]
            attention.append(item)
        else:
            clear.append(p)
    # Most urgent first; within the same priority, the oldest waiting first.
    attention.sort(key=lambda x: (x["alert"]["priority"], x["alert"]["created_at"]))
    return {"now": clock.iso(), "pharmacy_open": clock.pharmacy_open(), "clinic": config.CLINIC_NAME,
            "attention": attention, "clear": clear,
            "total": len(patients)}


@app.get("/api/staff/patients/{pid}")
def staff_patient(pid: int):
    p = _patient(pid)
    with db.tx() as c:
        c.execute("UPDATE messages SET seen_at=? WHERE patient_id=? AND sender='patient' AND seen_at IS NULL",
                  (clock.iso(), pid))
    meds = care.active_meds(pid)
    for m in meds:
        m["thumb_url"] = f"/api/scans/{m['scan_id']}/thumb.jpg" if m["scan_id"] else None
        qc = db.q1("SELECT * FROM quickchecks WHERE medication_id=? ORDER BY id DESC LIMIT 1", (m["id"],))
        if qc:
            res = json.loads(qc["results_json"])
            m["quickcheck"] = {"passed": bool(qc["passed"]), "correct": sum(r["result"] == "correct" for r in res),
                               "total": len(res), "at": qc["created_at"], "results": res}
    alerts = care.open_alerts(pid)
    return {"patient": {k: p[k] for k in ("id", "name", "short_name", "phone", "share_adherence")}, "team": _team(),
            "alerts": alerts, "medications": meds,
            "week": care.week_view(pid) if p["share_adherence"] else None, "messages": _thread(pid),
            "templates": reply_templates(alerts, meds)}


def reply_templates(alerts: list[dict], meds: list[dict]) -> list[str]:
    m = meds[0] if meds else None
    instr = ""
    if m:
        when = explain.when_text(m, "en")
        instr = f"Take {explain.dose_text(m['dose_amount'], 'en')} of {m['drug_name']} {when}.".replace("  ", " ")
    kinds = {a["kind"] for a in alerts}
    t = []
    if "unwell" in kinds:
        t += ["Please call us now so we can talk it through.",
              f"If you feel very unwell, call {config.EMERGENCY_NUMBER} now."]
    if "missed" in kinds or "checkin" in kinds:
        t += ["I noticed some missed doses. Is anything making it hard to take?",
              "Would a reminder at a different time help?"]
    if "label" in kinds and m:
        t += [f"{m['drug_name']}: take it once a day. I've updated your schedule."]
    if instr:
        t.append(instr)
    t += ["Please come in so we can check together.", "Yes, that's right. Keep going!"]
    seen, out = set(), []
    for x in t:
        if x not in seen:
            seen.add(x)
            out.append(x)
    return out[:5]


class ReplyBody(BaseModel):
    text: str
    staff_id: int | None = None   # who on the care team is replying


@app.post("/api/staff/patients/{pid}/reply")
def staff_reply(pid: int, body: ReplyBody):
    _patient(pid)
    text = body.text.strip()[:1000]
    if not text:
        raise HTTPException(400, "empty reply")
    st = _staff(body.staff_id)
    with db.tx() as c:
        c.execute("INSERT INTO messages (patient_id, sender, kind, topic, text, created_at, sender_name, sender_role) "
                  "VALUES (?,?,?,?,?,?,?,?)", (pid, "pharmacist", "text", None, text, clock.iso(), st["name"], st["title"]))
    care.resolve_alerts(pid, ["question", "unwell", "label", "quickcheck", "escalated"])
    return staff_patient(pid)


class CheckinBody(BaseModel):
    text: str = "Did you take your medicine last night?"
    staff_id: int | None = None


@app.post("/api/staff/patients/{pid}/checkin")
def staff_checkin(pid: int, body: CheckinBody):
    _patient(pid)
    st = _staff(body.staff_id)
    with db.tx() as c:
        c.execute("INSERT INTO messages (patient_id, sender, kind, topic, text, created_at, sender_name, sender_role) "
                  "VALUES (?,?,?,?,?,?,?,?)", (pid, "pharmacist", "checkin", None, body.text.strip()[:300], clock.iso(),
                                               st["name"], st["title"]))
    care.resolve_alerts(pid, ["missed"])
    return staff_patient(pid)


class EnrolBody(BaseModel):
    patient_id: int | None = None   # an existing patient, or
    name: str | None = None         # a new one


@app.get("/api/staff/patients")
def staff_patients():
    return db.q("SELECT id, name FROM patients ORDER BY name")


@app.post("/api/staff/enrol")
def staff_enrol(body: EnrolBody):
    pid = body.patient_id
    if not pid:
        name = (body.name or "").strip()[:80]
        if not name:
            raise HTTPException(400, "Choose a patient or type a name")
        with db.tx() as c:
            cur = c.execute("INSERT INTO patients (name, short_name, phone, pharmacist_id) VALUES (?,?,?,1)",
                            (name, name.split()[-1] if name.split() else name, ""))
            pid = cur.lastrowid
    _patient(pid)
    return {**enrol.create(pid), "minutes": config.PAIR_CODE_MINUTES}


@app.get("/api/staff/enrol/{token}")
def staff_enrol_status(token: str):
    st = enrol.status(token)
    if not st:
        raise HTTPException(404)
    return st


class EscalateBody(BaseModel):
    note: str = ""


@app.post("/api/staff/patients/{pid}/escalate")
def staff_escalate(pid: int, body: EscalateBody):
    """Ask a doctor on the team to review. Shown as urgent until someone replies."""
    _patient(pid)
    top = next(iter(care.open_alerts(pid)), None)
    detail = body.note.strip()[:300] or (f"About: {top['title']}" if top else "")
    care.create_alert(pid, "escalated", "Doctor review requested", detail, dedupe=True)
    return staff_patient(pid)


@app.get("/api/staff/team")
def staff_team():
    return _team()


@app.post("/api/staff/alerts/{aid}/resolve")
def staff_resolve(aid: int):
    a = db.q1("SELECT patient_id FROM alerts WHERE id=?", (aid,))
    if not a:
        raise HTTPException(404)
    care.resolve_alerts(a["patient_id"], alert_id=aid)
    return staff_patient(a["patient_id"])


# ---------------- demo controls ----------------
@app.post("/api/demo/advance")
def demo_advance(minutes: int = 24 * 60):
    """Move the app clock forward. Default +1 day: tonight's dose, if not taken, becomes missed."""
    db.set_setting("clock_offset_minutes", clock.offset_minutes() + max(1, min(minutes, 7 * 24 * 60)))
    for p in db.q("SELECT id FROM patients"):
        care.check_missed(p["id"])
    return {"now": clock.iso(), "offset_minutes": clock.offset_minutes()}


@app.post("/api/demo/set-time")
def demo_set_time(hour: int, minute: int = 0):
    """Jump the clock to a time of day today, e.g. 21:30 so the bedtime dose shows as due now."""
    real = clock.now() - timedelta(minutes=clock.offset_minutes())
    target = clock.now().replace(hour=hour % 24, minute=minute % 60, second=0, microsecond=0)
    db.set_setting("clock_offset_minutes", int((target - real).total_seconds() // 60))
    return {"now": clock.iso(), "offset_minutes": clock.offset_minutes()}


@app.post("/api/demo/reset")
def demo_reset():
    seed.seed()
    return {"ok": True, "now": clock.iso()}

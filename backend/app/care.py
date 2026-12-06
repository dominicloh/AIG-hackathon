"""Doses, schedule, points and alerts to the care team."""
import json
from datetime import date, datetime, timedelta

from . import clock, config, db
from .pipeline.validate import SLOTS, SLOT_ORDER

POINTS = {"scan": 10, "quickcheck": 10, "ask": 5, "dose": 2}

# Lower number = more urgent. The dashboard sorts by this.
PRIORITY = {"unwell": 1, "escalated": 1, "question": 2, "quickcheck": 2, "missed": 2, "checkin": 2, "label": 3, "changed": 3, "added": 3}


# ---------- schedule ----------
def slot_time(d: date, slot: str) -> datetime:
    hh, mm = map(int, SLOTS[slot]["time"].split(":"))
    return datetime(d.year, d.month, d.day, hh, mm, tzinfo=config.TZ)


def active_meds(patient_id: int) -> list[dict]:
    meds = db.q("SELECT * FROM medications WHERE patient_id=? AND active=1 ORDER BY id", (patient_id,))
    for m in meds:
        m["slots"] = json.loads(m.pop("slots_json") or "[]")
        m["unclear"] = json.loads(m.pop("unclear_json") or "[]")
    return meds


def get_med(med_id: int) -> dict | None:
    m = db.q1("SELECT * FROM medications WHERE id=?", (med_id,))
    if m:
        m["slots"] = json.loads(m.pop("slots_json") or "[]")
        m["unclear"] = json.loads(m.pop("unclear_json") or "[]")
    return m


def taken_set(med_id: int, since: date) -> set[tuple[str, str]]:
    rows = db.q("SELECT date, slot FROM doses WHERE medication_id=? AND date>=?", (med_id, since.isoformat()))
    return {(r["date"], r["slot"]) for r in rows}


def dose_status(med: dict, d: date, slot: str, taken: set, now: datetime) -> str:
    if (d.isoformat(), slot) in taken:
        return "taken"
    t = slot_time(d, slot)
    if now > t + timedelta(minutes=config.MISSED_GRACE_MINUTES):
        return "missed"
    if now >= t - timedelta(minutes=60):
        return "due"
    return "upcoming"


def today_view(patient_id: int) -> dict:
    now = clock.now()
    d = now.date()
    entries = []
    for m in active_meds(patient_id):
        if m["start_date"] > d.isoformat():
            continue
        taken = taken_set(m["id"], d)
        for s in m["slots"]:
            entries.append({
                "medication_id": m["id"], "drug_name": m["drug_name"], "strength": m["strength"],
                "dose_amount": m["dose_amount"], "timing": m["timing"], "slot": s,
                "slot_label": SLOTS[s]["label"], "time": SLOTS[s]["time"],
                "status": dose_status(m, d, s, taken, now),
            })
    entries.sort(key=lambda e: (e["time"], e["drug_name"]))
    due = next((e for e in entries if e["status"] == "due"), None)
    nxt = next((e for e in entries if e["status"] == "upcoming"), None)
    # Yesterday's doses not marked: often taken but not tapped (e.g. a bedtime dose noticed next morning).
    y = d - timedelta(days=1)
    yesterday = []
    for m in active_meds(patient_id):
        if m["start_date"] > y.isoformat():
            continue
        taken = taken_set(m["id"], y)
        for s in m["slots"]:
            if dose_status(m, y, s, taken, now) == "missed":
                yesterday.append({"medication_id": m["id"], "drug_name": m["drug_name"], "dose_amount": m["dose_amount"],
                                  "slot": s, "slot_label": SLOTS[s]["label"], "time": SLOTS[s]["time"], "date": y.isoformat()})
    return {"now": clock.iso(now), "date": d.isoformat(), "timeline": entries, "due": due, "next": nxt,
            "yesterday_unmarked": yesterday,
            "all_done": bool(entries) and all(e["status"] in ("taken", "missed") for e in entries)}


def week_view(patient_id: int, days: int = 7) -> dict:
    """Per day: expected, taken, missed. Today counts only doses already past their grace time."""
    now = clock.now()
    start = now.date() - timedelta(days=days - 1)
    out = []
    meds = active_meds(patient_id)
    taken_by_med = {m["id"]: taken_set(m["id"], start) for m in meds}
    for i in range(days):
        d = start + timedelta(days=i)
        exp = tk = ms = 0
        for m in meds:
            if m["start_date"] > d.isoformat():
                continue
            for s in m["slots"]:
                st = dose_status(m, d, s, taken_by_med[m["id"]], now)
                if st == "upcoming" or st == "due":
                    continue
                exp += 1
                tk += st == "taken"
                ms += st == "missed"
        out.append({"date": d.isoformat(), "weekday": d.strftime("%a")[0], "expected": exp, "taken": tk,
                    "missed": ms, "is_today": d == now.date()})
    return {"days": out, "taken": sum(x["taken"] for x in out), "expected": sum(x["expected"] for x in out),
            "missed": sum(x["missed"] for x in out)}


def streak(patient_id: int) -> int:
    """Days in a row (up to today) on which every due dose was marked taken."""
    n = 0
    for d in reversed(week_view(patient_id)["days"]):
        if d["is_today"] and d["expected"] == 0:
            continue
        if d["expected"] and d["missed"] == 0:
            n += 1
        else:
            break
    return n


# Points mark milestones (badges with kind words). Nothing to spend yet; vouchers could come with a partner.
MILESTONES = [(100, "Getting started", "🌱"), (250, "Steady habit", "🌿"), (500, "Medicine champion", "🏅"),
              (1000, "Dosely star", "🌟")]


def milestones(points: int) -> dict:
    badges = [{"points": p, "name": n, "icon": i, "earned": points >= p} for p, n, i in MILESTONES]
    nxt = next((b for b in badges if not b["earned"]), None)
    prev = max([b["points"] for b in badges if b["earned"]], default=0)
    if nxt:
        span = nxt["points"] - prev
        progress = (points - prev) / span if span else 1
    else:
        progress = 1
    return {"badges": badges, "next": nxt, "to_next": (nxt["points"] - points) if nxt else 0,
            "progress": round(max(0, min(1, progress)), 3)}


def encouragement(n: int) -> str:
    """Kind words only. Never mentions missed doses, never makes anyone feel guilty."""
    if n >= 7:
        return f"{n} days in a row. That's a full week, wonderful!"
    if n >= 3:
        return f"{n} days in a row. You're doing great, keep it up!"
    if n >= 1:
        return "Good start. Every dose counts."
    return "Every day is a fresh start. You've got this."


def take_dose(medication_id: int, slot: str, d: date | None = None) -> bool:
    d = d or clock.today()
    med = get_med(medication_id)
    if not med or slot not in med["slots"]:
        return False
    with db.tx() as c:
        cur = c.execute("INSERT OR IGNORE INTO doses (medication_id, date, slot, taken_at) VALUES (?,?,?,?)",
                        (medication_id, d.isoformat(), slot, clock.iso()))
        if cur.rowcount:
            c.execute("UPDATE patients SET points = points + ? WHERE id=?", (POINTS["dose"], med["patient_id"]))
    return True


UNDO_MINUTES = 10


def undo_dose(medication_id: int, slot: str, d: date | None = None) -> bool:
    """Undo a dose marked by mistake, only within UNDO_MINUTES of marking it."""
    d = d or clock.today()
    row = db.q1("SELECT id, taken_at FROM doses WHERE medication_id=? AND date=? AND slot=?",
                (medication_id, d.isoformat(), slot))
    if not row or clock.parse(row["taken_at"]) < clock.now() - timedelta(minutes=UNDO_MINUTES):
        return False
    med = get_med(medication_id)
    with db.tx() as c:
        c.execute("DELETE FROM doses WHERE id=?", (row["id"],))
        c.execute("UPDATE patients SET points = MAX(0, points - ?) WHERE id=?", (POINTS["dose"], med["patient_id"]))
    return True


def add_points(patient_id: int, kind: str):
    with db.tx() as c:
        c.execute("UPDATE patients SET points = points + ? WHERE id=?", (POINTS[kind], patient_id))


# ---------- alerts ----------
def create_alert(patient_id: int, kind: str, title: str, detail: str = "", ref_id: int | None = None,
                 dedupe: bool = False) -> int | None:
    if dedupe and db.q1("SELECT id FROM alerts WHERE patient_id=? AND kind=? AND resolved_at IS NULL",
                        (patient_id, kind)):
        return None
    with db.tx() as c:
        cur = c.execute(
            "INSERT INTO alerts (patient_id, kind, priority, title, detail, ref_id, created_at) VALUES (?,?,?,?,?,?,?)",
            (patient_id, kind, PRIORITY.get(kind, 3), title, detail, ref_id, clock.iso()))
        return cur.lastrowid


def resolve_alerts(patient_id: int, kinds: list[str] | None = None, alert_id: int | None = None):
    with db.tx() as c:
        if alert_id:
            c.execute("UPDATE alerts SET resolved_at=? WHERE id=? AND resolved_at IS NULL", (clock.iso(), alert_id))
        elif kinds:
            marks = ",".join("?" * len(kinds))
            c.execute(f"UPDATE alerts SET resolved_at=? WHERE patient_id=? AND resolved_at IS NULL AND kind IN ({marks})",
                      (clock.iso(), patient_id, *kinds))


def check_missed(patient_id: int):
    """Alert after MISSED_ALERT_THRESHOLD or more missed doses in 7 days, if the patient agreed to share."""
    p = db.q1("SELECT share_adherence FROM patients WHERE id=?", (patient_id,))
    if not p or not p["share_adherence"]:
        return
    wk = week_view(patient_id)
    if wk["missed"] >= config.MISSED_ALERT_THRESHOLD:
        # "Not marked" rather than "missed": the patient may have taken it and forgotten to tap.
        create_alert(patient_id, "missed", f"{wk['missed']} doses not marked as taken this week",
                     "They may have missed them, or just not tapped. A check-in will tell you which.", dedupe=True)
        # Keep the title current if more doses are missed.
        with db.tx() as c:
            c.execute("UPDATE alerts SET title=? WHERE patient_id=? AND kind='missed' AND resolved_at IS NULL",
                      (f"{wk['missed']} doses not marked as taken this week", patient_id))
    else:
        # The patient marked doses they'd taken but forgotten to tap: the alert no longer applies.
        resolve_alerts(patient_id, ["missed"])


def open_alerts(patient_id: int | None = None) -> list[dict]:
    sql = "SELECT * FROM alerts WHERE resolved_at IS NULL"
    args: tuple = ()
    if patient_id:
        sql += " AND patient_id=?"
        args = (patient_id,)
    return db.q(sql + " ORDER BY priority, created_at DESC", args)

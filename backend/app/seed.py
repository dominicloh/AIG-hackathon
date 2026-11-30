"""Demo data. All names are made up. Doses are placed relative to today so the demo always looks current."""
import json
from datetime import timedelta

from . import care, clock, db


def _med(c, pid, drug, strength, dose, timing, freq, slots, start_days_ago, unclear=None):
    start = (clock.today() - timedelta(days=start_days_ago)).isoformat()
    cur = c.execute(
        "INSERT INTO medications (patient_id, created_at, start_date, drug_name, strength, dose_amount, route, "
        "frequency, timing, with_food, slots_json, unclear_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        (pid, clock.iso(), start, drug, strength, dose, "By mouth", freq, timing, None, json.dumps(slots),
         json.dumps(unclear or [])))
    return cur.lastrowid


def _doses(c, med_id, slots, days, skip=(), ahead=0):
    """Mark doses taken for the past `days` days, except the day offsets in `skip`.
    `ahead` also marks today and the next days taken, so "+1 day" in the demo only changes the demo patient."""
    first = -ahead if ahead else 1
    for back in range(first, days + 1):
        if back in skip:
            continue
        d = clock.today() - timedelta(days=back)
        for s in slots:
            t = care.slot_time(d, s) + timedelta(minutes=5)
            c.execute("INSERT OR IGNORE INTO doses (medication_id, date, slot, taken_at) VALUES (?,?,?,?)",
                      (med_id, d.isoformat(), s, t.isoformat(timespec="seconds")))


def seed():
    with db.tx() as c:
        for t in ["settings", "pharmacists", "patients", "pair_codes", "scans", "medications", "doses", "quickchecks",
                  "messages", "alerts"]:
            c.execute(f"DELETE FROM {t}")
        # The care team. Patients see "my care team"; each reply shows who sent it and their role.
        for sid, name, title in [(1, "Ms Lim", "Pharmacist"), (2, "Nurse Aisha", "Nurse"), (3, "Dr Wong", "Doctor")]:
            c.execute("INSERT INTO pharmacists (id, name, title, phone) VALUES (?, ?, ?, '+6560000000')", (sid, name, title))
        pts = [(1, "Ms Tan Li Ying", "Ms Tan", "+6590000001", 240),
               (2, "Mr Rajan", "Rajan", "+6590000002", 80),
               (3, "Mdm Fatimah Ali", "Fatimah", "+6590000003", 120),
               (4, "Mdm Chen", "Chen", "+6590000004", 310)]
        for pid, name, short, phone, points in pts:
            c.execute("INSERT INTO patients (id, name, short_name, phone, pharmacist_id, points) VALUES (?,?,?,?,1,?)",
                      (pid, name, short, phone, points))

        # Ms Tan: the patient on the demo phone. One missed night three days ago.
        m = _med(c, 1, "Atenolol", "100 mg", "1 tablet", "Before bedtime", "Once a day", ["night"], 10)
        _doses(c, m, ["night"], 7, skip=(3,))
        # Mr Rajan: missed three mornings this week.
        m = _med(c, 2, "Amlodipine", "5 mg", "1 tablet", "In the morning", "Once a day", ["morning"], 20)
        _doses(c, m, ["morning"], 7, skip=(1, 3, 5), ahead=3)
        # Mdm Fatimah: label did not say how often.
        m = _med(c, 3, "Metformin", "500 mg", "1 tablet", "After meals", None, ["morning", "evening"], 2,
                 unclear=["frequency"])
        _doses(c, m, ["morning", "evening"], 2, ahead=3)
        # Mdm Chen: all good.
        m = _med(c, 4, "Simvastatin", "20 mg", "1 tablet", "At night", "Once a day", ["night"], 30)
        _doses(c, m, ["night"], 7, ahead=3)

        c.execute("INSERT INTO settings (key, value) VALUES ('clock_offset_minutes', '0')")

    care.create_alert(3, "label", "Label unclear: how often", "The label does not say how many times a day.")
    for pid in (1, 2, 3, 4):
        care.check_missed(pid)
    # Make the label alert look a couple of hours old.
    with db.tx() as c:
        c.execute("UPDATE alerts SET created_at=? WHERE kind='label'",
                  (clock.iso(clock.now() - timedelta(hours=2)),))


def ensure_seeded():
    if not db.q1("SELECT id FROM patients LIMIT 1"):
        seed()

def test_full_loop(client, label_jpeg):
    # 1 scan
    r = client.post("/api/patients/1/scan", files={"image": ("l.jpg", label_jpeg, "image/jpeg")})
    assert r.status_code == 200, r.text
    scan = r.json()
    assert scan["fields"]["frequency"]["status"] == "missing"
    assert client.get(scan["thumb_url"]).status_code == 200

    # 2 confirm, leaving "how often" unclear -> pharmacist gets a label alert
    body = {k: scan["fields"][k]["value"] for k in ["drug_name", "strength", "dose_amount", "route", "timing"]}
    r = client.post(f"/api/scans/{scan['scan_id']}/confirm", json={**body, "frequency": None})
    med_id = r.json()["medication_id"]
    assert r.json()["unclear"] == ["frequency"]

    # 3 explain
    assert "bedtime" in client.get(f"/api/medications/{med_id}/explain").json()["instruction"]

    # 4 quick check, first wrong answer -> corrected in the app, no alert yet
    qs = client.get(f"/api/medications/{med_id}/quickcheck").json()["questions"]
    assert qs[0]["id"] == "when"
    r = client.post(f"/api/medications/{med_id}/quickcheck", json={"answers": {"when": "morning", "how_much": "1 tablet"}})
    assert r.json()["passed"] is False and r.json()["care_team_told"] is False

    dash = client.get("/api/staff/dashboard").json()
    mary = next(x for x in dash["attention"] if x["id"] == 1)
    assert mary["alert_count"] >= 1                  # the unclear-label alert

    # 5 patient asks, pharmacist replies, alerts clear
    r = client.post("/api/patients/1/messages", data={"text": "Can I take this with food?", "topic": "how_to_take"})
    assert r.json()["messages"][-1]["status"] == "sent"
    detail = client.get("/api/staff/patients/1").json()
    assert detail["templates"]
    client.post("/api/staff/patients/1/reply", json={"text": "Yes, take it with food."})
    msgs = client.get("/api/patients/1/messages").json()["messages"]
    assert msgs[-2]["status"] == "answered"
    assert not [a for a in client.get("/api/staff/patients/1").json()["alerts"] if a["kind"] in ("question", "quickcheck")]


def test_missed_doses_raise_alert_after_one_more_day(client):
    dash = client.get("/api/staff/dashboard").json()
    assert 1 not in [x["id"] for x in dash["attention"]]          # Ms Tan: 1 miss so far
    assert 2 in [x["id"] for x in dash["attention"]]              # Mr Rajan: 3 misses
    client.post("/api/demo/set-time?hour=20")
    client.post("/api/demo/advance")                              # Ms Tan skips tonight
    dash = client.get("/api/staff/dashboard").json()
    mary = next(x for x in dash["attention"] if x["id"] == 1)
    assert mary["alert"]["kind"] == "missed"


def test_checkin_and_dose(client):
    client.post("/api/demo/set-time?hour=21&minute=30")
    home = client.get("/api/patients/1/home").json()
    assert home["due"]["slot"] == "night"
    r = client.post("/api/patients/1/doses", json={"medication_id": home["due"]["medication_id"], "slot": "night"})
    assert r.json()["due"] is None
    client.post("/api/staff/patients/1/checkin", json={})
    msgs = client.get("/api/patients/1/messages").json()["messages"]
    r = client.post(f"/api/messages/{msgs[-1]['id']}/answer", json={"answer": "not_yet"})
    assert any(a["kind"] == "checkin" for a in client.get("/api/staff/patients/1").json()["alerts"])


def test_unwell_is_top_priority(client):
    client.post("/api/patients/4/messages", data={"text": "I feel dizzy", "topic": "unwell"})
    dash = client.get("/api/staff/dashboard").json()
    assert dash["attention"][0]["id"] == 4


def test_reply_shows_who_on_the_care_team(client):
    client.post("/api/patients/1/messages", data={"text": "I feel dizzy", "topic": "unwell"})
    team = client.get("/api/staff/team").json()
    doctor = next(t for t in team if t["title"] == "Doctor")
    client.post("/api/staff/patients/1/reply", json={"text": "Please come in today.", "staff_id": doctor["id"]})
    last = client.get("/api/patients/1/messages").json()["messages"][-1]
    assert (last["sender_name"], last["sender_role"]) == (doctor["name"], "Doctor")


def test_enrol_at_counter_one_time_code(client):
    r = client.post("/api/staff/enrol", json={"name": "Mr Lee Ah Kow"}).json()
    assert len(r["code"]) == 6 and r["token"]
    assert client.get(f"/api/staff/enrol/{r['token']}").json()["linked"] is False
    j = client.post("/api/join", json={"code": r["code"]})
    assert j.status_code == 200 and j.json()["name"] == "Mr Lee Ah Kow"
    assert client.get(f"/api/staff/enrol/{r['token']}").json()["linked"] is True
    # works once only
    assert client.post("/api/join", json={"token": r["token"]}).status_code == 400


def test_enrol_code_expires(client):
    r = client.post("/api/staff/enrol", json={"patient_id": 2}).json()
    client.post("/api/demo/advance?minutes=30")
    assert client.post("/api/join", json={"token": r["token"]}).status_code == 400


def test_quick_check_due_and_doctor_review(client):
    home = client.get("/api/patients/1/home").json()
    assert home["checks_due"] and home["checks_due"][0]["reason"] == "new"
    mid = home["checks_due"][0]["medication_id"]
    client.post(f"/api/medications/{mid}/quickcheck", json={"answers": {"when": "night", "how_much": "1 tablet"}})
    assert client.get("/api/patients/1/home").json()["checks_due"] == []
    client.post("/api/demo/advance?minutes=" + str(8 * 24 * 60))
    assert client.get("/api/patients/1/home").json()["checks_due"][0]["reason"] == "weekly"
    d = client.post("/api/staff/patients/1/escalate", json={"note": "Dizzy after starting"}).json()
    assert d["alerts"][0]["kind"] == "escalated"
    client.post("/api/staff/patients/1/reply", json={"text": "Seen, please come in.", "staff_id": 3})
    assert not [a for a in client.get("/api/staff/patients/1").json()["alerts"] if a["kind"] == "escalated"]


def test_mark_earlier_dose_and_undo(client):
    # Ms Tan's night dose: after midnight-ish of the next day it becomes "not marked"; mark it earlier, then undo.
    client.post("/api/demo/set-time?hour=23&minute=55")
    home = client.get("/api/patients/1/home").json()
    night = next(e for e in home["timeline"] if e["slot"] == "night")
    assert night["status"] == "missed"
    pts = home["patient"]["points"]
    r = client.post("/api/patients/1/doses", json={"medication_id": night["medication_id"], "slot": "night"}).json()
    assert next(e for e in r["timeline"] if e["slot"] == "night")["status"] == "taken"
    r = client.post("/api/patients/1/doses/undo", json={"medication_id": night["medication_id"], "slot": "night"})
    assert r.status_code == 200
    assert client.get("/api/patients/1/home").json()["patient"]["points"] == pts
    # too late to undo after 10 minutes
    client.post("/api/patients/1/doses", json={"medication_id": night["medication_id"], "slot": "night"})
    client.post("/api/demo/advance?minutes=15")
    assert client.post("/api/patients/1/doses/undo", json={"medication_id": night["medication_id"], "slot": "night"}).status_code == 400


def test_missed_alert_clears_when_doses_marked(client):
    client.post("/api/demo/set-time?hour=23&minute=55")
    client.post("/api/demo/advance?minutes=10")          # just past midnight: last night now counts
    assert any(a["kind"] == "missed" for a in client.get("/api/staff/patients/1").json()["alerts"])
    y = client.get("/api/patients/1/home").json()["yesterday_unmarked"]
    assert y and y[0]["slot"] == "night"
    client.post("/api/patients/1/doses", json={"medication_id": y[0]["medication_id"], "slot": "night", "date": y[0]["date"]})
    assert not any(a["kind"] == "missed" for a in client.get("/api/staff/patients/1").json()["alerts"])
    assert client.get("/api/patients/1/home").json()["yesterday_unmarked"] == []


def test_patient_edits_and_removes_medicine(client):
    mid = client.get("/api/patients/1/medications").json()[0]["id"]
    m = client.patch(f"/api/medications/{mid}", json={"frequency": "Twice a day", "timing": "Morning and night"}).json()
    assert m["frequency"] == "Twice a day" and m["slots"] == ["morning", "night"]
    alerts = client.get("/api/staff/patients/1").json()["alerts"]
    assert any(a["kind"] == "changed" and "how often" in a["detail"] for a in alerts)
    assert client.delete(f"/api/medications/{mid}").json()["ok"]
    assert client.get("/api/patients/1/medications").json() == []


def test_sharing_off_hides_dose_history(client):
    client.patch("/api/patients/2/settings", json={"share_adherence": False})
    d = client.get("/api/staff/patients/2").json()
    assert d["week"] is None and not any(a["kind"] == "missed" for a in d["alerts"])
    assert client.get("/api/patients/2/messages").json()["share_adherence"] is False


def test_encouragement_is_kind(client):
    from app import care
    assert "7 days" in care.encouragement(7) and "missed" not in care.encouragement(0).lower()
    h = client.get("/api/patients/4/home").json()   # Mdm Chen: all doses taken
    assert h["streak"] >= 3 and "in a row" in h["encouragement"]
    assert client.get("/api/patients/4/rewards").json()["encouragement"] == h["encouragement"]


def test_points_mark_milestones(client):
    from app import care
    m = care.milestones(240)
    assert [b["earned"] for b in m["badges"]] == [True, False, False, False]
    assert m["next"]["name"] == "Steady habit" and m["to_next"] == 10
    r = client.get("/api/patients/1/rewards").json()
    assert "milestones" in r and "next_reward_at" not in r


def test_first_wrong_quick_check_is_corrected_in_app_and_repeat_alerts_care_team(client, label_jpeg):
    sid = client.post("/api/patients/1/scan", files={"image": ("l.jpg", label_jpeg, "image/jpeg")}).json()["scan_id"]
    mid = client.post(f"/api/scans/{sid}/confirm", json={"drug_name": "Testolol", "strength": "5 mg", "dose_amount": "1 tablet",
                      "route": "by mouth", "frequency": "once a day", "timing": "before bedtime"}).json()["medication_id"]
    qc = lambda: [a for a in client.get("/api/staff/patients/1").json()["alerts"] if a["kind"] == "quickcheck"]
    before = len(qc())
    r = client.post(f"/api/medications/{mid}/quickcheck", json={"answers": {"when": "morning", "how_much": "1 tablet"}}).json()
    assert r["passed"] is False and r["care_team_told"] is False
    assert len(qc()) == before                      # first mistake: the app shows the right answer, no alert
    r = client.post(f"/api/medications/{mid}/quickcheck", json={"answers": {"when": "morning", "how_much": "1 tablet"}}).json()
    assert r["care_team_told"] is True
    assert len(qc()) == before + 1                  # still wrong on a later check: the care team is told


def test_medicine_added_at_home_is_flagged_once(client, label_jpeg):
    def add():
        sid = client.post("/api/patients/1/scan", files={"image": ("l.jpg", label_jpeg, "image/jpeg")}).json()["scan_id"]
        return client.post(f"/api/scans/{sid}/confirm", json={"drug_name": "Newpril", "strength": "10 mg", "dose_amount": "1 tablet",
                           "route": "by mouth", "frequency": "once a day", "timing": "in the morning"}).json()
    added = lambda: [a for a in client.get("/api/staff/patients/1").json()["alerts"] if a["kind"] == "added"]
    add()
    assert len(added()) == 1 and "prescribed" in added()[0]["detail"]
    add()                                            # scanning the same medicine again does not flag it twice
    assert len(added()) == 1

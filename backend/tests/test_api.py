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

    # 4 quick check, wrong answer -> alert
    qs = client.get(f"/api/medications/{med_id}/quickcheck").json()["questions"]
    assert qs[0]["id"] == "when"
    r = client.post(f"/api/medications/{med_id}/quickcheck", json={"answers": {"when": "morning", "how_much": "1 tablet"}})
    assert r.json()["passed"] is False

    dash = client.get("/api/staff/dashboard").json()
    mary = next(x for x in dash["attention"] if x["id"] == 1)
    assert mary["alert_count"] >= 2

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
    assert 1 not in [x["id"] for x in dash["attention"]]          # Mary: 1 miss so far
    assert 2 in [x["id"] for x in dash["attention"]]              # Mr Rajan: 3 misses
    client.post("/api/demo/set-time?hour=20")
    client.post("/api/demo/advance")                              # Mary skips tonight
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

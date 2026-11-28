from app import explain, teachback

MED = {"id": 1, "drug_name": "Atenolol", "dose_amount": "1 tablet", "timing": "Before bedtime",
       "frequency": "Once a day", "slots": ["night"], "with_food": None}


def test_questions_come_from_confirmed_fields_only():
    qs = teachback.build(MED)
    assert [q["id"] for q in qs] == ["when", "how_much"]   # no food question: label did not say
    when = qs[0]
    assert when["correct"] == "night"
    assert any(o["id"] == "not_sure" for o in when["options"])
    assert all("correct" not in q for q in teachback.public(qs))


def test_grading():
    qs = teachback.build(MED)
    r = teachback.grade(qs, {"when": "morning", "how_much": "not_sure"})
    assert [x["result"] for x in r] == ["wrong", "unsure"]
    r = teachback.grade(qs, {"when": "night", "how_much": "1 tablet"})
    assert all(x["result"] == "correct" for x in r)


def test_explain_languages():
    e = explain.explain(MED, "en")
    assert e["instruction"] == "Take 1 tablet before bedtime."
    assert "blood pressure" in e["purpose"]
    assert explain.explain(MED, "zh")["instruction"] == "每次服用1片，睡前服用。"
    assert explain.explain({**MED, "drug_name": "Unknownium"}, "en")["purpose"].startswith("Ask your pharmacist")


def test_answer_one_question(client):
    mid = client.get("/api/patients/1/medications").json()[0]["id"]
    r = client.post(f"/api/medications/{mid}/quickcheck/answer", json={"question_id": "when", "answer": "morning"}).json()
    assert r["result"] == "wrong" and r["correct"] == "night"

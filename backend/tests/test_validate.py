from app.pipeline import validate as v
from app.pipeline.extract import STUB_RESULT


def test_stub_label_flags_missing_frequency():
    r = v.check(STUB_RESULT)
    f = r["fields"]
    assert f["drug_name"]["value"] == "Atenolol" and f["drug_name"]["status"] == "ok"
    assert f["strength"]["value"] == "100 mg"
    assert f["dose_amount"]["value"] == "1 tablet"
    assert f["frequency"]["status"] == "missing"
    assert r["slots"] == ["night"] and r["slots_assumed"] is True
    assert "frequency" in r["needs_attention"]


def test_invented_field_is_flagged():
    raw = {"is_medication_label": True, "raw_text": "ATENOLOL 100 MG",
           "fields": {"drug_name": {"value": "Atenolol", "evidence": "ATENOLOL", "confidence": "high"},
                      "frequency": {"value": "Twice a day", "evidence": "TWICE DAILY", "confidence": "high"}},
           "warnings": []}
    r = v.check(raw)
    assert r["fields"]["frequency"]["status"] == "check"


def test_low_confidence_is_flagged():
    raw = {"raw_text": "TAKE 2 TABLETS", "fields": {"dose_amount": {"value": "2 tablets", "evidence": "TAKE 2 TABLETS",
                                                                    "confidence": "low"}}}
    assert v.check(raw)["fields"]["dose_amount"]["status"] == "check"


def test_parsers():
    assert v.parse_strength("ATENOLOL 100MG") == "100 mg"
    assert v.parse_strength("250 mg/5 ml") == "250 mg / 5 ml"
    assert v.parse_dose("TAKE ONE TABLET")["label"] == "1 tablet"
    assert v.parse_dose("take half tablet")["label"] == "Half a tablet"
    assert v.parse_dose("take 40 tablets") is None
    assert v.parse_frequency("TWICE DAILY")["per_day"] == 2
    assert v.parse_frequency("every 8 hours")["per_day"] == 3
    assert v.parse_frequency("when needed for pain")["prn"] is True
    assert v.parse_frequency("on an empty stomach") is None
    assert v.parse_timing("after breakfast and dinner") == ["morning", "evening"]


def test_derive_slots():
    assert v.derive_slots({"per_day": 2, "prn": False}, []) == (["morning", "night"], False)
    assert v.derive_slots({"per_day": 1, "prn": False}, ["night"]) == (["night"], False)
    assert v.derive_slots({"per_day": None, "prn": True}, []) == ([], False)
    assert v.derive_slots(None, ["night"]) == (["night"], True)


def test_clean_drug_names():
    assert v.clean_drug_name("METOPROLOL TAB 25MG TAB") == "Metoprolol"
    assert v.clean_drug_name("ATENOLOL 100 MG TABLET") == "Atenolol"
    assert v.clean_drug_name("Metformin HCl 500mg film-coated tablets") == "Metformin"
    assert v.clean_drug_name("Augmentin 625") == "Augmentin"
    assert v.clean_drug_name("50 Mcg Tablets") is None


def test_name_that_is_only_a_strength_is_flagged():
    raw = {"raw_text": "50 MCG TABLETS TAKE 1 TABLET DAILY",
           "fields": {"drug_name": {"value": "50 Mcg Tablets", "evidence": "50 MCG TABLETS", "confidence": "high"}}}
    r = v.check(raw)
    assert r["fields"]["drug_name"]["status"] == "check" and r["fields"]["drug_name"]["value"] is None
    assert r["fields"]["strength"]["value"] == "50 mcg"


def test_request_fits_the_model():
    from app.pipeline.extract import build_request
    old = build_request(b"x", "gpt-4o")
    new = build_request(b"x", "gpt-5.5")
    assert old["temperature"] == 0 and "temperature" not in new
    assert new["response_format"]["json_schema"]["strict"] is True

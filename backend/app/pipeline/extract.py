"""Step 2 of the label pipeline: read the label.

The vision model is asked to *transcribe*, not to advise. It must:
- copy the label text word for word into raw_text
- fill each field only from words printed on the label, quoting them as evidence
- return null when a field is not printed (never guess)
- leave out the patient's name and other personal details

Everything it returns is checked again in validate.py before anyone sees it.
"""
import base64
import json

import httpx

from .. import config

FIELDS = ["drug_name", "strength", "dose_amount", "route", "frequency", "timing", "with_food", "duration"]

FIELD_HELP = {
    "drug_name": "medicine name as printed, e.g. ATENOLOL",
    "strength": "strength per tablet/capsule/ml, e.g. 100 MG",
    "dose_amount": "how much to take each time, e.g. TAKE 1 TABLET",
    "route": "how it is taken, e.g. BY MOUTH, apply to skin",
    "frequency": "how often, e.g. ONCE A DAY, TWICE DAILY, EVERY 8 HOURS, WHEN NEEDED",
    "timing": "when in the day, e.g. BEFORE BEDTIME, IN THE MORNING, AFTER MEALS",
    "with_food": "food instruction, e.g. WITH FOOD, ON AN EMPTY STOMACH",
    "duration": "how long, e.g. FOR 7 DAYS, until finished",
}

SYSTEM = (
    "You transcribe pharmacy medicine labels from photos. You are not a pharmacist and give no advice.\n"
    "Rules:\n"
    "1. raw_text: copy every readable line of the label exactly, in order. Replace the patient's name, "
    "address, phone and NRIC with [REDACTED].\n"
    "2. For each field, value is a short plain restatement and evidence is the exact words from raw_text "
    "it came from. Only use words printed on the label.\n"
    "3. If a field is not printed, value and evidence are null. Do not infer it from the drug name, "
    "from medical knowledge, or from other fields. For example 'before bedtime' is timing, not frequency.\n"
    "4. confidence is 'low' if the words were partly hidden, blurry, cut off or ambiguous.\n"
    "5. is_medication_label is false if the photo is not a dispensed medicine label."
)


def _field_schema():
    return {
        "type": "object",
        "additionalProperties": False,
        "required": ["value", "evidence", "confidence"],
        "properties": {
            "value": {"type": ["string", "null"]},
            "evidence": {"type": ["string", "null"]},
            "confidence": {"type": "string", "enum": ["high", "medium", "low"]},
        },
    }


SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["is_medication_label", "raw_text", "fields", "warnings"],
    "properties": {
        "is_medication_label": {"type": "boolean"},
        "raw_text": {"type": "string"},
        "fields": {
            "type": "object",
            "additionalProperties": False,
            "required": FIELDS,
            "properties": {f: {**_field_schema(), "description": FIELD_HELP[f]} for f in FIELDS},
        },
        "warnings": {"type": "array", "items": {"type": "string"},
                     "description": "cautionary lines printed on the label, copied exactly"},
    },
}


class ExtractError(Exception):
    pass


def uses_temperature(model: str) -> bool:
    """Older models (gpt-4o, gpt-4.1...) accept temperature=0. The GPT-5 family and newer reasoning models
    reject any temperature except the default, so we leave it out for them."""
    m = model.lower()
    return m.startswith(("gpt-4", "gpt-3.5", "chatgpt-4o"))


def build_request(jpeg: bytes, model: str) -> dict:
    b64 = base64.b64encode(jpeg).decode()
    body = {
        "model": model,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": [
                {"type": "text", "text": "Transcribe this medicine label using the rules."},
                {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}", "detail": "high"}},
            ]},
        ],
        "response_format": {"type": "json_schema",
                            "json_schema": {"name": "medicine_label", "strict": True, "schema": SCHEMA}},
    }
    if uses_temperature(model):
        body["temperature"] = 0
    elif config.OPENAI_REASONING_EFFORT:
        body["reasoning_effort"] = config.OPENAI_REASONING_EFFORT
    return body


def extract_openai(jpeg: bytes) -> dict:
    if not config.OPENAI_API_KEY:
        raise ExtractError("OPENAI_API_KEY is not set")
    body = build_request(jpeg, config.OPENAI_MODEL)
    try:
        r = httpx.post("https://api.openai.com/v1/chat/completions", json=body, timeout=60,
                       headers={"Authorization": f"Bearer {config.OPENAI_API_KEY}"})
    except httpx.HTTPError as e:
        raise ExtractError(f"could not reach the model: {e.__class__.__name__}") from e
    if r.status_code != 200:
        # Only pass on OpenAI's short error code (e.g. invalid_api_key), never the full body.
        code = ""
        try:
            err = r.json().get("error") or {}
            code = err.get("code") or err.get("type") or ""
            if err.get("param"):            # e.g. which setting the model rejected
                code += f" ({err['param']})"
        except ValueError:
            pass
        hint = {"invalid_api_key": "the key is not valid", "insufficient_quota": "no credit left on the OpenAI account",
                "model_not_found": "this key cannot use the model; check OPENAI_MODEL", "rate_limit_exceeded": "too many requests, wait a moment"}
        raise ExtractError(f"model returned HTTP {r.status_code}" + (f": {hint.get(code, code)}" if code else ""))
    msg = r.json()["choices"][0]["message"]
    if msg.get("refusal"):
        raise ExtractError("model refused to read the image")
    return json.loads(msg["content"])


# A fixed reading of the sample Atenolol label. Used when no key is set, in tests, and as a fallback
# for recording the demo offline. Note that "how often" is deliberately not on this label.
STUB_RESULT = {
    "is_medication_label": True,
    "raw_text": "[REDACTED]\nTAKE 1 TABLET BY MOUTH BEFORE BEDTIME\nATENOLOL 100 MG TABLET\nQTY: 30\nRefills remaining: 2",
    "fields": {
        "drug_name": {"value": "Atenolol", "evidence": "ATENOLOL", "confidence": "high"},
        "strength": {"value": "100 mg", "evidence": "100 MG", "confidence": "high"},
        "dose_amount": {"value": "1 tablet", "evidence": "TAKE 1 TABLET", "confidence": "high"},
        "route": {"value": "By mouth", "evidence": "BY MOUTH", "confidence": "high"},
        "frequency": {"value": None, "evidence": None, "confidence": "high"},
        "timing": {"value": "Before bedtime", "evidence": "BEFORE BEDTIME", "confidence": "high"},
        "with_food": {"value": None, "evidence": None, "confidence": "high"},
        "duration": {"value": None, "evidence": None, "confidence": "high"},
    },
    "warnings": [],
}


def extract_stub(jpeg: bytes) -> dict:
    return json.loads(json.dumps(STUB_RESULT))


def extract(jpeg: bytes) -> tuple[dict, str]:
    """Returns (raw model output, extractor name)."""
    if config.EXTRACTOR == "openai":
        return extract_openai(jpeg), f"openai:{config.OPENAI_MODEL}"
    return extract_stub(jpeg), "stub"

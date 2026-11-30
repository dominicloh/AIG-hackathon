"""Enrolling a patient at the counter.

Staff create a one-time QR code (and a 6-digit code for when scanning is hard). The patient's phone
opens the link, which links the phone to that patient and this clinic's care team. Each code works
once and expires after a few minutes, so a photo of it can't be reused later.

Prototype note: the phone simply remembers which patient it is. A real version would issue a
signed session token here and check it on every request.
"""
import secrets
from datetime import timedelta

from . import clock, config, db


def create(patient_id: int) -> dict:
    token = secrets.token_urlsafe(16)
    code = f"{secrets.randbelow(1_000_000):06d}"
    expires = clock.now() + timedelta(minutes=config.PAIR_CODE_MINUTES)
    with db.tx() as c:
        # Only one live code per patient.
        c.execute("DELETE FROM pair_codes WHERE patient_id=? AND used_at IS NULL", (patient_id,))
        c.execute("INSERT INTO pair_codes (token, code, patient_id, created_at, expires_at) VALUES (?,?,?,?,?)",
                  (token, code, patient_id, clock.iso(), clock.iso(expires)))
    return {"token": token, "code": code, "expires_at": clock.iso(expires), "patient_id": patient_id}


def redeem(token: str | None = None, code: str | None = None) -> dict | None:
    if token:
        row = db.q1("SELECT * FROM pair_codes WHERE token=?", (token,))
    elif code:
        row = db.q1("SELECT * FROM pair_codes WHERE code=? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1",
                    (code.strip(),))
    else:
        return None
    if not row or row["used_at"] or clock.parse(row["expires_at"]) < clock.now():
        return None
    with db.tx() as c:
        c.execute("UPDATE pair_codes SET used_at=? WHERE token=?", (clock.iso(), row["token"]))
    return row


def status(token: str) -> dict | None:
    row = db.q1("SELECT patient_id, expires_at, used_at FROM pair_codes WHERE token=?", (token,))
    if not row:
        return None
    expired = not row["used_at"] and clock.parse(row["expires_at"]) < clock.now()
    return {"linked": bool(row["used_at"]), "expired": expired, "expires_at": row["expires_at"]}

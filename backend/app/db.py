"""SQLite storage. Small on purpose: a hackathon prototype, one file, no ORM.

On free hosting the file is wiped on every restart, so the demo data is seeded again on start-up.
"""
import json
import sqlite3
import threading
from contextlib import contextmanager

from . import config

_lock = threading.RLock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS pharmacists (id INTEGER PRIMARY KEY, name TEXT, title TEXT, phone TEXT);
CREATE TABLE IF NOT EXISTS patients (
  id INTEGER PRIMARY KEY, name TEXT, short_name TEXT, phone TEXT, language TEXT DEFAULT 'en',
  pharmacist_id INTEGER, share_adherence INTEGER DEFAULT 1, points INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS scans (
  id INTEGER PRIMARY KEY, patient_id INTEGER, created_at TEXT, extractor TEXT,
  result_json TEXT, quality_json TEXT, thumb BLOB
);
CREATE TABLE IF NOT EXISTS medications (
  id INTEGER PRIMARY KEY, patient_id INTEGER, scan_id INTEGER, created_at TEXT, start_date TEXT,
  drug_name TEXT, strength TEXT, dose_amount TEXT, route TEXT, frequency TEXT, timing TEXT,
  with_food TEXT, slots_json TEXT, unclear_json TEXT, active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS doses (
  id INTEGER PRIMARY KEY, medication_id INTEGER, date TEXT, slot TEXT, taken_at TEXT,
  UNIQUE (medication_id, date, slot)
);
CREATE TABLE IF NOT EXISTS quickchecks (
  id INTEGER PRIMARY KEY, medication_id INTEGER, created_at TEXT, results_json TEXT, passed INTEGER
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, patient_id INTEGER, sender TEXT, kind TEXT, topic TEXT, text TEXT,
  created_at TEXT, seen_at TEXT, answer TEXT, image BLOB, after_hours INTEGER DEFAULT 0,
  sender_name TEXT, sender_role TEXT
);
CREATE TABLE IF NOT EXISTS pair_codes (
  token TEXT PRIMARY KEY, code TEXT, patient_id INTEGER, created_at TEXT, expires_at TEXT, used_at TEXT
);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY, patient_id INTEGER, kind TEXT, priority INTEGER, title TEXT, detail TEXT,
  ref_id INTEGER, created_at TEXT, resolved_at TEXT
);
"""

_conn: sqlite3.Connection | None = None


def conn() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        _conn = sqlite3.connect(config.DB_PATH, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        _conn.executescript(SCHEMA)
        # Databases made before care-team roles existed: add the new columns.
        for col in ("sender_name", "sender_role"):
            try:
                _conn.execute(f"ALTER TABLE messages ADD COLUMN {col} TEXT")
            except sqlite3.OperationalError:
                pass
    return _conn


def reset_connection(path: str | None = None):
    """Used by tests to point at a fresh database."""
    global _conn
    if _conn is not None:
        _conn.close()
    _conn = None
    if path:
        config.DB_PATH = path


@contextmanager
def tx():
    with _lock:
        c = conn()
        try:
            yield c
            c.commit()
        except Exception:
            c.rollback()
            raise


def q(sql: str, args=()) -> list[dict]:
    with _lock:
        return [dict(r) for r in conn().execute(sql, args).fetchall()]


def q1(sql: str, args=()) -> dict | None:
    rows = q(sql, args)
    return rows[0] if rows else None


def get_setting(key: str, default=None):
    row = q1("SELECT value FROM settings WHERE key=?", (key,))
    return json.loads(row["value"]) if row else default


def set_setting(key: str, value):
    with tx() as c:
        c.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, json.dumps(value)))

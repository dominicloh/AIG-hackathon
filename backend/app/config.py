"""Settings, read from environment variables (and a local .env file in development).

The OpenAI key is only ever read here, on the server. It is never sent to the browser.
"""
import os
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
# Note whether a key was already set on the computer (e.g. by another project) before reading .env.
_SYSTEM_KEY = bool(os.environ.get("OPENAI_API_KEY"))
# override=True: the key in backend/.env wins over any older key set system-wide.
load_dotenv(ENV_FILE, override=True)

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip().strip('"').strip("'")
KEY_SOURCE = ".env" if ENV_FILE.exists() and "OPENAI_API_KEY" in ENV_FILE.read_text(encoding="utf-8", errors="ignore") else (
    "system" if _SYSTEM_KEY else "none")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o").strip()
# Only for reasoning models (the GPT-5 family and newer): low / medium / high. Empty = the model's default.
OPENAI_REASONING_EFFORT = os.getenv("OPENAI_REASONING_EFFORT", "").strip().lower()

# "openai" uses the vision model; "stub" returns a fixed sample label (for offline development and tests).
# An empty EXTRACTOR= line (as in .env.example) counts as "not set".
EXTRACTOR = (os.getenv("EXTRACTOR", "").strip().lower() or ("openai" if OPENAI_API_KEY else "stub"))

DB_PATH = os.getenv("DB_PATH", str(Path(__file__).resolve().parent.parent / "dosely.db"))
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()]

TZ = ZoneInfo(os.getenv("APP_TIMEZONE", "Asia/Singapore"))
PHARMACY_OPEN_HOUR = int(os.getenv("PHARMACY_OPEN_HOUR", "9"))
PHARMACY_CLOSE_HOUR = int(os.getenv("PHARMACY_CLOSE_HOUR", "18"))
EMERGENCY_NUMBER = os.getenv("EMERGENCY_NUMBER", "995")
CLINIC_NAME = os.getenv("CLINIC_NAME", "Dosely Demo Clinic")
# A counter QR code / 6-digit code works once and expires after this many minutes.
PAIR_CODE_MINUTES = int(os.getenv("PAIR_CODE_MINUTES", "10"))
# Ask for a fresh quick check this many days after the last one.
RECHECK_DAYS = int(os.getenv("RECHECK_DAYS", "7"))

# A dose counts as missed this many minutes after its scheduled time.
MISSED_GRACE_MINUTES = int(os.getenv("MISSED_GRACE_MINUTES", "120"))
# Alert the pharmacist when a patient misses at least this many doses in 7 days.
MISSED_ALERT_THRESHOLD = int(os.getenv("MISSED_ALERT_THRESHOLD", "2"))

MAX_UPLOAD_BYTES = 12 * 1024 * 1024

"""App clock. Real time in Singapore, plus an offset that demo mode can push forward ("+1 day")."""
from datetime import date, datetime, timedelta

from . import config, db


def offset_minutes() -> int:
    return int(db.get_setting("clock_offset_minutes", 0))


def now() -> datetime:
    return datetime.now(config.TZ) + timedelta(minutes=offset_minutes())


def today() -> date:
    return now().date()


def iso(dt: datetime | None = None) -> str:
    return (dt or now()).isoformat(timespec="seconds")


def parse(s: str) -> datetime:
    return datetime.fromisoformat(s)


def pharmacy_open(at: datetime | None = None) -> bool:
    at = at or now()
    return at.weekday() < 6 and config.PHARMACY_OPEN_HOUR <= at.hour < config.PHARMACY_CLOSE_HOUR

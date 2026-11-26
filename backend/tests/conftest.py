import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ["EXTRACTOR"] = "stub"
os.environ.pop("OPENAI_API_KEY", None)


@pytest.fixture()
def client(tmp_path):
    from fastapi.testclient import TestClient
    from app import config, db
    config.EXTRACTOR = "stub"
    db.reset_connection(str(tmp_path / "test.db"))
    from app.main import app
    with TestClient(app) as c:
        yield c
    db.reset_connection()


@pytest.fixture()
def label_jpeg():
    from io import BytesIO
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (900, 500), "white")
    d = ImageDraw.Draw(img)
    for i, line in enumerate(["JANE DOE", "TAKE 1 TABLET BY MOUTH BEFORE BEDTIME", "ATENOLOL 100 MG TABLET"]):
        d.text((40, 60 + i * 120), line, fill="black")
    for x in range(0, 900, 7):
        d.line([(x, 470), (x, 495)], fill="black")
    buf = BytesIO()
    img.save(buf, "JPEG")
    return buf.getvalue()

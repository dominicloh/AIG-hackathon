"""Measure how well the label reader works on your own photos.

1. Put label photos in a folder, e.g. docs/test-labels/
2. Write the right answers in expected.json in that folder:
   {"metformin-twice-daily.jpg": {"drug_name": "Metformin", "strength": "500 mg",
                                  "dose_amount": "1 tablet", "frequency": "Twice a day", "timing": "After meals"}}
   Use null for a field that is not printed on the label.
3. From the backend folder run:   python -m scripts.eval_labels ../docs/test-labels
   (uses OPENAI_API_KEY from backend/.env; it never prints the key)

It prints, per photo, which fields were right, wrong or flagged for checking, and a summary per field.
A wrong field that was flagged "check" is less dangerous than a wrong field marked "ok": the patient is
asked to confirm it. The number to drive to zero is "wrong and not flagged".
"""
import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config  # noqa: E402
from app.pipeline import extract, preprocess, validate  # noqa: E402

FIELDS = ["drug_name", "strength", "dose_amount", "frequency", "timing"]


def norm(v):
    return re.sub(r"[^a-z0-9]+", " ", (v or "").lower()).strip() or None


def main(folder: str):
    folder = Path(folder)
    expected = json.loads((folder / "expected.json").read_text())
    print(f"Reader: {config.EXTRACTOR} ({config.OPENAI_MODEL if config.EXTRACTOR == 'openai' else 'sample answer only'})\n")
    totals = {f: {"right": 0, "wrong_flagged": 0, "wrong_unflagged": 0} for f in FIELDS}
    for name, exp in expected.items():
        path = folder / name
        if not path.exists():
            print(f"skip {name}: file not found")
            continue
        t = time.time()
        prepared = preprocess.prepare(path.read_bytes())
        try:
            raw, _ = extract.extract(prepared.jpeg)
        except extract.ExtractError as e:
            print(f"{name}: reader failed ({e})")
            continue
        r = validate.check(raw)
        line = []
        for f in FIELDS:
            got = r["fields"][f]
            ok = norm(got["value"]) == norm(exp.get(f))
            flagged = got["status"] != "ok"
            if ok:
                totals[f]["right"] += 1
                line.append(f"{f}=ok")
            else:
                key = "wrong_flagged" if flagged else "wrong_unflagged"
                totals[f][key] += 1
                line.append(f"{f}=WRONG{'(flagged)' if flagged else ''} got {got['value']!r} want {exp.get(f)!r}")
        q = ",".join(prepared.quality.problems) or "photo ok"
        print(f"{name} [{q}, {time.time() - t:.1f}s]\n   " + "\n   ".join(line))
    print("\nField         right  wrong-but-flagged  wrong-NOT-flagged")
    for f, c in totals.items():
        print(f"{f:<13} {c['right']:>5}  {c['wrong_flagged']:>17}  {c['wrong_unflagged']:>17}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "../docs/test-labels")

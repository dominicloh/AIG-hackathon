# Dosely

AI medication label companion with pharmacist teach-back. Built for the NUS AI For Good Hackathon 2026/27.

> **Others explain the medicine. We confirm the patient understood, and tell the care team when they didn't.**

A patient scans the label on their medicine. Dosely reads it, asks them to confirm it, explains it simply in English, 中文, Melayu or தமிழ், then asks two quick questions to check they understood (teach-back). Wrong or unsure answers, unclear labels, missed doses and questions go to their pharmacist, who replies in the app.


## What's in the prototype

| Patient (phone) | Pharmacist (laptop or second phone) |
|---|---|
| **Scan** a label with the camera | **Dashboard**: who needs attention, most urgent first |
| **Confirm** what was read; anything missing shows "Not on label" | **Alert detail**: label photo, last 7 days, quick-check result |
| **Learn**: plain explanation, read aloud, 4 languages | **One-tap replies** and free text |
| **Quick check** (teach-back), by tapping or voice | **Check-ins** ("Did you take your medicine last night?") |
| **Ask my pharmacist** by text, voice or photo; 995 guidance; after-hours message | **Demo tools**: set the time, jump +1 day, reset |
| **Home** with today's doses, **Rewards** | |

Open the patient app at `/` and the care-team view at `/staff`.

**Joining at the counter.** On `/staff`, tap **Enrol a patient at the counter** to show a one-time QR code (and a 6-digit code). The patient scans it with their phone camera; Dosely opens in the browser, links to the clinic's care team and shows how to add it to the home screen. Codes work once and expire after 10 minutes. To try it on one computer, open `/join` in a second browser window and type the code.

## How the label reader works

```
photo ─► 1 preprocess ─► 2 read ─► 3 check in code ─► 4 patient confirms ─► schedule, explanation, quick check
```

1. **Preprocess** (`backend/app/pipeline/preprocess.py`): fixes rotation, downsizes, boosts contrast, sharpens; measures blur, darkness and glare so the app can ask for a retake.
2. **Read** (`extract.py`): an OpenAI vision model (GPT-4o by default; set `OPENAI_MODEL` to use a newer one) with a strict JSON schema. It must copy the label text word for word, fill each field only from printed words with quoted evidence, return null when something isn't printed, and redact the patient's name.
3. **Check** (`validate.py`): the quoted evidence must really appear in the transcription (guards against invented fields); strength, dose and frequency are parsed and sanity-checked; low-confidence or unparseable fields are marked "check", missing ones "Not on label".
4. **Confirm**: the patient checks every field. Anything left unclear is sent to the pharmacist.

**Guardrails.** The AI only transcribes. The explanation comes from templates plus a short reviewed list of common medicines (`explain.py`). Quick-check questions come from fixed templates using only confirmed fields (`teachback.py`). Patient questions go to a human pharmacist, never to a chatbot.

## Run it on your computer

You need Git, Node.js 20+, and Python 3.11+.

```bash
git clone https://github.com/dominicloh/AIG-hackathon.git
cd AIG-hackathon

# backend
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate     Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env            # Windows: copy .env.example .env
# open backend/.env in a text editor and paste your key after OPENAI_API_KEY=
uvicorn app.main:app --reload --port 8000

# frontend (second terminal)
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 (patient) and http://localhost:5173/staff (pharmacist).

Without a key the backend uses a built-in **sample reader** that always returns the Atenolol label. Everything else works, so you can try the whole flow first.

**On your Android phone during development:** the camera only works over HTTPS (or on localhost). The easiest way is to deploy (below) and open the Vercel link. For quick tests you can also use the **Photo** button on the scan screen, which opens the phone's own camera.

### Keeping the key safe
- `backend/.env` is git-ignored. Never paste the key into code, chat, or the frontend.
- `.claude/settings.json` blocks Claude Code from reading `.env` files.
- Set a monthly spending limit on the key in the OpenAI dashboard. If it ever leaks, delete it there and create a new one.

## Test the reader's accuracy

Put your own label photos in a folder with an `expected.json` of the right answers (see `docs/test-labels/` for the format), then:

```bash
cd backend
python -m scripts.eval_labels ../docs/test-labels
```

It reports, per field, how many were right, wrong but flagged for the patient to check, and **wrong and not flagged**. That last column is the one to get to zero. Aim for 20–30 photos: different bottles, angles, lighting, a little glare, and a couple of deliberately bad ones. Use made-up patient names.

Backend tests: `cd backend && python -m pytest`.

## Deploy

**Backend on Render** (free; sleeps after ~15 min idle, first request then takes 30–60 s, so open the app once before recording)
1. render.com → sign in with GitHub → **New → Blueprint** → pick this repo. It reads `render.yaml`.
2. When asked, paste your OpenAI key into `OPENAI_API_KEY`.
3. After deploy, open `https://<your-service>.onrender.com/api/health`. It should say `"extractor": "openai:gpt-4o"`.

**Frontend on Vercel**
1. vercel.com → **Add New → Project** → import this repo.
2. **Root Directory:** `frontend`. The preset should switch to **Vite**.
3. **Environment Variables:** `VITE_API_URL` = your Render URL (no trailing slash). Do **not** put the OpenAI key here.
4. Deploy, then open the link on your phone. In Chrome's menu, **Add to Home screen** installs it like an app.

The free database resets whenever Render restarts. That's fine for a demo; **Reset** in the demo tools also re-creates the demo data.

## Recording the demo video

See [`docs/DEMO.md`](docs/DEMO.md) for a 20-second shot list and how to use the demo tools.

## Project layout

```
backend/   FastAPI app, label pipeline, teach-back, alerts, tests, eval script
frontend/  React + TypeScript web app (installable PWA), patient and pharmacist screens
docs/      demo script, test labels
```

## Limits (honest list for Q&A)
- Prototype only: no login; the phone is patient #1 (Ms Tan Li Ying, made up). Real use needs accounts, consent, and pairing with a pharmacy.
- Label photos are sent to OpenAI for reading. A real deployment needs a data agreement under PDPA, or an on-device reader, and name blurring before upload.
- Chinese, Malay and Tamil text must be checked by native speakers and a pharmacist.
- Reminders show in the app; real push notifications are not built.
- Not a medical device. It restates the label and connects people to their pharmacist.

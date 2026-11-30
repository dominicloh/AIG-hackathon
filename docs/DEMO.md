# Recording the demo video

Two screens: the **patient phone** (your Android, later shown in an iPhone frame) and the **pharmacist view** (`/staff` on a laptop, or a second phone).

## Before recording
1. Open the backend health link once so a sleeping Render server wakes up.
2. On `/staff`, tap **Reset**, then **Set 9:30 PM**. The bedtime dose is now due and the pharmacy is closed.
   For the daytime version of the chat (pharmacist online), tap **Set 2:40 PM** instead.
3. Print a mock label (or use `frontend/public/sample-label.jpg` on a second screen). Good light, held flat, no glare.
4. Do 3–5 practice runs. Reset between runs.

## 20-second shot list

| Time | Screen | What happens |
|---|---|---|
| 0–3 s | Patient: Home | "Time for your bedtime medicine". Tap **Scan**. |
| 3–6 s | Patient: Scan → Confirm | Shutter. "Reading your label…". Tiles appear; **How often** is amber "Not on label". |
| 6–9 s | Patient: Learn | Tap **Listen** (it speaks), then **Next: quick check**. |
| 9–12 s | Patient: Quick check | Choose **Morning** (wrong) → "Let's check together", right answer shown. |
| 12–15 s | Pharmacist: Dashboard → Alert | Ms Tan appears under "Needs attention". Open, tap a reply, **Send reply**. |
| 15–18 s | Patient: Messages | Reply arrives; **Read aloud**. |
| 18–20 s | Pharmacist: **+1 day** | Missed dose turns into an alert with the 7-day strip. End card. |

Speed up the waits in editing. Record the phone with Android's screen recorder; record the laptop with any screen recorder.

## Fallback
If the internet or the API is down on the day, set `EXTRACTOR=stub` on the backend. Scans then always return the sample Atenolol label, and the rest of the flow works the same. Say so if anyone asks.

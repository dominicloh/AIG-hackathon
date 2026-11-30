// Talks to the Dosely backend. In development Vite forwards /api to localhost:8000.
// In production set VITE_API_URL (on Vercel) to the backend address, e.g. https://dosely-api.onrender.com
export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

// The demo has one patient on the phone (Ms Tan). Change with ?patient=2 once, it is remembered.
function readPatientId(): number {
  try {
    const fromUrl = new URLSearchParams(location.search).get("patient");
    if (fromUrl) localStorage.setItem("dosely.patient", fromUrl);
    return Number(localStorage.getItem("dosely.patient") || 1);
  } catch {
    return 1;
  }
}
export const PATIENT_ID = readPatientId();

export const url = (path: string) => `${API_BASE}${path}`;

async function handle<T>(r: Response): Promise<T> {
  if (!r.ok) {
    let msg = `Something went wrong (${r.status})`;
    try {
      const j = await r.json();
      if (j?.detail) msg = typeof j.detail === "string" ? j.detail : msg;
    } catch {
      /* not json */
    }
    throw new Error(msg);
  }
  return r.json() as Promise<T>;
}

export const get = <T,>(path: string) => fetch(url(path)).then((r) => handle<T>(r));
export const post = <T,>(path: string, body?: unknown) =>
  fetch(url(path), {
    method: "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((r) => handle<T>(r));
export const postForm = <T,>(path: string, form: FormData) =>
  fetch(url(path), { method: "POST", body: form }).then((r) => handle<T>(r));

// ---------- types ----------
export type Status = "ok" | "check" | "missing";
export interface Field { value: string | null; status: Status; reason: string | null; evidence: string | null }
export interface ScanResult {
  scan_id: number;
  extractor: string;
  thumb_url: string;
  is_medication_label: boolean;
  quality: { ok: boolean; problems: string[] };
  fields: Record<"drug_name" | "strength" | "dose_amount" | "route" | "frequency" | "timing" | "with_food" | "duration", Field>;
  slots: string[];
  slots_assumed: boolean;
  warnings: string[];
  needs_attention: string[];
}
export interface TimelineEntry {
  medication_id: number; drug_name: string; strength: string; dose_amount: string; timing: string | null;
  slot: string; slot_label: string; time: string; status: "taken" | "missed" | "due" | "upcoming";
}
export interface Staff { id: number; name: string; title: string }
export interface Pharmacist { id: number; name: string; title: string; team: Staff[]; open: boolean; open_hour: number; close_hour: number }
export interface Home {
  patient: { id: number; name: string; short_name: string; points: number };
  pharmacist: Pharmacist; unread: number; last_from_pharmacist: { kind: string; text: string; sender_name: string | null; sender_role: string | null } | null;
  streak: number; encouragement: string;
  checks_due: { medication_id: number; drug_name: string; reason: "new" | "retry" | "weekly" }[]; clinic: string;
  now: string; date: string; timeline: TimelineEntry[];
  yesterday_unmarked: { medication_id: number; drug_name: string; dose_amount: string; slot: string; slot_label: string; time: string; date: string }[]; due: TimelineEntry | null; next: TimelineEntry | null; all_done: boolean;
}
export interface Medication {
  id: number; patient_id: number; scan_id: number | null; drug_name: string; strength: string | null;
  dose_amount: string | null; route: string | null; frequency: string | null; timing: string | null;
  with_food: string | null; slots: string[]; unclear: string[]; thumb_url?: string | null;
  slot_details?: { slot: string; label: string; time: string }[];
  quickcheck?: { passed: boolean; correct: number; total: number; at: string };
}
export interface Explain { lang: string; purpose: string; instruction: string; lines: string[]; speech: string; reviewed: boolean }
export interface Option { id: string; label: string; sub?: string; icon?: string }
export interface Question { id: string; prompt: string; options: Option[] }
export interface QResult { id: string; prompt: string; answer: string | null; correct: string; result: "correct" | "wrong" | "unsure"; answer_text: string }
export interface Message {
  id: number; patient_id: number; sender: "patient" | "pharmacist"; kind: string; topic: string | null; text: string;
  created_at: string; seen_at: string | null; answer: string | null; has_image: boolean; after_hours: number;
  status?: "sent" | "seen" | "answered";
  sender_name?: string | null; sender_role?: string | null;
}
export interface Thread { pharmacist: Pharmacist; emergency_number: string; messages: Message[]; share_adherence: boolean }
export interface Alert { id: number; patient_id: number; kind: string; priority: number; title: string; detail: string; created_at: string }
export interface Day { date: string; weekday: string; expected: number; taken: number; missed: number; is_today: boolean }
export interface Dashboard {
  now: string; pharmacy_open: boolean; total: number; clinic: string;
  attention: { id: number; name: string; short_name: string; phone: string; alert: Alert; alert_count: number; week?: Day[] }[];
  clear: { id: number; name: string }[];
}
export interface StaffPatient {
  patient: { id: number; name: string; short_name: string; phone: string; share_adherence: number };
  team: Staff[]; alerts: Alert[]; medications: Medication[]; week: { days: Day[]; taken: number; expected: number; missed: number } | null;
  messages: Message[]; templates: string[];
}
export interface Rewards {
  points: number; streak: number; encouragement: string; week: Day[];
  milestones: { badges: { points: number; name: string; icon: string; earned: boolean }[]; next: { points: number; name: string; icon: string } | null; to_next: number; progress: number };
  earn: { label: string; points: number; icon: string }[];
}

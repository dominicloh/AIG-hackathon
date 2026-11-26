// Small helpers: times, speech.

export function time12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const ap = h >= 12 ? "PM" : "AM";
  const hh = h % 12 || 12;
  return m ? `${hh}:${String(m).padStart(2, "0")} ${ap}` : `${hh} ${ap}`;
}

export function clockOf(iso: string): string {
  const d = new Date(iso);
  return time12(`${d.getHours()}:${d.getMinutes()}`).replace(/^(\d+) /, "$1:00 ");
}

/** Shows times in Singapore time, whatever the phone's setting, matching the backend. */
export function sgTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-SG", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Singapore" }).toUpperCase();
}

export function ago(iso: string, nowIso?: string): string {
  const diff = ((nowIso ? new Date(nowIso).getTime() : Date.now()) - new Date(iso).getTime()) / 60000;
  if (diff < 1) return "just now";
  if (diff < 60) return `${Math.round(diff)} min ago`;
  if (diff < 60 * 24) return `${Math.round(diff / 60)} hr ago`;
  return `${Math.round(diff / 1440)} d ago`;
}

export function initials(name: string): string {
  return name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
}

const SPEECH_LANG: Record<string, string> = { en: "en-SG", zh: "zh-CN", ms: "ms-MY", ta: "ta-IN" };

export function speak(text: string, lang = "en") {
  if (!("speechSynthesis" in window)) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = SPEECH_LANG[lang] ?? "en-SG";
  u.rate = 0.9;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(u.lang.slice(0, 2)));
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
  return true;
}

// Speech recognition (Chrome on Android supports it; iPhone Safari partly).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
export const canListen = !!SR;

export function listen(onText: (t: string) => void, onEnd: () => void, lang = "en-SG") {
  if (!SR) return null;
  const r = new SR();
  r.lang = lang;
  r.interimResults = false;
  r.maxAlternatives = 3;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  r.onresult = (e: any) => onText(e.results[0][0].transcript as string);
  r.onend = onEnd;
  r.onerror = onEnd;
  r.start();
  return r;
}

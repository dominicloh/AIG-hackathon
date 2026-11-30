import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { get, PATIENT_ID, postForm, Thread } from "../../api";
import { Camera, Check, Dots, Keyboard, Mark, Mic, Phone, Pill } from "../../components/Icons";
import { BackHeader, Screen, TeamAvatars } from "../../components/Layout";
import { canListen, listen } from "../../util";

const TOPICS = [
  { id: "how_to_take", title: "How to take it", sub: "Time, food, how much", icon: <Pill size={36} /> },
  { id: "unwell", title: "I feel unwell", sub: "After taking my medicine", icon: <Mark char="!" size={52} /> },
  { id: "other", title: "Something else", sub: "Refills, price, other", icon: <Dots /> },
];

export default function Ask() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [info, setInfo] = useState<Thread | null>(null);
  const [topic, setTopic] = useState(params.get("topic") || "how_to_take");
  const [mode, setMode] = useState<"voice" | "type" | "photo">("type");
  const [text, setText] = useState(params.get("text") || "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { get<Thread>(`/api/patients/${PATIENT_ID}/messages?mark_seen=false`).then(setInfo); }, []);

  function startVoice() {
    setMode("voice");
    if (!canListen) return;
    setListening(true);
    listen((t) => setText((x) => (x ? x + " " : "") + t), () => setListening(false));
  }

  async function send() {
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("text", text);
    form.append("topic", topic);
    form.append("kind", photo ? "photo" : mode === "voice" ? "voice" : "text");
    if (photo) form.append("image", photo);
    try {
      await postForm(`/api/patients/${PATIENT_ID}/messages`, form);
      nav("/messages", { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const ph = info?.pharmacist;
  return (
    <Screen theme="teal">
      <BackHeader caption="Ask your care team" title="Ask my care team" />
      {ph && (
        <div className="card row">
          <TeamAvatars names={ph.team.map((t) => t.name)} size={44} />
          <div className="grow">
            <div className="t">Your care team</div>
            <span className={`online ${ph.open ? "" : "off"}`}>{ph.open ? `Online until ${ph.close_hour > 12 ? ph.close_hour - 12 : ph.close_hour} PM` : `Replies from ${ph.open_hour} AM`}</span>
          </div>
        </div>
      )}

      <div className="section-title">What is it about?</div>
      {TOPICS.map((t) => (
        <button key={t.id} className={`answer ${topic === t.id ? "selected" : ""}`} onClick={() => setTopic(t.id)}>
          <span className="icon-circle" style={t.id === "unwell" ? { background: "none" } : undefined}>{t.icon}</span>
          <span className="grow"><div className="t">{t.title}</div><div className="s">{t.sub}</div></span>
          {topic === t.id && <Check size={26} color="var(--c)" />}
        </button>
      ))}
      <a href={`tel:${info?.emergency_number ?? "995"}`} className="banner amber">
        <Phone size={30} color="#8A4F00" />
        <div><div className="t">Very unwell? Call {info?.emergency_number ?? "995"}</div><div className="s">Don't wait for a reply</div></div>
      </a>

      <div className="section-title">How do you want to ask?</div>
      <div className="btn-row">
        <button className={`card center ${mode === "voice" ? "selected" : ""}`} style={{ flex: 1, outline: mode === "voice" ? "2.5px solid var(--c)" : undefined }} onClick={startVoice}>
          <Mic size={26} /><b>{listening ? "Listening…" : "Voice"}</b>
        </button>
        <button className="card center" style={{ flex: 1, outline: mode === "type" ? "2.5px solid var(--c)" : undefined }} onClick={() => setMode("type")}>
          <Keyboard /><b>Type</b>
        </button>
        <button className="card center" style={{ flex: 1, outline: mode === "photo" ? "2.5px solid var(--c)" : undefined }} onClick={() => { setMode("photo"); fileRef.current?.click(); }}>
          <Camera color="#111" /><b>Photo</b>
        </button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
      </div>
      {mode === "voice" && !canListen && <p className="note">Voice isn't available in this browser. Please type instead.</p>}
      <textarea className="input" rows={3} placeholder={mode === "voice" ? "Tap Voice and speak…" : "Type your question"} value={text} onChange={(e) => setText(e.target.value)} />
      {photo && <img src={URL.createObjectURL(photo)} alt="" className="thumb" style={{ width: 120, height: 120 }} />}
      {error && <div className="error">{error}</div>}

      <div className="sticky-bottom">
        <button className="btn primary" disabled={busy || (!text.trim() && !photo)} onClick={send}>Send to my care team</button>
      </div>
    </Screen>
  );
}

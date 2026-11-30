import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { get, Message, PATIENT_ID, post, postForm, Thread, url } from "../../api";
import { Check, Clock, Mic, Moon, Phone, Speaker } from "../../components/Icons";
import { BackHeader, Nav, Screen, TeamAvatars, usePoll } from "../../components/Layout";
import { canListen, listen, sgTime, speak } from "../../util";

export default function Messages() {
  const [data, setData] = useState<Thread | null>(null);
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const count = useRef(0);

  const load = () => get<Thread>(`/api/patients/${PATIENT_ID}/messages`).then(setData);
  usePoll(load, 4000);
  useEffect(() => {
    if (data && data.messages.length !== count.current) {
      count.current = data.messages.length;
      end.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [data]);

  async function send() {
    if (!text.trim()) return;
    const f = new FormData();
    f.append("text", text);
    f.append("topic", "other");
    setText("");
    await postForm(`/api/patients/${PATIENT_ID}/messages`, f);
    load();
  }

  async function answer(m: Message, a: "yes" | "not_yet") {
    await post(`/api/messages/${m.id}/answer`, { answer: a });
    load();
  }

  const ph = data?.pharmacist;
  const msgs = data?.messages ?? [];
  const lastMine = [...msgs].reverse().find((m) => m.sender === "patient");
  const waitingAfterHours = !!lastMine && lastMine.status !== "answered" && !!ph && !ph.open;
  const unwell = waitingAfterHours && lastMine?.topic === "unwell";

  return (
    <Screen theme="teal" nav>
      <BackHeader caption={waitingAfterHours ? "Messages · After hours" : "Messages"} title="My care team" to="/"
        right={ph && <TeamAvatars names={ph.team.map((t) => t.name)} size={38} />} />

      {msgs.length === 0 && (
        <div className="card center" style={{ padding: 28 }}>
          <div className="t">No messages yet</div>
          <div className="s">Ask your care team anything about your medicine.</div>
          <Link to="/ask" className="btn primary">Ask a question</Link>
        </div>
      )}

      <div className="thread">
        {msgs.map((m) => <Bubble key={m.id} m={m} onAnswer={answer} />)}
      </div>

      {waitingAfterHours && (
        <div className="banner amber">
          <Moon size={30} color="#8A4F00" />
          <div><div className="t">Your care team is away</div><div className="s">They will reply from {ph?.open_hour} AM.</div></div>
        </div>
      )}
      {unwell && (
        <section className="hero">
          <div className="kicker">Feel very unwell?</div>
          <h2>Don't wait for a reply.</h2>
          <a href={`tel:${data?.emergency_number}`} className="btn white"><Phone /> Call {data?.emergency_number}</a>
        </section>
      )}
      {unwell && <p className="note">Your message is marked “unwell” so your care team sees it first.</p>}
      <p className="note">Replies come from real people in your care team, not a robot.</p>
      {data && <SharingCard on={data.share_adherence} onChange={load} />}
      <div ref={end} />

      <div className="sticky-bottom" style={{ bottom: 96, background: "none" }}>
        <div className="composer">
          <input placeholder="Type a message" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
          {canListen && !text && (
            <button aria-label="Speak" onClick={() => { setListening(true); listen((t) => setText(t), () => setListening(false)); }}>
              <Mic color={listening ? "var(--c)" : "#111"} />
            </button>
          )}
          {text && <button className="send" onClick={send} aria-label="Send">↑</button>}
        </div>
      </div>
      <Nav />
    </Screen>
  );
}

function Bubble({ m, onAnswer }: { m: Message; onAnswer: (m: Message, a: "yes" | "not_yet") => void }) {
  if (m.sender === "patient") {
    return (
      <>
        <div className="bubble me">
          {m.has_image && <img src={url(`/api/messages/${m.id}/image.jpg`)} alt="" style={{ width: "100%", borderRadius: 14, marginBottom: 6 }} />}
          {m.text !== "(photo)" && m.text}
        </div>
        <div className="meta right">
          {m.status === "sent" ? <Clock /> : <Check size={14} />}
          {m.status === "sent" ? (m.after_hours ? "Sent · saved for your care team" : "Sent") : m.status === "seen" ? "Seen" : "Answered"} · {sgTime(m.created_at)}
        </div>
      </>
    );
  }
  if (m.kind === "checkin") {
    return (
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="caption" style={{ color: "#8A4F00" }}>● Check-in from {m.sender_name ?? "your care team"}</div>
        <div className="t" style={{ fontSize: 21 }}>{m.text}</div>
        {m.answer ? (
          <span className={`tag ${m.answer === "yes" ? "green" : "amber"}`} style={{ alignSelf: "flex-start" }}>
            You answered: {m.answer === "yes" ? "Yes, I did" : "Not yet"}
          </span>
        ) : (
          <div className="btn-row">
            <button className="btn primary" style={{ height: 50 }} onClick={() => onAnswer(m, "yes")}>Yes, I did</button>
            <button className="btn outline" style={{ height: 50 }} onClick={() => onAnswer(m, "not_yet")}>Not yet</button>
          </div>
        )}
      </div>
    );
  }
  return (
    <>
      <div className="bubble them">
        <div className="who">{m.sender_name ? `${m.sender_name} · ${m.sender_role}` : "Your care team"}</div>
        {m.text}
        <button onClick={() => speak(m.text)} style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, fontSize: 13, color: "#55555B", fontWeight: 700 }}>
          <Speaker size={16} color="#55555B" /> Read aloud
        </button>
      </div>
      <div className="meta">{sgTime(m.created_at)}</div>
    </>
  );
}

/** The patient's choice: let the care team see whether doses were taken. */
function SharingCard({ on, onChange }: { on: boolean; onChange: () => void }) {
  const [ask, setAsk] = useState(false);
  async function set(v: boolean) {
    await fetch(url(`/api/patients/${PATIENT_ID}/settings`), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ share_adherence: v }) });
    setAsk(false);
    onChange();
  }
  return (
    <>
      <button className="card tap" style={{ minHeight: 64 }} onClick={() => (on ? setAsk(true) : set(true))}>
        <span className="grow">
          <div className="t" style={{ fontSize: 16 }}>Share when I take my medicine</div>
          <div className="s">{on ? "Your care team can see if doses are missed" : "Off: your care team won't see your doses"}</div>
        </span>
        <span className={`toggle ${on ? "on" : ""}`} />
      </button>
      {ask && (
        <div className="sheet-bg" onClick={() => setAsk(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Stop sharing your doses?</h3>
            <p className="s">Your care team won't know if you miss doses, so they can't check in with you. You can still message them any time.</p>
            <button className="btn primary" onClick={() => set(false)}>Yes, stop sharing</button>
            <button className="btn outline" onClick={() => setAsk(false)}>Keep sharing</button>
          </div>
        </div>
      )}
    </>
  );
}

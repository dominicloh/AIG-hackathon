import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { get, post, StaffPatient, url } from "../../api";
import { Check, Pill, Speaker } from "../../components/Icons";
import { BackHeader, Screen, usePoll, useToast } from "../../components/Layout";
import { sgTime } from "../../util";

const KIND_LABEL: Record<string, string> = {
  changed: "Patient change",
  added: "Added at home",
  escalated: "Doctor review",
  unwell: "Feels unwell", question: "Question", quickcheck: "Quick check", missed: "Missed doses", label: "Label", checkin: "Check-in",
};

/** Care team (staff): one patient's alert, label, week, conversation, and one-tap replies. */
export default function PatientDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [d, setD] = useState<StaffPatient | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  // Who on the care team is replying. Remembered on this device.
  const [asId, setAsId] = useState<number>(() => Number(localStorage.getItem("dosely.staff") || 1));
  const { toast, show } = useToast();
  const load = () => get<StaffPatient>(`/api/staff/patients/${id}`).then(setD);
  usePoll(load, 5000, [id]);

  async function act(path: string, body: unknown, msg: string) {
    setBusy(true);
    try {
      setD(await post<StaffPatient>(path, body));
      setPick(null);
      setCustom("");
      show(msg);
    } finally {
      setBusy(false);
    }
  }

  if (!d) return <Screen theme="slate"><BackHeader caption="Staff view · Alert" title="…" to="/staff" /></Screen>;
  const top = d.alerts[0];
  const med = d.medications[0];
  const firstName = d.patient.short_name;
  const lastQuestion = [...d.messages].reverse().find((m) => m.sender === "patient");
  const reply = custom.trim() || pick;

  return (
    <Screen theme="slate">
      <BackHeader caption="Staff view · Alert" title={d.patient.name} to="/staff" />

      <div className="card row" style={{ alignItems: "flex-start" }}>
        {med?.thumb_url ? <img className="thumb" src={url(med.thumb_url)} alt="Label photo" /> : <span className="thumb" style={{ display: "grid", placeItems: "center", background: "#F1F1F3" }}><Pill size={44} /></span>}
        <div className="grow">
          {top ? (
            <>
              <div className="caption" style={{ color: top.priority === 1 ? "#C62828" : "#8A4F00" }}>● {KIND_LABEL[top.kind] ?? top.kind} · {sgTime(top.created_at)}</div>
              <div className="t" style={{ fontSize: 19, marginTop: 4 }}>
                {top.kind === "question" || top.kind === "unwell" ? lastQuestion?.text ?? top.title : top.title}
              </div>
              {top.detail && top.kind !== "question" && top.kind !== "unwell" && <div className="s">{top.detail}</div>}
            </>
          ) : (
            <div className="t">No open alerts</div>
          )}
          {med && <div className="s">{med.drug_name} {med.strength} · {med.dose_amount}{med.timing ? `, ${med.timing.toLowerCase()}` : ""}</div>}
        </div>
      </div>
      {d.alerts.slice(1).map((a) => (
        <div key={a.id} className="row" style={{ padding: "0 6px" }}>
          <span className="tag amber">{KIND_LABEL[a.kind] ?? a.kind}</span>
          <span className="grow s" style={{ marginTop: 0 }}>{a.title}</span>
          <button className="btn small soft" onClick={() => act(`/api/staff/alerts/${a.id}/resolve`, undefined, "Marked done")}>Done</button>
        </div>
      ))}

      <div className="section-title">Last 7 days</div>
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {d.week ? (<div className="week">
          {d.week.days.map((x) => {
            const st = x.expected === 0 ? "" : x.missed ? "missed" : x.taken ? "taken" : "";
            return (
              <div className="d" key={x.date}>
                <span className={`c ${st}`}>{st === "taken" && <Check size={32} color="#111" />}{st === "missed" && "–"}</span>
                {x.weekday}
              </div>
            );
          })}
        </div>) : <p className="s" style={{ marginTop: 0 }}>{d.patient.short_name} chose not to share whether doses were taken.</p>}
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          {d.week && <span className={`tag ${d.week.missed >= 2 ? "amber" : "green"}`}>{d.week.taken} of {d.week.expected} taken</span>}
          {med?.quickcheck && (
            <span className={`tag ${med.quickcheck.passed ? "green" : "amber"}`}>Quick check {med.quickcheck.correct}/{med.quickcheck.total}</span>
          )}
          {!d.patient.share_adherence && <span className="tag amber">Not sharing doses</span>}
        </div>
      </div>

      {d.messages.length > 0 && (
        <>
          <div className="section-title">Conversation</div>
          <div className="thread">
            {d.messages.slice(-4).map((m) => (
              <div key={m.id} className={`bubble ${m.sender === "pharmacist" ? "me" : "them"}`} style={{ fontSize: 15 }}>
                {m.sender === "pharmacist" && m.sender_name && <div className="who" style={{ color: "inherit", opacity: 0.8 }}>{m.sender_name} · {m.sender_role}</div>}
                {m.kind === "checkin" && <div className="who" style={{ color: "inherit", opacity: 0.8 }}>Check-in{m.answer ? ` · answered “${m.answer === "yes" ? "Yes" : "Not yet"}”` : ""}</div>}
                {m.has_image && <img src={url(`/api/messages/${m.id}/image.jpg`)} alt="" style={{ width: "100%", borderRadius: 12 }} />}
                {m.text}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-title">Reply with one tap</div>
      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        <span className="s" style={{ marginTop: 0 }}>Reply as</span>
        {d.team.map((t) => (
          <button key={t.id} className={`pill ${asId === t.id ? "on" : ""}`} style={{ height: 38, padding: "0 14px", fontSize: 14 }}
            onClick={() => { setAsId(t.id); localStorage.setItem("dosely.staff", String(t.id)); }}>
            {t.name} · {t.title}
          </button>
        ))}
      </div>
      {d.templates.map((t) => (
        <button key={t} className={`answer ${pick === t && !custom ? "selected" : ""}`} style={{ minHeight: 56, padding: "12px 18px" }} onClick={() => { setPick(t); setCustom(""); }}>
          <span className="grow" style={{ fontSize: 16, fontWeight: 600 }}>{t}</span>
          {pick === t && !custom && <Check size={24} color="#111" />}
        </button>
      ))}
      <textarea className="input" rows={2} placeholder="Or write your own reply" value={custom} onChange={(e) => setCustom(e.target.value)} />
      <div className="meta"><Speaker size={16} color="#55555B" /> {firstName} sees it in the app and can have it read aloud.</div>

      <div className="btn-row">
        <button className="btn outline small" style={{ flex: 1, height: 48 }} disabled={busy}
          onClick={() => act(`/api/staff/patients/${id}/checkin`, { staff_id: asId }, "Check-in sent")}>Send check-in</button>
        <button className="btn outline small" style={{ flex: 1, height: 48 }} disabled={busy || d.alerts.some((a) => a.kind === "escalated")}
          onClick={() => act(`/api/staff/patients/${id}/escalate`, { note: custom }, "Doctor asked to review")}>Ask a doctor</button>
        <a className="btn outline small" style={{ flex: 1, height: 48 }} href={`tel:${d.patient.phone}`}>Call</a>
      </div>
      <div className="sticky-bottom">
        <button className="btn primary" disabled={!reply || busy}
          onClick={() => act(`/api/staff/patients/${id}/reply`, { text: reply, staff_id: asId }, "Reply sent").then(() => setTimeout(() => nav("/staff"), 900))}>
          Send reply
        </button>
      </div>
      {toast}
    </Screen>
  );
}

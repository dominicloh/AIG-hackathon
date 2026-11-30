import { useEffect, useState } from "react";
import { get, PATIENT_ID, Rewards as R } from "../../api";
import { Camera, Check, Mark, Pill, Star } from "../../components/Icons";
import { BackHeader, Screen } from "../../components/Layout";

export default function Rewards() {
  const [r, setR] = useState<R | null>(null);
  useEffect(() => { get<R>(`/api/patients/${PATIENT_ID}/rewards`).then(setR); }, []);
  const pct = r ? r.milestones.progress : 0;
  const C = 2 * Math.PI * 36;
  return (
    <Screen theme="gold">
      <BackHeader caption="Rewards" title="Rewards" />
      <section className="hero">
        <div className="row">
          <div className="grow">
            <div style={{ fontSize: 56, fontWeight: 800, lineHeight: 1 }}>{r?.points ?? "…"}</div>
            <div className="sub" style={{ color: "#FFF1D6" }}>points</div>
            <div style={{ fontWeight: 700, marginTop: 8 }}>
              {r ? (r.milestones.next ? `${r.milestones.to_next} to “${r.milestones.next.name}”` : "Every milestone reached!") : ""}
            </div>
          </div>
          <svg width="92" height="92" viewBox="0 0 92 92">
            <circle cx="46" cy="46" r="36" fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="10" />
            <circle cx="46" cy="46" r="36" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round"
              strokeDasharray={`${C * pct} ${C}`} transform="rotate(-90 46 46)" />
            <g transform="translate(36 36)"><Star size={20} color="#fff" /></g>
          </svg>
        </div>
      </section>

      {r && (
        <div className="card row" style={{ background: "#FEF3E0", boxShadow: "none" }}>
          <span style={{ fontSize: 30 }} aria-hidden>{r.streak >= 3 ? "🌟" : "🌱"}</span>
          <span className="t" style={{ fontSize: 18 }}>{r.encouragement}</span>
        </div>
      )}

      {r && (
        <>
          <div className="section-title">Milestones</div>
          <div className="row" style={{ gap: 10 }}>
            {r.milestones.badges.map((b) => (
              <div key={b.name} className="card center" style={{ flex: 1, padding: "14px 6px", gap: 6, opacity: b.earned ? 1 : 0.55, boxShadow: b.earned ? undefined : "none", background: b.earned ? "#fff" : "#F1F1F3" }}>
                <span style={{ fontSize: 30, filter: b.earned ? "none" : "grayscale(1)" }} aria-hidden>{b.icon}</span>
                <b style={{ fontSize: 13, lineHeight: 1.2 }}>{b.name}</b>
                <span className="s" style={{ marginTop: 0, fontSize: 12 }}>{b.earned ? "Reached" : `${b.points} pts`}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-title">This week <small>{r?.streak ? `${r.streak} days in a row` : ""}</small></div>
      <div className="card week">
        {r?.week.map((d) => {
          const state = d.expected === 0 ? "" : d.missed ? "missed" : d.taken ? "taken" : "";
          return (
            <div className="d" key={d.date}>
              <span className={`c ${state}`}>{state === "taken" && <Check size={32} color="#111" />}{state === "missed" && "–"}</span>
              {d.weekday}
            </div>
          );
        })}
      </div>

      <div className="section-title">Earn points</div>
      {r?.earn.map((e) => (
        <div className="card row" key={e.label}>
          <span className="icon-circle">
            {e.icon === "camera" ? <Camera color="#111" /> : e.icon === "check" ? <Check size={26} color="#111" /> : e.icon === "pill" ? <Pill size={34} /> : <Mark char="?" size={40} bg="#ECECEF" fg="#111" />}
          </span>
          <span className="grow t" style={{ fontSize: 17 }}>{e.label}</span>
          <b style={{ fontSize: 19 }}>+{e.points}</b>
        </div>
      ))}
      <p className="note">Points are for doing the check, not for getting it right.</p>
    </Screen>
  );
}

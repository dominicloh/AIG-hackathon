import { useState } from "react";
import { Link } from "react-router-dom";
import { Dashboard as D, get, post } from "../../api";
import { Check } from "../../components/Icons";
import { LogoHeader, Screen, usePoll, useToast } from "../../components/Layout";
import { ago, sgTime } from "../../util";

/** Pharmacist view: who needs attention, most urgent first. Open on a laptop or a second phone. */
export default function Dashboard() {
  const [d, setD] = useState<D | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { toast, show } = useToast();
  const load = () => get<D>("/api/staff/dashboard").then((x) => { setD(x); setErr(null); }).catch((e) => setErr(e.message));
  usePoll(load, 4000);

  async function demo(path: string, msg: string) {
    await post(path);
    await load();
    show(msg);
  }

  return (
    <Screen theme="slate">
      <LogoHeader title="Care team" staff />
      {err && <div className="error">{err}</div>}
      <section className="hero">
        <div className="kicker plain" style={{ color: "#C9C9CF" }}>Today{d ? ` · ${sgTime(d.now)}` : ""}</div>
        <h2 style={{ fontSize: 30 }}>{d ? `${d.attention.length} need attention` : "…"}</h2>
        <div className="sub">out of {d?.total ?? "…"} patients · pharmacy {d?.pharmacy_open ? "open" : "closed"}</div>
      </section>

      <Link to="/staff/enrol" className="card tap" style={{ minHeight: 64 }}>
        <span className="icon-circle dark" style={{ width: 44, height: 44, color: "#fff", fontSize: 26, fontWeight: 800 }}>+</span>
        <span className="grow t" style={{ fontSize: 17 }}>Enrol a patient at the counter</span>
      </Link>
      {/* Only urgent items need attention now; the rest can be cleared once or twice a day. */}
      {[["Urgent", d?.attention.filter((p) => p.alert.priority === 1) ?? []], ["Today", d?.attention.filter((p) => p.alert.priority !== 1) ?? []]].map(([label, list]) =>
        (list as D["attention"]).length === 0 ? null : (
          <div key={label as string} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="section-title">{label as string} <small>{label === "Urgent" ? "reply now" : "clear once or twice a day"}</small></div>
            {(list as D["attention"]).map((p) => (
        <div className="card" key={p.id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="row">
            <span style={{ width: 12, height: 12, borderRadius: 6, background: p.alert.priority === 1 ? "#C62828" : "#E8920C", flex: "none" }} />
            <span className="grow t">{p.name}</span>
            <span className="s" style={{ marginTop: 0 }}>{ago(p.alert.created_at, d?.now)}</span>
          </div>
          <div className="row">
            <span className="grow" style={{ fontSize: 16, color: "#3A3A40", fontWeight: p.alert.priority === 1 ? 800 : 500 }}>
              {p.alert.priority === 1 && <span className="tag red" style={{ marginRight: 8 }}>Urgent</span>}
              {p.alert.title}
              {p.alert_count > 1 && <span className="s" style={{ display: "inline" }}> · +{p.alert_count - 1} more</span>}
            </span>
            {p.week && (
              <span className="mini-dots" aria-label="Last 7 days">
                {p.week.map((x) => <i key={x.date} className={x.expected === 0 ? "n" : x.missed ? "m" : ""} />)}
              </span>
            )}
          </div>
          <div className="btn-row">
            <Link to={`/staff/patient/${p.id}`} className="btn primary small" style={{ flex: 1 }}>Reply</Link>
            <a href={`tel:${p.phone}`} className="btn soft small" style={{ flex: 1 }}>Call</a>
          </div>
        </div>
            ))}
          </div>
        ))}

      {d && d.clear.length > 0 && (
        <div className="card row">
          <Check size={28} />
          <span className="grow t" style={{ fontSize: 17 }}>{d.clear.length} patient{d.clear.length > 1 ? "s" : ""} all clear</span>
          <span className="s" style={{ marginTop: 0 }}>{d.clear.map((c) => c.name).join(", ")}</span>
        </div>
      )}

      <div className="demo-tools">
        <div className="caption" style={{ color: "#55555B" }}>Demo tools (for recording only)</div>
        <div className="btn-row">
          <button className="btn small outline" onClick={() => demo("/api/demo/set-time?hour=21&minute=30", "Clock set to 9:30 PM")}>Set 9:30 PM</button>
          <button className="btn small outline" onClick={() => demo("/api/demo/set-time?hour=14&minute=40", "Clock set to 2:40 PM")}>Set 2:40 PM</button>
          <button className="btn small outline" onClick={() => demo("/api/demo/advance", "Moved forward 1 day")}>+1 day</button>
          <button className="btn small outline" onClick={() => demo("/api/demo/reset", "Demo reset")}>Reset</button>
        </div>
      </div>
      {toast}
    </Screen>
  );
}

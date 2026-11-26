import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { get, Home as HomeData, PATIENT_ID, post, TimelineEntry } from "../../api";
import { Check, Chat, Chevron, Pill, SlotIcon } from "../../components/Icons";
import { LogoHeader, Nav, Screen, usePoll, useToast } from "../../components/Layout";
import { time12 } from "../../util";

export default function Home() {
  const [data, setData] = useState<HomeData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();
  const nav = useNavigate();

  usePoll(() => {
    get<HomeData>(`/api/patients/${PATIENT_ID}/home`).then((d) => { setData(d); setErr(null); }).catch((e) => setErr(e.message));
  }, 8000);

  async function took(e: TimelineEntry) {
    setBusy(true);
    try {
      await post(`/api/patients/${PATIENT_ID}/doses`, { medication_id: e.medication_id, slot: e.slot });
      setData(await get<HomeData>(`/api/patients/${PATIENT_ID}/home`));
      show("Well done! +2 points");
    } catch (x) {
      show((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen theme="navy" nav>
      <LogoHeader title="CareLoop" points={data?.patient.points} unread={data?.unread} />
      {err && <div className="error">Can't reach CareLoop right now. {err}</div>}
      {data && <DoseHero data={data} busy={busy} onTook={took} onScan={() => nav("/scan")} />}

      {data && data.timeline.length > 0 && (
        <>
          <div className="section-title">Today</div>
          <div className="card timeline">
            {data.timeline.map((e) => (
              <Link to={`/med/${e.medication_id}`} key={`${e.medication_id}-${e.slot}`} className={`tl-row ${e.status}`}>
                <span className={`tl-dot ${e.status}`}>
                  {e.status === "taken" && <Check size={24} />}
                  {e.status === "missed" && "!"}
                </span>
                <span className="tl-name">
                  {e.slot_label}
                  <span style={{ display: "block", fontSize: 13, fontWeight: 500, color: "#55555B" }}>
                    {e.drug_name} · {e.status === "missed" ? "missed" : e.dose_amount}
                  </span>
                </span>
                <span className="tl-time">{time12(e.time)}</span>
              </Link>
            ))}
          </div>
        </>
      )}

      {data && (
        <Link to="/messages" className="card tap">
          <span className="icon-circle dark">
            <Chat />
            {data.unread > 0 && <span className="count">{data.unread}</span>}
          </span>
          <span className="grow">
            <div className="t">Ask my pharmacist</div>
            <div className="s">
              {data.unread > 0 && data.last_from_pharmacist
                ? `${data.pharmacist.name} sent ${data.last_from_pharmacist.kind === "checkin" ? "a check-in" : "a message"}`
                : data.pharmacist.open ? `${data.pharmacist.name} is online now` : "Leave a message, any time"}
            </div>
          </span>
          <Chevron />
        </Link>
      )}
      <Nav unread={data?.unread} />
      {toast}
    </Screen>
  );
}

function DoseHero({ data, busy, onTook, onScan }: { data: HomeData; busy: boolean; onTook: (e: TimelineEntry) => void; onScan: () => void }) {
  const e = data.due ?? data.next;
  if (!data.timeline.length) {
    return (
      <section className="hero">
        <div className="kicker">Get started</div>
        <h2>Scan your first medicine label</h2>
        <p className="sub">We'll read it with you and explain it simply.</p>
        <button className="btn white" onClick={onScan}>Scan a label</button>
      </section>
    );
  }
  if (!e) {
    return (
      <section className="hero">
        <div className="kicker">All done today</div>
        <div className="row">
          <h2 className="grow">You've finished today's medicine</h2>
          <span className="hero-icon"><Check size={34} color="#22A06B" /></span>
        </div>
        <p className="sub">See you tomorrow morning.</p>
      </section>
    );
  }
  const isDue = data.due === e;
  return (
    <section className="hero">
      <div className="kicker">{isDue ? `Due now · ${time12(e.time)}` : `Next · ${time12(e.time)}`}</div>
      <div className="row">
        <h2 className="grow">{isDue ? `Time for your ${slotWord(e.slot)} medicine` : `Your ${slotWord(e.slot)} medicine`}</h2>
        <span className="hero-icon"><SlotIcon slot={e.slot} size={30} color={e.slot === "night" ? "#fff" : "#FFC857"} /></span>
      </div>
      <div className="row">
        <Pill size={44} />
        <div>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{e.drug_name} {e.strength}</div>
          <div className="sub">{e.dose_amount}{e.timing ? ` · ${e.timing.toLowerCase()}` : ""}</div>
        </div>
      </div>
      {isDue && (
        <button className="btn white" disabled={busy} onClick={() => onTook(e)}>
          <Check size={26} color="#111" /> I took it
        </button>
      )}
    </section>
  );
}

function slotWord(slot: string) {
  return { morning: "morning", noon: "afternoon", evening: "evening", night: "bedtime" }[slot] ?? "";
}

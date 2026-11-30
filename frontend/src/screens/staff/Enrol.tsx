import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get, post } from "../../api";
import { Check } from "../../components/Icons";
import { BackHeader, Screen, usePoll } from "../../components/Layout";

interface Code { token: string; code: string; expires_at: string; minutes: number; patient_id: number }

/** Staff, at the counter: create a one-time QR code that links the patient's phone to this care team. */
export default function Enrol() {
  const [patients, setPatients] = useState<{ id: number; name: string }[]>([]);
  const [pick, setPick] = useState<number | "new">("new");
  const [name, setName] = useState("");
  const [code, setCode] = useState<Code | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [linked, setLinked] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { get<{ id: number; name: string }[]>("/api/staff/patients").then(setPatients); }, []);

  usePoll(() => {
    if (!code || linked || expired) return;
    get<{ linked: boolean; expired: boolean }>(`/api/staff/enrol/${code.token}`).then((s) => {
      setLinked(s.linked);
      setExpired(s.expired);
    });
  }, 2000, [code?.token, linked, expired]);

  async function create() {
    setError(null);
    try {
      const c = await post<Code>("/api/staff/enrol", pick === "new" ? { name } : { patient_id: pick });
      setCode(c);
      setLinked(false);
      setExpired(false);
      // The link opens Dosely in the phone's browser; no app store needed.
      setQr(await QRCode.toDataURL(`${window.location.origin}/join/${c.token}`, { width: 560, margin: 1, color: { dark: "#17315C", light: "#FFFFFF" } }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const who = pick === "new" ? name : patients.find((p) => p.id === pick)?.name;

  return (
    <Screen theme="slate">
      <BackHeader caption="Staff view · At the counter" title="Enrol a patient" to="/staff" />
      {!code && (
        <>
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="t">Who is joining?</div>
            <select className="input" value={pick} onChange={(e) => setPick(e.target.value === "new" ? "new" : Number(e.target.value))}>
              <option value="new">New patient…</option>
              {patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {pick === "new" && <input className="input" placeholder="Patient's name" value={name} onChange={(e) => setName(e.target.value)} />}
            <p className="s">Offer Dosely to patients who would benefit most, such as new or several medicines, or limited English. Ask if they agree first.</p>
          </div>
          {error && <div className="error">{error}</div>}
          <div className="sticky-bottom">
            <button className="btn primary" disabled={pick === "new" && !name.trim()} onClick={create}>Show QR code</button>
          </div>
        </>
      )}

      {code && !linked && (
        <>
          <section className="hero center">
            <div className="kicker plain" style={{ color: "#C9C9CF" }}>Ask {who} to scan with their phone camera</div>
            {qr && <img src={qr} alt="QR code to join Dosely" style={{ width: 260, height: 260, borderRadius: 18, background: "#fff", padding: 12 }} />}
            <div className="sub">Or open {window.location.host}/join and type</div>
            <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: "0.25em" }}>{code.code}</div>
          </section>
          <p className="note">{expired ? "This code has expired." : `Works once. Expires in ${code.minutes} minutes.`}</p>
          <div className="sticky-bottom">
            <button className="btn outline" onClick={create}>New code</button>
          </div>
        </>
      )}

      {code && linked && (
        <>
          <section className="hero center" style={{ padding: 30 }}>
            <Check size={70} color="#22A06B" />
            <h2>{who}'s phone is linked</h2>
            <p className="sub">Next: help them add Dosely to their home screen, then scan each medicine together.</p>
          </section>
          <div className="sticky-bottom">
            <Link to={`/staff/patient/${code.patient_id}`} className="btn primary">Open {who}'s page</Link>
            <button className="btn outline" onClick={() => { setCode(null); setQr(null); setName(""); setPick("new"); }}>Enrol another patient</button>
          </div>
        </>
      )}
    </Screen>
  );
}

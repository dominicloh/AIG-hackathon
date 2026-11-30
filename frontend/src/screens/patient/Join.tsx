import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { post, Staff } from "../../api";
import { Check } from "../../components/Icons";
import { Screen, TeamAvatars } from "../../components/Layout";

interface Joined { patient_id: number; name: string; clinic: string; team: Staff[] }

/** Opened from the QR code at the counter (/join/<token>), or by typing the 6-digit code (/join). */
export default function Join() {
  const { token } = useParams();
  const [joined, setJoined] = useState<Joined | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);

  async function redeem(body: { token?: string; code?: string }) {
    setBusy(true);
    setError(null);
    try {
      const r = await post<Joined>("/api/join", body);
      localStorage.setItem("dosely.patient", String(r.patient_id));
      setJoined(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (token && !tried.current) {
      tried.current = true;
      redeem({ token });
    }
  }, [token]);

  if (joined) return <Welcome j={joined} />;

  return (
    <Screen theme="teal">
      <header className="header"><div className="titles"><div className="caption">Join your care team</div><h1 className="title">Welcome to Dosely</h1></div></header>
      {token && busy && <div className="card center"><div className="t">Linking your phone…</div></div>}
      {error && <div className="error">{error}</div>}
      {(!token || error) && (
        <>
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="t">Type the 6-digit code from the counter</div>
            <input className="input" inputMode="numeric" maxLength={6} placeholder="123456" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              style={{ fontSize: 32, letterSpacing: "0.3em", textAlign: "center", fontWeight: 800 }} />
            <button className="btn primary" disabled={code.length !== 6 || busy} onClick={() => redeem({ code })}>Join</button>
          </div>
          <p className="note">No code? Ask the staff at the counter where you collect your medicine.</p>
        </>
      )}
    </Screen>
  );
}

function Welcome({ j }: { j: Joined }) {
  const [installed, setInstalled] = useState(() => window.matchMedia?.("(display-mode: standalone)").matches);
  const prompt = (window as unknown as { __installPrompt?: { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } }).__installPrompt;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
  }

  return (
    <Screen theme="teal">
      <header className="header"><div className="titles"><div className="caption">You're connected</div><h1 className="title">Hello, {j.name}</h1></div></header>
      <section className="hero">
        <div className="row">
          <TeamAvatars names={j.team.map((t) => t.name)} size={48} />
          <span className="grow" />
          <Check size={40} color="#22A06B" />
        </div>
        <h2>You're linked to the care team at {j.clinic}</h2>
        <p className="sub">They'll get your questions, and check in if something looks unclear.</p>
      </section>

      <div className="section-title">Put Dosely on your home screen</div>
      {installed ? (
        <div className="card row"><Check size={28} /><span className="t" style={{ fontSize: 17 }}>Done. Open Dosely from its icon next time.</span></div>
      ) : prompt ? (
        <button className="btn outline" onClick={install}>Add Dosely to my home screen</button>
      ) : (
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {(ios
            ? ["Tap the Share button at the bottom of Safari", "Scroll down and tap “Add to Home Screen”", "Tap “Add”"]
            : ["Tap the ⋮ menu at the top right of Chrome", "Tap “Add to Home screen” or “Install app”", "Tap “Add”"]
          ).map((s, i) => (
            <div key={s} className="row"><span className="num" style={{ width: 34, height: 34, borderRadius: 17, background: "var(--c)", color: "#fff", display: "grid", placeItems: "center", fontWeight: 800, flex: "none" }}>{i + 1}</span><span style={{ fontSize: 17 }}>{s}</span></div>
          ))}
          <p className="note" style={{ textAlign: "left" }}>The staff at the counter can do this for you.</p>
        </div>
      )}

      <div className="sticky-bottom">
        <button className="btn primary" onClick={() => window.location.assign("/scan")}>Scan my first medicine</button>
        <button className="btn outline" onClick={() => window.location.assign("/")}>Go to home</button>
      </div>
    </Screen>
  );
}

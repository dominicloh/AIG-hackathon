import { ReactNode, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { post, ScanResult, url } from "../../api";
import { Check, Glass, Mark, Moon, Pill, SlotIcon, Sun } from "../../components/Icons";
import { BackHeader, Screen } from "../../components/Layout";

type Key = "dose_amount" | "timing" | "route" | "frequency";
const NOT_SURE = "__not_sure__";

const CHOICES: Record<Key, { title: string; options: string[] }> = {
  dose_amount: { title: "How much each time?", options: ["Half a tablet", "1 tablet", "2 tablets", "1 capsule", "2 capsules"] },
  timing: { title: "When in the day?", options: ["In the morning", "At noon", "In the evening", "Before bedtime", "Morning and night", "After meals"] },
  route: { title: "How is it taken?", options: ["By mouth", "On the skin", "In the eye", "Under the tongue"] },
  frequency: { title: "How often?", options: ["Once a day", "Twice a day", "3 times a day", "Only when needed"] },
};

/** Step 2: show what we read, let the patient fix anything, then confirm. */
export default function Confirm() {
  const nav = useNavigate();
  const scan = useMemo<ScanResult | null>(() => {
    try { return JSON.parse(sessionStorage.getItem("dosely.scan") || "null"); } catch { return null; }
  }, []);
  const [edits, setEdits] = useState<Partial<Record<Key | "drug_name", string>>>({});
  const [editing, setEditing] = useState<Key | "drug_name" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!scan) return <Navigate to="/scan" replace />;
  const f = scan.fields;

  const val = (k: Key | "drug_name") => (k in edits ? (edits[k] === NOT_SURE ? null : edits[k]!) : f[k].value);
  const state = (k: Key) => (k in edits ? (edits[k] === NOT_SURE ? "missing" : "edited") : f[k].status);

  async function confirm() {
    if (!val("drug_name")) { setEditing("drug_name"); return; }
    setBusy(true);
    try {
      const unclear = (["dose_amount", "timing", "frequency"] as Key[]).filter((k) => !val(k) || state(k) === "check");
      const r = await post<{ medication_id: number }>(`/api/scans/${scan!.scan_id}/confirm`, {
        drug_name: val("drug_name"), strength: f.strength.value, dose_amount: val("dose_amount"), route: val("route"),
        frequency: val("frequency"), timing: val("timing"), with_food: f.with_food.value, unclear,
      });
      sessionStorage.removeItem("dosely.scan");
      nav(`/med/${r.medication_id}?flow=1`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const problems = scan.quality.problems;
  const anyAmber = (["dose_amount", "timing", "route", "frequency"] as Key[]).some((k) => state(k) === "check" || state(k) === "missing");
  const slot = scan.slots[0] ?? "morning";

  return (
    <Screen theme="azure">
      <BackHeader caption="Step 2 of 4 · Confirm" title="Is this right?" to="/scan" />

      {scan.extractor === "stub" && (
        <div className="banner red"><Mark char="!" bg="#FDE2E2" fg="#C62828" /><div><div className="t">Sample reader is on</div>
          <div className="s">The AI is not connected, so this is the built-in sample label, not your photo. Add OPENAI_API_KEY to the backend and restart it.</div></div></div>
      )}
      {!scan.is_medication_label && (
        <div className="banner amber"><Mark char="!" /><div><div className="t">This doesn't look like a medicine label</div>
          <div className="s">Try again with the printed pharmacy label facing the camera.</div></div></div>
      )}
      {problems.length > 0 && (
        <div className="banner amber">
          <Mark char="!" />
          <div className="grow"><div className="t">Photo {problems.map((p) => ({ blurry: "looks blurry", dark: "is too dark", glare: "has glare" }[p] ?? p)).join(" and ")}</div><div className="s">A clearer photo reads better.</div></div>
          <button className="btn small outline" onClick={() => nav("/scan")}>Retake</button>
        </div>
      )}

      <button className="hero" style={{ flexDirection: "row", alignItems: "center", textAlign: "left" }} onClick={() => setEditing("drug_name")}>
        <img className="thumb" src={url(scan.thumb_url)} alt="Your label" />
        <div className="grow">
          <h2>{val("drug_name") ?? "Name not found"} {f.strength.value ?? ""}</h2>
          <div className="sub" style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: f.drug_name.status === "ok" ? "#22A06B" : "#F5B544" }} />
            {f.drug_name.status === "ok" ? "We read your label" : "Please check the name"}
          </div>
        </div>
      </button>

      <div className="section-title">How to take it</div>
      <div className="tiles">
        <Tile k="dose_amount" label="How much" value={val("dose_amount")} state={state("dose_amount")} reason={f.dose_amount.reason} icon={<Pill size={48} />} onTap={setEditing} />
        <Tile k="timing" label="When" value={val("timing")} state={state("timing")} reason={f.timing.reason}
          icon={val("timing") ? <SlotIcon slot={slot} size={40} /> : <Sun size={40} color="#B8B8BE" />} onTap={setEditing} />
        <Tile k="route" label="How" value={val("route")} state={state("route")} reason={f.route.reason} icon={<Glass size={40} />} onTap={setEditing} />
        <Tile k="frequency" label="How often" value={val("frequency")} state={state("frequency")} reason={f.frequency.reason} icon={<Moon size={36} />} onTap={setEditing} />
      </div>
      <p className="note">{anyAmber ? "Tap a yellow box to fill it in, or leave it and your pharmacist will check." : "Tap any box to change it."}</p>
      {scan.warnings.length > 0 && (
        <div className="card"><div className="t" style={{ fontSize: 16 }}>Label warnings</div>
          {scan.warnings.map((w) => <div key={w} className="s">• {w}</div>)}</div>
      )}
      {error && <div className="error">{error}</div>}

      <div className="sticky-bottom">
        <div className="btn-row">
          <button className="btn outline" style={{ flex: 1 }} onClick={() => nav("/scan")}>Scan again</button>
          <button className="btn primary" style={{ flex: 1.4 }} disabled={busy} onClick={confirm}>Looks right</button>
        </div>
      </div>

      {editing && (
        <Editor k={editing} current={val(editing)} onClose={() => setEditing(null)}
          onPick={(v) => { setEdits({ ...edits, [editing]: v }); setEditing(null); }} />
      )}
    </Screen>
  );
}

function Tile({ k, label, value, state, reason, icon, onTap }: {
  k: Key; label: string; value: string | null; state: string; reason: string | null; icon: ReactNode; onTap: (k: Key) => void;
}) {
  const amber = state === "check" || state === "missing";
  return (
    <button className={`tile ${state}`} onClick={() => onTap(k)}>
      {state === "edited" && <span className="corner"><Check size={20} /></span>}
      {amber && !value ? <Mark char="?" size={52} /> : icon}
      <span className="v">{value ?? "Not on label"}</span>
      <span className="k">{amber ? (value ? reason ?? "Please check" : label) : label}</span>
    </button>
  );
}

function Editor({ k, current, onPick, onClose }: { k: Key | "drug_name"; current: string | null; onPick: (v: string) => void; onClose: () => void }) {
  const [text, setText] = useState(current ?? "");
  if (k === "drug_name") {
    return (
      <div className="sheet-bg" onClick={onClose}>
        <div className="sheet" onClick={(e) => e.stopPropagation()}>
          <h3>Medicine name</h3>
          <input className="input" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
          <button className="btn primary" disabled={!text.trim()} onClick={() => onPick(text.trim())}>Save</button>
        </div>
      </div>
    );
  }
  const c = CHOICES[k];
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h3>{c.title}</h3>
        {c.options.map((o) => (
          <button key={o} className={`opt ${o === current ? "on" : ""}`} onClick={() => onPick(o)}>{o}</button>
        ))}
        <button className="opt" onClick={() => onPick(NOT_SURE)}>I'm not sure: ask my pharmacist</button>
      </div>
    </div>
  );
}

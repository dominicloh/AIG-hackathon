import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Explain, get, Medication, url } from "../../api";
import { CHOICES, Key } from "../../choices";
import { Bell, Pill, SlotIcon, Speaker } from "../../components/Icons";
import { BackHeader, Screen } from "../../components/Layout";
import { LANGS, prefLang } from "../../lang";
import { speak, time12 } from "../../util";

/** Step 3: explain the confirmed medicine simply, read aloud, in the patient's own language (English one tap away). */
export default function Medicine() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const flow = params.get("flow") === "1";
  const nav = useNavigate();
  const [med, setMed] = useState<Medication | null>(null);
  const [ex, setEx] = useState<Explain | null>(null);
  const pref = prefLang();
  const [lang, setLang] = useState(pref);
  const [moreLangs, setMoreLangs] = useState(false);
  // Her language first, then English. The other languages stay one tap away under "More".
  const shown = moreLangs ? LANGS : LANGS.filter(([k]) => k === pref || k === "en").sort(([a]) => (a === pref ? -1 : 1));
  const [remind, setRemind] = useState(() => localStorage.getItem(`dosely.remind.${id}`) !== "off");
  // Editing and removing: changes are staged, then confirmed, and the care team is told.
  const [editOpen, setEditOpen] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<Key | "drug_name", string>>>({});
  const [picking, setPicking] = useState<Key | null>(null);
  const [confirmSave, setConfirmSave] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [saving, setSaving] = useState(false);

  async function saveEdits() {
    setSaving(true);
    try {
      const r = await fetch(url(`/api/medications/${id}`), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      if (r.ok) setMed(await r.json());
      get<Explain>(`/api/medications/${id}/explain?lang=${lang}`).then(setEx);
      setDraft({}); setConfirmSave(false); setEditOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setSaving(true);
    await fetch(url(`/api/medications/${id}`), { method: "DELETE" });
    nav("/", { replace: true });
  }

  useEffect(() => { get<Medication>(`/api/medications/${id}`).then(setMed); }, [id]);
  useEffect(() => {
    get<Explain>(`/api/medications/${id}/explain?lang=${lang}`).then(setEx);
  }, [id, lang]);

  function toggleRemind() {
    const on = !remind;
    setRemind(on);
    localStorage.setItem(`dosely.remind.${id}`, on ? "on" : "off");
    if (on && "Notification" in window && Notification.permission === "default") Notification.requestPermission();
  }

  const slots = med?.slot_details ?? [];
  const times = slots.map((s) => time12(s.time)).join(" and ");
  return (
    <Screen theme="azure">
      <BackHeader caption={flow ? "Step 3 of 4 · Learn" : "Your medicine"} title={med?.drug_name ?? "Your medicine"} to={flow ? undefined : "/"} />
      <div className="pills" role="tablist" style={{ gridTemplateColumns: moreLangs ? "repeat(4, 1fr)" : `repeat(${shown.length}, 1fr) auto` }}>
        {shown.map(([k, label]) => (
          <button key={k} className={`pill ${lang === k ? "on" : ""}`} onClick={() => setLang(k)} lang={k} aria-pressed={lang === k}>{label}</button>
        ))}
        {!moreLangs && <button className="pill" style={{ padding: "0 16px" }} onClick={() => setMoreLangs(true)} aria-label="More languages">More</button>}
      </div>

      <section className="hero">
        <div className="row">
          <Pill size={48} />
          <h2>{med ? `${med.drug_name} ${med.strength ?? ""}` : "…"}</h2>
        </div>
        {ex && (
          <div key={ex.lang} lang={ex.lang} className="fade-in" style={{ display: "flex", flexDirection: "column", gap: 10, minHeight: 170 }}>
            <p style={{ opacity: 0.9 }}>{ex.purpose}</p>
            <p style={{ fontWeight: 800, fontSize: 20 }}>{ex.instruction}</p>
            {ex.lines.slice(2).map((l) => <p key={l} style={{ opacity: 0.9 }}>{l}</p>)}
          </div>
        )}
        <button className="btn white small" style={{ alignSelf: "flex-start", height: 46 }} onClick={() => ex && speak(ex.speech, ex.lang)}>
          <Speaker /> Listen
        </button>
        {ex && !ex.reviewed && <div className="sub" style={{ fontSize: 12 }}>Translation still being checked by a native speaker.</div>}
      </section>

      {med?.unclear.length ? (
        <div className="banner amber"><div><div className="t">Your care team will check this label</div>
          <div className="s">The label did not say {med.unclear.map((u) => ({ frequency: "how often", dose_amount: "how much", timing: "when" }[u] ?? u)).join(", ")}. We used the closest time for now.</div></div></div>
      ) : null}

      {slots.length > 0 && (
        <>
          <div className="section-title">Your day</div>
          <div className="card tap">
            <span className="icon-circle dark"><SlotIcon slot={slots[0].slot} size={28} color="#fff" /></span>
            <span className="grow">
              <div className="t">{slots.length === 1 ? `Every ${slots[0].label.toLowerCase() === "night" ? "night" : slots[0].label.toLowerCase()}` : `${slots.length} times a day`}</div>
              <div className="s">{times} · {med?.dose_amount}</div>
            </span>
          </div>
          <button className="card tap" onClick={toggleRemind} style={{ minHeight: 64 }}>
            <Bell />
            <span className="grow t" style={{ fontSize: 17 }}>Remind me at {times}</span>
            <span className={`toggle ${remind ? "on" : ""}`} />
          </button>
        </>
      )}

      {!flow && med && (
        <div className="btn-row">
          <button className="btn outline small" style={{ flex: 1, height: 52 }} onClick={() => { setDraft({}); setEditOpen(true); }}>Edit details</button>
          <button className="btn outline small" style={{ flex: 1, height: 52, color: "#B42318", borderColor: "#F3B4B4" }} onClick={() => setConfirmRemove(true)}>Remove</button>
        </div>
      )}

      {editOpen && med && (
        <div className="sheet-bg" onClick={() => setEditOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Edit {med.drug_name}</h3>
            <input className="input" value={draft.drug_name ?? med.drug_name} onChange={(e) => setDraft({ ...draft, drug_name: e.target.value })} aria-label="Medicine name" />
            {(["dose_amount", "timing", "frequency"] as Key[]).map((k) => (
              <button key={k} className="opt" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }} onClick={() => setPicking(k)}>
                <span style={{ color: "#55555B", fontWeight: 600 }}>{CHOICES[k].label}</span>
                <span>{draft[k] ?? med[k] ?? "Not set"}{draft[k] ? " •" : ""}</span>
              </button>
            ))}
            <button className="btn primary" disabled={!Object.keys(draft).length} onClick={() => setConfirmSave(true)}>Save changes</button>
          </div>
        </div>
      )}
      {picking && (
        <div className="sheet-bg" style={{ zIndex: 45 }} onClick={() => setPicking(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>{CHOICES[picking].title}</h3>
            {CHOICES[picking].options.map((o) => (
              <button key={o} className={`opt ${(draft[picking] ?? med?.[picking]) === o ? "on" : ""}`} onClick={() => { setDraft({ ...draft, [picking]: o }); setPicking(null); }}>{o}</button>
            ))}
          </div>
        </div>
      )}
      {confirmSave && (
        <div className="sheet-bg" style={{ zIndex: 46 }} onClick={() => setConfirmSave(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Save these changes?</h3>
            <p className="s">Only change it if your label or your doctor says so. Your care team will be told, so they can check.</p>
            <button className="btn primary" disabled={saving} onClick={saveEdits}>Yes, save</button>
            <button className="btn outline" onClick={() => setConfirmSave(false)}>Cancel</button>
          </div>
        </div>
      )}
      {confirmRemove && med && (
        <div className="sheet-bg" onClick={() => setConfirmRemove(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Remove {med.drug_name}?</h3>
            <p className="s">You won't get reminders for it any more. Your care team will be told, in case you stopped it by mistake.</p>
            <button className="btn primary" style={{ background: "#B42318", boxShadow: "none" }} disabled={saving} onClick={remove}>Yes, remove it</button>
            <button className="btn outline" onClick={() => setConfirmRemove(false)}>Keep it</button>
          </div>
        </div>
      )}

      <div className="sticky-bottom">
        <button className="btn primary" onClick={() => nav(`/med/${id}/check${flow ? "?flow=1" : ""}`)}>
          {flow ? "Next: quick check" : "Do a quick check"}
        </button>
      </div>
    </Screen>
  );
}

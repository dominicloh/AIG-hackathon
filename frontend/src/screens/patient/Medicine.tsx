import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Explain, get, Medication } from "../../api";
import { Bell, Pill, SlotIcon, Speaker } from "../../components/Icons";
import { BackHeader, Screen } from "../../components/Layout";
import { speak, time12 } from "../../util";

const LANGS = [["en", "English"], ["zh", "中文"], ["ms", "Melayu"], ["ta", "தமிழ்"]];

/** Step 3: explain the confirmed medicine simply, read aloud, in 4 languages. */
export default function Medicine() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const flow = params.get("flow") === "1";
  const nav = useNavigate();
  const [med, setMed] = useState<Medication | null>(null);
  const [ex, setEx] = useState<Explain | null>(null);
  const [lang, setLang] = useState(() => localStorage.getItem("dosely.lang") || "en");
  const [remind, setRemind] = useState(() => localStorage.getItem(`dosely.remind.${id}`) !== "off");

  useEffect(() => { get<Medication>(`/api/medications/${id}`).then(setMed); }, [id]);
  useEffect(() => {
    localStorage.setItem("dosely.lang", lang);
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
      <div className="pills" role="tablist">
        {LANGS.map(([k, label]) => (
          <button key={k} className={`pill ${lang === k ? "on" : ""}`} onClick={() => setLang(k)} lang={k} aria-pressed={lang === k}>{label}</button>
        ))}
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
      {med?.unclear.length ? (
        <div className="banner amber"><div><div className="t">Your pharmacist will check this label</div>
          <div className="s">The label did not say {med.unclear.map((u) => ({ frequency: "how often", dose_amount: "how much", timing: "when" }[u] ?? u)).join(", ")}. We used the closest time for now.</div></div></div>
      ) : null}

      <div className="sticky-bottom">
        <button className="btn primary" onClick={() => nav(`/med/${id}/check${flow ? "?flow=1" : ""}`)}>
          {flow ? "Next: quick check" : "Do a quick check"}
        </button>
      </div>
    </Screen>
  );
}

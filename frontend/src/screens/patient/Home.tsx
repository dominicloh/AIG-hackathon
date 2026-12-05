import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { get, Home as HomeData, PATIENT_ID, post, TimelineEntry } from "../../api";
import { Check, Chat, Chevron, Globe, Pill, SlotIcon } from "../../components/Icons";
import { LogoHeader, Nav, Screen, usePoll, useToast } from "../../components/Layout";
import { langName, LANGS, setPrefLang, useLang } from "../../lang";
import { time12 } from "../../util";

const SLOT_WORD: Record<string, string> = { morning: "morning", noon: "afternoon", evening: "evening", night: "bedtime" };

interface Group { slot: string; label: string; time: string; entries: TimelineEntry[]; state: "taken" | "missed" | "due" | "upcoming" | "mixed" }

/** Doses grouped by time of day, in order. */
function groupBySlot(timeline: TimelineEntry[]): Group[] {
  const map = new Map<string, Group>();
  for (const e of timeline) {
    const g = map.get(e.slot) ?? { slot: e.slot, label: e.slot_label, time: e.time, entries: [], state: "upcoming" as const };
    g.entries.push(e);
    map.set(e.slot, g);
  }
  return [...map.values()].map((g) => {
    const s = new Set(g.entries.map((e) => e.status));
    const state = s.has("due") ? "due" : s.size === 1 ? ([...s][0] as Group["state"]) : s.has("upcoming") ? "upcoming" : "mixed";
    return { ...g, state };
  });
}

/** Minutes from the server's "now" to a dose time today. Uses Singapore time, like the backend. */
function minutesUntil(date: string, hhmm: string, nowIso: string) {
  return Math.round((new Date(`${date}T${hhmm}:00+08:00`).getTime() - new Date(nowIso).getTime()) / 60000);
}

function countdownText(min: number) {
  const a = Math.abs(min);
  const t = a >= 60 ? `${Math.floor(a / 60)} hr${a % 60 ? ` ${a % 60} min` : ""}` : `${a} min`;
  if (min > 0) return `in ${t}`;
  if (min > -15) return "Now";
  return `${t} late`;
}

export default function Home() {
  const [data, setData] = useState<HomeData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lang, t] = useLang();
  const [langOpen, setLangOpen] = useState(false);
  const { toast, show } = useToast();
  // The doses just marked, so the patient can undo a mistaken tap for a few seconds.
  const [undo, setUndo] = useState<{ entries: { medication_id: number; slot: string }[]; date?: string } | null>(null);
  const nav = useNavigate();
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(t);
  }, [undo]);

  usePoll(() => {
    get<HomeData>(`/api/patients/${PATIENT_ID}/home`).then((d) => { setData(d); setErr(null); }).catch((e) => setErr(e.message));
  }, 8000);

  async function took(entries: { medication_id: number; slot: string }[], date?: string) {
    setBusy(true);
    try {
      for (const e of entries) await post(`/api/patients/${PATIENT_ID}/doses`, { medication_id: e.medication_id, slot: e.slot, date });
      setData(await get<HomeData>(`/api/patients/${PATIENT_ID}/home`));
      setUndo({ entries, date });
    } catch (x) {
      show((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function undoTook() {
    if (!undo) return;
    const u = undo;
    setUndo(null);
    try {
      for (const e of u.entries) await post(`/api/patients/${PATIENT_ID}/doses/undo`, { medication_id: e.medication_id, slot: e.slot, date: u.date });
      setData(await get<HomeData>(`/api/patients/${PATIENT_ID}/home`));
      show("Undone");
    } catch (x) {
      show((x as Error).message);
    }
  }

  const groups = data ? groupBySlot(data.timeline) : [];
  return (
    <Screen theme="navy" nav>
      <LogoHeader title="Dosely" points={data?.patient.points} unread={data?.unread} />
      {err && <div className="error">Can't reach Dosely right now. {err}</div>}
      {data && <DoseHero data={data} groups={groups} busy={busy} onTook={took} onScan={() => nav("/scan")} t={t} />}

      <button className="card tap lang-row" onClick={() => setLangOpen(true)}>
        <span className="icon-circle" style={{ background: "#EAF1FF", color: "#1E4E8C" }}><Globe size={24} /></span>
        <span className="grow">
          <div className="s" style={{ marginTop: 0 }}>{t("Explain my medicine in")}</div>
          <div className="t" lang={lang}>{langName(lang)}</div>
        </span>
        <Chevron />
      </button>
      {langOpen && (
        <div className="sheet-bg" onClick={() => setLangOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>{t("Explain my medicine in")}</h3>
            <p className="s" style={{ marginTop: -4 }}>{t("English stays one tap away. You can change this any time.")}</p>
            {LANGS.map(([k, name, en]) => (
              <button key={k} lang={k} className={`opt ${lang === k ? "on" : ""}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                onClick={() => { setPrefLang(k); setLangOpen(false); }}>
                <span>{name}</span>{k !== "en" && <span style={{ fontWeight: 600, opacity: 0.7, fontSize: 15 }}>{en}</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {data && data.checks_due.length > 0 && (
        <Link to={`/med/${data.checks_due[0].medication_id}/check`} className="card tap" style={{ outline: "2.5px solid #5B3FD0" }}>
          <span className="icon-circle" style={{ background: "#F3EFFE", fontSize: 26, fontWeight: 800, color: "#5B3FD0" }}>?</span>
          <span className="grow">
            <div className="t">Quick check: {data.checks_due[0].drug_name}</div>
            <div className="s">{{ new: "2 short questions about this medicine", retry: "Let's try again, it helps you remember", weekly: "A quick weekly check, under a minute" }[data.checks_due[0].reason]}</div>
          </span>
          <Chevron />
        </Link>
      )}

      {data && data.yesterday_unmarked.length > 0 && (
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="t" style={{ fontSize: 17 }}>Did you take these yesterday?</div>
          {data.yesterday_unmarked.map((y) => (
            <div key={`${y.medication_id}-${y.slot}`} className="row">
              <SlotIcon slot={y.slot} size={24} color={y.slot === "night" ? "#4F46E5" : undefined} />
              <span className="grow"><b>{y.drug_name}</b><div className="s" style={{ marginTop: 0 }}>{y.slot_label}, {time12(y.time)} · not marked</div></span>
              <button className="status mark" disabled={busy} onClick={() => took([y], y.date)}>I took it</button>
            </div>
          ))}
        </div>
      )}

      {groups.length > 0 && <div className="section-title">{t("Today")} <small>{groups.filter((g) => g.state === "taken").length} of {groups.length} done</small></div>}
      {groups.length > 0 && (
        <div className="stagger" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {groups.map((g) => <SlotCard key={g.slot} g={g} busy={busy} onTook={took} t={t} />)}
        </div>
      )}

      {data && (
        <Link to="/messages" className="card tap">
          <span className="icon-circle dark">
            <Chat />
            {data.unread > 0 && <span className="count">{data.unread}</span>}
          </span>
          <span className="grow">
            <div className="t">{t("Ask my care team")}</div>
            <div className="s">
              {data.unread > 0 && data.last_from_pharmacist
                ? `${data.last_from_pharmacist.sender_name ?? "Your care team"} sent ${data.last_from_pharmacist.kind === "checkin" ? "a check-in" : "a message"}`
                : t(data.pharmacist.open ? "Your care team is online now" : "Leave a message, any time")}
            </div>
          </span>
          <Chevron />
        </Link>
      )}
      <Nav unread={data?.unread} />
      {undo && (
        <div className="undo-bar" role="status">
          <Check size={22} /> Nice work! +{2 * undo.entries.length} points
          <button onClick={undoTook}>Undo</button>
        </div>
      )}
      {toast}
    </Screen>
  );
}

function SlotCard({ g, busy, onTook, t }: { g: Group; busy: boolean; onTook: (e: TimelineEntry[]) => void; t: (s: string) => string }) {
  const label = t({ taken: "Done", missed: "Not marked", due: "Take now", upcoming: "Later", mixed: "Partly done" }[g.state]);
  return (
    <div className={`slot-card slot-${g.slot} ${g.state === "due" ? "now" : ""} ${g.state === "taken" ? "past" : ""}`}>
      <div className="slot-head">
        <span className="slot-icon"><SlotIcon slot={g.slot} size={28} color={g.slot === "night" ? "#4F46E5" : undefined} /></span>
        <div className="grow">
          <div className="name">{g.label}</div>
          <div className="time">{time12(g.time)}</div>
        </div>
        {g.state === "due" ? (
          <button className="status due" disabled={busy} onClick={() => onTook(g.entries.filter((e) => e.status === "due"))}>{t("Take now")}</button>
        ) : g.entries.some((e) => e.status === "missed") ? (
          <button className="status mark" disabled={busy} onClick={() => onTook(g.entries.filter((e) => e.status === "missed"))}>I took it earlier</button>
        ) : (
          <span className={`status ${g.state === "mixed" ? "upcoming" : g.state}`}>
            {g.state === "taken" && <Check size={16} />}
            {label}
          </span>
        )}
      </div>
      {g.entries.map((e) => (
        <Link to={`/med/${e.medication_id}`} key={`${e.medication_id}-${e.slot}`} className="slot-med">
          <Pill size={26} />
          <span className="n">{e.drug_name}<div className="d">{e.dose_amount ?? "Dose not confirmed"}{e.status === "missed" ? " · not marked as taken" : e.status === "taken" ? " · taken" : ""}</div></span>
          {e.status === "taken" && <Check size={22} />}
          <Chevron size={16} />
        </Link>
      ))}
    </div>
  );
}

function DoseHero({ data, groups, busy, onTook, onScan, t }: {
  data: HomeData; groups: Group[]; busy: boolean; onTook: (e: TimelineEntry[]) => void; onScan: () => void; t: (s: string) => string;
}) {
  if (!data.timeline.length) {
    return (
      <section className="hero">
        <div className="kicker">{t("Get started")}</div>
        <h2>{t("Scan your first medicine label")}</h2>
        <p className="sub">{t("We'll read it with you and explain it simply.")}</p>
        <button className="btn white" onClick={onScan}>{t("Scan a label")}</button>
      </section>
    );
  }
  const g = groups.find((x) => x.state === "due") ?? groups.find((x) => x.state === "upcoming" || x.state === "mixed");
  const unmarked = !g ? groups.find((x) => x.entries.some((e) => e.status === "missed")) : undefined;
  if (!g && unmarked) {
    const todo = unmarked.entries.filter((e) => e.status === "missed");
    return (
      <section className="hero">
        <div className="row between">
          <div className="kicker">Not marked yet · {time12(unmarked.time)}</div>
          <span className="hero-icon" style={{ width: 46, height: 46 }}><SlotIcon slot={unmarked.slot} size={26} color={unmarked.slot === "night" ? "#fff" : "#FFC857"} /></span>
        </div>
        <h2>Did you take your {SLOT_WORD[unmarked.slot]} medicine?</h2>
        {todo.map((e) => (
          <div key={e.medication_id} className="hero-med">
            <Pill size={36} />
            <div className="grow"><div style={{ fontWeight: 700, fontSize: 17 }}>{e.drug_name} {e.strength}</div><div className="sub">{e.dose_amount}</div></div>
          </div>
        ))}
        <button className="btn white" disabled={busy} onClick={() => onTook(todo)}>
          <Check size={26} color="#111" /> Yes, I took it
        </button>
        <p className="sub">Missed it, or not sure what to do now? Ask your care team.</p>
      </section>
    );
  }
  if (!g) {
    return (
      <section className="hero">
        <div className="kicker">{t("All done today")}</div>
        <div className="row">
          <h2 className="grow">{t("You've taken today's medicine")}</h2>
          <span className="hero-icon"><Check size={34} color="#22A06B" /></span>
        </div>
        <p className="sub">{data.encouragement}</p>
      </section>
    );
  }
  const isDue = g.state === "due";
  const mins = minutesUntil(data.date, g.time, data.now);
  const todo = g.entries.filter((e) => e.status === (isDue ? "due" : "upcoming"));
  return (
    <section className="hero">
      <div className="row between">
        <div className="kicker">{t(isDue ? "Due now" : "Next dose")}</div>
        <span className="hero-icon" style={{ width: 46, height: 46 }}><SlotIcon slot={g.slot} size={26} color={g.slot === "night" ? "#fff" : "#FFC857"} /></span>
      </div>
      <div className="when">
        <span className="big">{time12(g.time)}</span>
        <span className={`countdown ${mins <= 0 && mins > -15 ? "now" : mins <= -15 ? "late" : ""}`}>{countdownText(mins)}</span>
      </div>
      <h2 style={{ fontSize: 21 }}>Your {SLOT_WORD[g.slot]} medicine{todo.length > 1 ? "s" : ""}</h2>
      {g.entries.map((e) => (
        <div key={e.medication_id} className={`hero-med ${e.status === "taken" ? "taken" : ""}`}>
          <Pill size={36} />
          <div className="grow">
            <div style={{ fontWeight: 700, fontSize: 17 }}>{e.drug_name} {e.strength}</div>
            <div className="sub">{e.dose_amount ?? "Dose not confirmed"}{e.timing ? ` · ${e.timing.toLowerCase()}` : ""}</div>
          </div>
          {e.status === "taken" && <Check size={24} />}
        </div>
      ))}
      {isDue && todo.length > 0 && (
        <button className="btn white" disabled={busy} onClick={() => onTook(todo)}>
          <Check size={26} color="#111" /> {t(todo.length > 1 ? "I took them" : "I took it")}
        </button>
      )}
    </section>
  );
}

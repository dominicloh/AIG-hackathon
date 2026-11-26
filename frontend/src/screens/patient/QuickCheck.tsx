import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { get, Medication, post, QResult, Question } from "../../api";
import { Chat, Check, Mic, OptionIcon, Star } from "../../components/Icons";
import { BackHeader, Screen } from "../../components/Layout";
import { canListen, listen } from "../../util";

/** Step 4: teach-back. The patient answers in their own words or taps; wrong or unsure answers reach the pharmacist. */
export default function QuickCheck() {
  const { id } = useParams();
  const nav = useNavigate();
  const [med, setMed] = useState<Medication | null>(null);
  const [qs, setQs] = useState<Question[]>([]);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<QResult[] | null>(null);
  const [passed, setPassed] = useState(false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);

  useEffect(() => {
    get<Medication>(`/api/medications/${id}`).then(setMed);
    get<{ questions: Question[] }>(`/api/medications/${id}/quickcheck`).then((r) => setQs(r.questions));
  }, [id]);

  async function choose(q: Question, optionId: string) {
    const next = { ...answers, [q.id]: optionId };
    setAnswers(next);
    setHeard(null);
    if (i + 1 < qs.length) {
      setTimeout(() => setI(i + 1), 250);
      return;
    }
    const r = await post<{ passed: boolean; results: QResult[] }>(`/api/medications/${id}/quickcheck`, { answers: next });
    setPassed(r.passed);
    setResults(r.results);
  }

  function voice(q: Question) {
    setListening(true);
    setHeard(null);
    listen((text) => {
      setHeard(text);
      const match = matchSpoken(text, q);
      if (match) choose(q, match);
    }, () => setListening(false));
  }

  if (results) return passed ? <Passed med={med} /> : <Review med={med} qs={qs} results={results} onDone={() => nav("/")} />;

  const q = qs[i];
  return (
    <Screen theme="purple">
      <BackHeader caption="Step 4 of 4 · Quick check" title="Quick check" />
      <section className="hero">
        <div className="kicker plain">Question {Math.min(i + 1, qs.length || 1)} of {qs.length || "…"}</div>
        <h2 style={{ fontSize: 27 }}>{q?.prompt ?? "Getting your questions…"}</h2>
        <div className="progress"><div style={{ width: `${qs.length ? ((i + (answers[q?.id] ? 1 : 0)) / qs.length) * 100 : 0}%` }} /></div>
      </section>
      {q?.options.map((o) => (
        <button key={o.id} className={`answer ${answers[q.id] === o.id ? "selected" : ""}`} onClick={() => choose(q, o.id)}>
          <span className="icon-circle"><OptionIcon name={o.icon} /></span>
          <span className="grow">
            <div className="t">{o.label}</div>
            {o.sub && <div className="s">{o.sub}</div>}
          </span>
        </button>
      ))}
      {q && canListen && (
        <button className="btn outline" style={{ height: 64 }} onClick={() => voice(q)} disabled={listening}>
          <Mic /> {listening ? "Listening…" : "Answer with my voice"}
        </button>
      )}
      {heard && <p className="note">You said “{heard}”. {matchSpoken(heard, q) ? "" : "Please tap your answer."}</p>}
      <p className="note">There's no wrong answer here. It helps your pharmacist know what to explain.</p>
    </Screen>
  );
}

/** Very small matcher for spoken answers. Anything unclear asks the patient to tap instead. */
function matchSpoken(text: string, q: Question): string | null {
  const t = text.toLowerCase();
  const words: Record<string, RegExp> = {
    morning: /morning|breakfast|wake/, noon: /noon|lunch|afternoon/, evening: /evening|dinner/,
    night: /night|bed|sleep/, prn: /pain|need|hurt/, not_sure: /not sure|don't know|dont know|no idea/,
    with_food: /with food|eat|meal/, empty: /empty|before food|before eating/,
  };
  for (const o of q.options) {
    if (o.id === "not_sure" && words.not_sure.test(t)) return o.id;
    const parts = o.id.split("+");
    if (parts.every((p) => words[p]?.test(t))) return o.id;
    const n = o.label.match(/^(\d|Half)/i)?.[1]?.toLowerCase();
    if (n) {
      const spoken = { "1": /\b(1|one)\b/, "2": /\b(2|two)\b/, half: /half/ }[n];
      if (spoken?.test(t)) return o.id;
    }
  }
  return null;
}

function Passed({ med }: { med: Medication | null }) {
  return (
    <Screen theme="purple">
      <BackHeader caption="Step 4 of 4 · Done" title="All correct" to="/" />
      <section className="hero center" style={{ padding: 32 }}>
        <Check size={72} color="#22A06B" />
        <h2>You know how to take {med?.drug_name}</h2>
        <p className="sub">Your pharmacist can see you did the check.</p>
        <span className="chip" style={{ color: "#111" }}><Star /> +10 points</span>
      </section>
      <div className="sticky-bottom"><Link to="/" className="btn primary">Done</Link></div>
    </Screen>
  );
}

function Review({ med, qs, results, onDone }: { med: Medication | null; qs: Question[]; results: QResult[]; onDone: () => void }) {
  const wrong = results.filter((r) => r.result !== "correct");
  return (
    <Screen theme="purple">
      <BackHeader caption="Step 4 of 4 · Let's review" title="Let's check together" to="/" />
      {results.map((r) => {
        const q = qs.find((x) => x.id === r.id)!;
        const picked = q.options.find((o) => o.id === r.answer);
        const right = q.options.find((o) => o.id === r.correct);
        return (
          <div key={r.id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="section-title" style={{ fontSize: 17 }}>{r.prompt}</div>
            {r.result === "correct" ? (
              <div className="answer correct"><span className="icon-circle"><OptionIcon name={right?.icon} /></span>
                <span className="grow t">{right?.label}</span><Check size={28} /></div>
            ) : (
              <>
                {picked && picked.id !== "not_sure" && (
                  <div className="answer wrong muted"><span className="icon-circle"><OptionIcon name={picked.icon} /></span>
                    <span className="grow"><div className="t">{picked.label}</div><div className="s">Your answer</div></span></div>
                )}
                <div className="answer correct"><span className="icon-circle"><OptionIcon name={right?.icon} /></span>
                  <span className="grow"><div className="t">{right?.label}</div><div className="s">{right?.sub ?? "The right answer"}</div></span><Check size={28} /></div>
              </>
            )}
          </div>
        );
      })}
      <div className="card">
        <div className="t">Your pharmacist has been told</div>
        <div className="s">They may message you to explain {wrong.length > 1 ? "these" : "this"}. You can also ask now.</div>
      </div>
      <div className="sticky-bottom">
        <Link to={`/ask?topic=how_to_take&text=${encodeURIComponent(`I'm not sure how to take ${med?.drug_name ?? "my medicine"}.`)}`} className="btn outline">
          <Chat color="#111" size={24} /> Ask my pharmacist
        </Link>
        <button className="btn primary" onClick={onDone}>Got it</button>
      </div>
    </Screen>
  );
}

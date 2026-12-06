import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { get, Medication, post, QResult, Question } from "../../api";
import { Chat, Check, Cross, Mic, OptionIcon, Star } from "../../components/Icons";
import { BackHeader, Screen } from "../../components/Layout";
import { canListen, listen } from "../../util";

/** Step 4: teach-back. One question at a time: tap an answer, see straight away if it was right
 *  (green) or wrong (red, with the right answer shown in green), then Continue.
 *  The app shows the right answer straight away. The care team is only told if the patient is still
 *  wrong on a later check of the same medicine. */
export default function QuickCheck() {
  const { id } = useParams();
  const nav = useNavigate();
  const [med, setMed] = useState<Medication | null>(null);
  const [qs, setQs] = useState<Question[]>([]);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<QResult | null>(null);
  const [results, setResults] = useState<QResult[]>([]);
  const [finished, setFinished] = useState<{ passed: boolean; told: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);

  useEffect(() => {
    get<Medication>(`/api/medications/${id}`).then(setMed);
    get<{ questions: Question[] }>(`/api/medications/${id}/quickcheck`).then((r) => setQs(r.questions));
  }, [id]);

  const q = qs[i];
  const last = i + 1 >= qs.length;

  async function choose(optionId: string) {
    if (!q || feedback || busy) return;
    setBusy(true);
    setHeard(null);
    try {
      const r = await post<QResult>(`/api/medications/${id}/quickcheck/answer`, { question_id: q.id, answer: optionId });
      setAnswers((a) => ({ ...a, [q.id]: optionId }));
      setFeedback(r);
      setResults((x) => [...x.filter((y) => y.id !== r.id), r]);
      if ("vibrate" in navigator) navigator.vibrate(r.result === "correct" ? 30 : [40, 60, 40]);
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    if (!last) {
      setFeedback(null);
      setI(i + 1);
      return;
    }
    setBusy(true);
    try {
      // Save the whole check; the care team is told only if this medicine was already checked before.
      const r = await post<{ passed: boolean; results: QResult[]; care_team_told: boolean }>(`/api/medications/${id}/quickcheck`, { answers });
      setResults(r.results);
      setFinished({ passed: r.passed, told: r.care_team_told });
    } finally {
      setBusy(false);
    }
  }

  function voice() {
    if (!q) return;
    setListening(true);
    setHeard(null);
    listen((text) => {
      setHeard(text);
      const match = matchSpoken(text, q);
      if (match) choose(match);
    }, () => setListening(false));
  }

  if (finished) return <Summary med={med} qs={qs} results={results} passed={finished.passed} told={finished.told} onDone={() => nav("/")} />;

  const done = i + (feedback ? 1 : 0);
  return (
    <Screen theme="purple">
      <BackHeader caption="Step 4 of 4 · Quick check" title="Quick check" />
      <section className="hero">
        <div className="kicker plain">Question {Math.min(i + 1, qs.length || 1)} of {qs.length || "…"}</div>
        <h2 key={q?.id} className="fade-in" style={{ fontSize: 27 }}>{q?.prompt ?? "Getting your questions…"}</h2>
        <div className="progress"><div style={{ width: `${qs.length ? (done / qs.length) * 100 : 0}%` }} /></div>
      </section>

      <div key={q?.id} className="stagger" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {q?.options.map((o) => {
          let cls = "";
          if (feedback) {
            if (o.id === feedback.correct) cls = "correct";
            else if (o.id === answers[q.id] && feedback.result === "wrong") cls = "wrong";
            else cls = "muted";
          }
          return (
            <button key={o.id} className={`answer ${cls}`} disabled={!!feedback || busy} onClick={() => choose(o.id)}>
              <span className="icon-circle"><OptionIcon name={o.icon} /></span>
              <span className="grow">
                <div className="t">{o.label}</div>
                {o.sub && <div className="s">{o.sub}</div>}
              </span>
              {cls === "correct" && <span className="state"><Check size={30} /></span>}
              {cls === "wrong" && <span className="state"><Cross size={30} /></span>}
            </button>
          );
        })}
      </div>

      {feedback && <Feedback r={feedback} q={q} />}

      {!feedback && q && canListen && (
        <button className="btn outline" style={{ height: 60 }} onClick={voice} disabled={listening}>
          <Mic /> {listening ? "Listening…" : "Answer with my voice"}
        </button>
      )}
      {heard && !feedback && <p className="note">You said “{heard}”. {matchSpoken(heard, q) ? "" : "Please tap your answer."}</p>}
      {!feedback && <p className="note">There's no wrong answer here. It helps your care team know what to explain.</p>}

      {feedback && (
        <div className="sticky-bottom">
          <button className="btn primary" disabled={busy} onClick={next}>{last ? "Finish" : "Continue"}</button>
        </div>
      )}
    </Screen>
  );
}

function Feedback({ r, q }: { r: QResult; q: Question }) {
  const right = q.options.find((o) => o.id === r.correct);
  const answer = right ? `${right.label}${right.sub ? `, ${right.sub}` : ""}` : r.answer_text;
  if (r.result === "correct") {
    return (
      <div className="feedback good" role="status">
        <Check size={34} />
        <div><div className="t">That's right!</div><div className="s">{answer}</div></div>
      </div>
    );
  }
  return (
    <div className={`feedback ${r.result === "wrong" ? "bad" : "unsure"}`} role="status">
      {r.result === "wrong" ? <Cross size={34} /> : <OptionIcon name="question" size={30} />}
      <div>
        <div className="t">{r.result === "wrong" ? "Not quite" : "That's okay"}</div>
        <div className="s">The right answer is: <b>{answer}</b></div>
      </div>
    </div>
  );
}

/** Very small matcher for spoken answers. Anything unclear asks the patient to tap instead. */
function matchSpoken(text: string, q: Question | undefined): string | null {
  if (!q) return null;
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

function Summary({ med, qs, results, passed, told, onDone }: { med: Medication | null; qs: Question[]; results: QResult[]; passed: boolean; told: boolean; onDone: () => void }) {
  const right = results.filter((r) => r.result === "correct").length;
  return (
    <Screen theme="purple">
      <BackHeader caption={passed ? "Step 4 of 4 · Done" : "Step 4 of 4 · Let's review"} title={passed ? "All correct" : "Quick check done"} to="/" />
      <section className="hero center" style={{ padding: 28 }}>
        <div style={{ animation: "pop 0.5s var(--ease) both" }}>
          {passed ? <Check size={76} color="#22A06B" /> : <span className="big" style={{ fontSize: 56 }}>{right}/{results.length}</span>}
        </div>
        <h2>{passed ? `You know how to take ${med?.drug_name ?? "it"}` : "Thanks for checking"}</h2>
        <p className="sub">{passed ? "Your care team can see you did the check." : told ? "Your care team has been told, and may message you to explain." : "Have a look at the right answers below, then try again from your home screen."}</p>
        <span className="chip" style={{ color: "#111" }}><Star /> +10 points</span>
      </section>

      <div className="stagger" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {results.map((r) => {
          const q = qs.find((x) => x.id === r.id);
          const ok = r.result === "correct";
          const correct = q?.options.find((o) => o.id === r.correct);
          return (
            <div key={r.id} className="card row">
              {ok ? <Check size={30} /> : <Cross size={30} color={r.result === "wrong" ? "#D92D20" : "#E8920C"} />}
              <div className="grow">
                <div className="s" style={{ marginTop: 0 }}>{r.prompt}</div>
                <div className="t" style={{ fontSize: 17 }}>{correct?.label ?? r.answer_text}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="sticky-bottom">
        {!passed && (
          <Link to={`/ask?topic=how_to_take&text=${encodeURIComponent(`I'm not sure how to take ${med?.drug_name ?? "my medicine"}.`)}`} className="btn outline">
            <Chat color="#111" size={24} /> Ask my care team
          </Link>
        )}
        <button className="btn primary" onClick={onDone}>Done</button>
      </div>
    </Screen>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type CurriculumOverview, type PrincipleGrade, type ReviewCard } from "@/lib/api";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";

const STATUS_LABEL: Record<string, string> = { new: "not started", learning: "learning", review: "in rotation", known: "known" };
const GRADES: { grade: PrincipleGrade; label: string; hint: string }[] = [
  { grade: "again", label: "Again", hint: "missed it" },
  { grade: "hard", label: "Hard", hint: "slow / unsure" },
  { grade: "good", label: "Good", hint: "knew it" },
  { grade: "easy", label: "Easy", hint: "instant" },
];

function ReviewSession({ cards, onGraded, onDone }: {
  cards: ReviewCard[];
  onGraded: () => void;
  onDone: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [result, setResult] = useState<{ correctIndex: number; explanation: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const card = cards[idx];

  const reveal = () => setRevealed(true);
  const grade = (g: PrincipleGrade) => {
    setBusy(true);
    setError(null);
    api.gradePrinciple(card.key, g).then((r) => {
      setResult(r);
      onGraded();
      // brief pause on the explanation, then advance
      window.setTimeout(() => {
        if (idx + 1 >= cards.length) { onDone(); return; }
        setIdx((i) => i + 1);
        setPicked(null);
        setRevealed(false);
        setResult(null);
      }, 900);
    }, setError).finally(() => setBusy(false));
  };

  if (!card) return null;
  return (
    <section className="panel panel-b curriculum-review">
      <div className="spread">
        <span className="lab">{card.kind === "new" ? "New principle" : "Review"} · {idx + 1} / {cards.length}</span>
        <button className="btn btn-s btn-sm" onClick={onDone}>End session</button>
      </div>

      <h2 className="curriculum-statement">{card.statement}</h2>
      {revealed && <p className="small dim">{card.why}</p>}

      <p className="small"><strong>{card.check.question}</strong></p>
      <div className="curriculum-options">
        {card.check.options.map((opt, i) => (
          <button
            key={i}
            className={`btn btn-q btn-sm${
              result ? (i === result.correctIndex ? " is-right" : picked === i ? " is-wrong" : "")
                : picked === i ? " is-on" : ""
            }`}
            disabled={busy || result !== null}
            onClick={() => setPicked(i)}
          >
            {opt}
          </button>
        ))}
      </div>

      {result && (
        <p className="small">
          {picked === result.correctIndex ? "Correct. " : "Not quite. "}{result.explanation}
        </p>
      )}
      {error != null && <ErrorPanel error={error} />}

      {!revealed ? (
        <button className="btn btn-p" disabled={picked === null} onClick={reveal}>Check</button>
      ) : !result ? (
        <>
          <p className="small dim">How well did you know it?</p>
          <div className="curriculum-grades">
            {GRADES.map((g) => (
              <button key={g.grade} className="btn btn-q btn-sm" disabled={busy} onClick={() => grade(g.grade)}>
                {g.label}<span className="dim"> · {g.hint}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

export default function CurriculumPage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [data, setData] = useState<CurriculumOverview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [session, setSession] = useState<ReviewCard[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.curriculum().then(setData, setError), []);
  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [isSignedIn, loading, router]);
  useEffect(() => { if (hasRole("learner")) void load(); }, [hasRole, load]);

  const startSession = useCallback(() => {
    setBusy(true);
    setError(null);
    api.reviewQueue().then((q) => {
      if (q.cards.length === 0) { setError(new Error("Nothing due right now — well done. Come back later.")); return; }
      setSession(q.cards);
    }, setError).finally(() => setBusy(false));
  }, []);

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="Daily review" />;

  if (session) {
    return (
      <>
        <div className="phead">
          <span className="lab">Daily review</span>
          <h1>Today&rsquo;s review</h1>
        </div>
        <ReviewSession
          cards={session}
          onGraded={() => void load()}
          onDone={() => { setSession(null); void load(); }}
        />
      </>
    );
  }

  const s = data?.summary;
  return (
    <>
      <div className="phead">
        <span className="lab">Daily review</span>
        <h1>Keep what you&rsquo;ve learned fresh</h1>
        <p className="sub">
          A few minutes a day on the durable rules of thumb — one line each, with a quick check. Spaced
          repetition brings each one back just before you&rsquo;d forget it, so what you learn stays learned.
        </p>
      </div>

      {error != null && <ErrorPanel error={error} />}
      {!data ? (
        <p className="small dim">Loading…</p>
      ) : (
        <>
          <section className="panel panel-b curriculum-summary">
            <div className="curriculum-stat"><b>{s!.started}</b><span>/ {s!.total} started</span></div>
            <div className="curriculum-stat"><b>{s!.known}</b><span>known</span></div>
            <div className="curriculum-stat"><b>{s!.dueNow}</b><span>due now</span></div>
            <div className="curriculum-stat"><b>{s!.reviewStreak}</b><span>day streak</span></div>
            <button
              className="btn btn-p"
              disabled={busy || (s!.dueNow === 0 && s!.newAvailableToday === 0)}
              onClick={startSession}
            >
              {s!.dueNow > 0
                ? `Review ${s!.dueNow} due`
                : s!.newAvailableToday > 0
                  ? `Start ${s!.newAvailableToday} new`
                  : "All caught up"}
            </button>
          </section>

          <div className="curriculum-stages">
            {data.stages.map((stage) => (
              <section key={stage.key} className="curriculum-stage">
                <div className="curriculum-stage-head">
                  <div>
                    <h2>{stage.title}</h2>
                    <p className="small dim">{stage.blurb}</p>
                  </div>
                  <span className="small dim">{stage.started}/{stage.total} · {stage.known} known</span>
                </div>
                <ul className="curriculum-list">
                  {stage.principles.map((p) => (
                    <li key={p.key} className={`curriculum-item is-${p.status}`}>
                      <span className="curriculum-dot" aria-hidden />
                      <div>
                        <p>{p.statement}</p>
                        <span className="small dim">
                          {STATUS_LABEL[p.status]}
                          {p.reps > 0 && ` · seen ${p.reps}×`}
                          {p.status !== "new" && p.intervalDays > 0 && ` · next in ${p.intervalDays}d`}
                          {p.due && p.status !== "new" && " · due"}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}

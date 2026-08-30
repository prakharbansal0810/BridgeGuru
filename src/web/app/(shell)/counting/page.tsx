"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type BridgeSeat, type CountingBoard, type CountingLanding, type CountingSessionState } from "@/lib/api";
import { useSession } from "@/lib/session";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const SEAT_NAME: Record<BridgeSeat, string> = { N: "North", E: "East", S: "South", W: "West" };
const card = (c: BridgeCard) => `${SUIT_SYMBOL[c.suit]}${RANK[c.rank] ?? c.rank}`;

function HandRows({ cards }: { cards: BridgeCard[] }) {
  return (
    <div className="count-hand">
      {(["S", "H", "D", "C"] as const).map((suit) => {
        const ranks = cards.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank);
        return (
          <div key={suit} className={`count-hand-suit${suit === "H" || suit === "D" ? " red" : ""}`}>
            <b>{SUIT_SYMBOL[suit]}</b>
            <span>{ranks.length ? ranks.map((r) => RANK[r.rank] ?? r.rank).join(" ") : "—"}</span>
          </div>
        );
      })}
    </div>
  );
}

function Board({ board }: { board: CountingBoard }) {
  return (
    <div className="count-board">
      <div className="count-board-hands">
        <div>
          <span className="lab">Dummy · North</span>
          <HandRows cards={board.dummy} />
        </div>
        <div>
          <span className="lab">Your hand · South</span>
          <HandRows cards={board.yourHand} />
        </div>
      </div>
      {board.tricks.length > 0 && (
        <div className="count-tricks">
          <span className="lab">Tricks played</span>
          <ol>
            {board.tricks.map((t, i) => (
              <li key={i}>
                <span className="count-trick-no">{i + 1}</span>
                {t.cards.map((p, j) => (
                  <span key={j} className={`count-trick-card${p.card.suit === "H" || p.card.suit === "D" ? " red" : ""}${p.seat === t.winner ? " won" : ""}`}>
                    {card(p.card)}
                  </span>
                ))}
                <span className="count-trick-won">{t.winner ? `${SEAT_NAME[t.winner]}` : ""}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function NumberPad({ onPick, disabled }: { onPick: (n: number) => void; disabled: boolean }) {
  return (
    <div className="count-pad" role="group" aria-label="Your answer">
      {Array.from({ length: 14 }, (_, n) => (
        <button key={n} type="button" disabled={disabled} onClick={() => onPick(n)}>
          {n}
        </button>
      ))}
    </div>
  );
}

export default function CountingPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [landing, setLanding] = useState<CountingLanding | null>(null);
  const [session, setSession] = useState<CountingSessionState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [lastAnswered, setLastAnswered] = useState<number | null>(null);
  // Snapshot of the question being graded, so the board + prompt stay put while
  // the feedback shows (the session's `current` has already advanced).
  const [gradedView, setGradedView] = useState<{ prompt: string; board: CountingBoard } | null>(null);

  const loadLanding = useCallback(() => api.countingLanding().then(setLanding, setError), []);
  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("learner")) void loadLanding(); }, [hasRole, loadLanding]);

  const start = useCallback(() => {
    setBusy(true);
    setError(null);
    setLastAnswered(null);
    setGradedView(null);
    api.startCountingSession().then(setSession, setError).finally(() => setBusy(false));
  }, []);
  const answer = useCallback((value: number) => {
    if (!session || busy || !session.current) return;
    setBusy(true);
    setError(null);
    setLastAnswered(value);
    setGradedView({ prompt: session.current.prompt, board: session.current.board });
    api.answerCountingQuestion(session.id, value).then(setSession, setError).finally(() => setBusy(false));
  }, [session, busy]);
  const nextQuestion = useCallback(() => { setLastAnswered(null); setGradedView(null); }, []);
  const finish = useCallback(() => { setSession(null); setLastAnswered(null); setGradedView(null); void loadLanding(); }, [loadLanding]);

  const justAnswered = useMemo(
    () => (lastAnswered === null || !session ? null : session.history[session.history.length - 1] ?? null),
    [lastAnswered, session],
  );

  if (!hasRole("learner")) return null;
  if (error && !session && !landing) return <ErrorPanel error={error} />;

  // ---- landing ----
  if (!session) {
    return (
      <>
        <div className="phead">
          <span className="lab">Counting trainer</span>
          <h1>Count the hand</h1>
          <p className="sub">
            Eight quick questions on one deal — how many spades West has left, how many tricks you are winning.
            The skill every strong player has and almost nobody drills. About three minutes.
          </p>
        </div>
        {error ? <ErrorPanel error={error} /> : null}
        {!landing ? <p className="small dim">Loading…</p> : (
          <>
            <section className="panel panel-b count-landing">
              <div className="count-stat"><b>{landing.streak}</b><span>day streak</span></div>
              <div className="count-stat"><b>{landing.bestScore ?? "—"}{landing.bestScore !== null ? "/8" : ""}</b><span>best score</span></div>
              <div className="count-stat"><b>{landing.todayCount}</b><span>done today</span></div>
              <button className="btn btn-p" disabled={busy} onClick={start}>
                {busy ? "Dealing…" : landing.active ? "Resume drill →" : "Start drill →"}
              </button>
            </section>
            {landing.recent.length > 0 && (
              <section className="panel panel-b">
                <span className="lab">Recent drills</span>
                <ul className="count-recent">
                  {landing.recent.map((r) => (
                    <li key={r.id}>
                      <span>{new Date(r.completedAt).toLocaleDateString()}</span>
                      <span className="small dim">{r.score} / {r.total}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </>
    );
  }

  // ---- results ----
  if (session.status === "complete") {
    return (
      <>
        <div className="phead">
          <span className="lab">Counting drill complete</span>
          <h1>{session.score} / {session.total}</h1>
          <p className="sub">{session.score === session.total ? "Every count spot on. That's the hard part of card play." : "Keep at it daily — counting is a habit, not a talent."}</p>
        </div>
        <section className="panel panel-b">
          <span className="lab">By skill</span>
          <ul className="count-bytype">
            {session.byType.map((b) => (
              <li key={b.type}>
                <span>{b.label}</span>
                <span className={`small${b.correct === b.asked ? " ok" : b.correct === 0 ? " miss" : " dim"}`}>{b.correct} / {b.asked}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel panel-b">
          <span className="lab">Every question</span>
          <ol className="count-review">
            {session.history.map((h) => (
              <li key={h.index} className={h.correct ? "ok" : "miss"}>
                <p>{h.prompt}</p>
                <p className="small">
                  You said <b>{h.yourValue}</b> · answer <b>{h.correctAnswer}</b>{h.correct ? " ✓" : ""}
                </p>
                <p className="small dim">{h.explanation}</p>
              </li>
            ))}
          </ol>
        </section>
        <div className="btn-row" style={{ marginTop: "var(--s4)" }}>
          <button className="btn btn-p" disabled={busy} onClick={start}>{busy ? "Dealing…" : "Another drill →"}</button>
          <button className="btn btn-q" onClick={finish}>Back to counting</button>
        </div>
      </>
    );
  }

  // ---- in a question (or showing feedback on the one just answered) ----
  const view = justAnswered && gradedView ? gradedView : session.current!;
  const questionNo = justAnswered ? session.answered : session.answered + 1;
  return (
    <>
      <div className="phead">
        <span className="lab">Counting drill · question {questionNo} of {session.total}</span>
        <h1>Count the hand</h1>
      </div>

      <div className="deal-status">
        <span className="badge badge-k">{view.board.contract}</span>
        <span className="small muted">Trick {view.board.trickNumber} · {session.score} right so far</span>
      </div>

      <Board board={view.board} />

      <section className="panel panel-b count-question">
        <h2>{view.prompt}</h2>
        {justAnswered ? (
          <>
            <div className={`note ${justAnswered.correct ? "note-k" : ""}`}>
              <h4>{justAnswered.correct ? "✓ Correct" : `Not quite — the answer is ${justAnswered.correctAnswer}`}</h4>
              <p className="small">{justAnswered.explanation}</p>
            </div>
            <button className="btn btn-p" onClick={nextQuestion}>Next question →</button>
          </>
        ) : (
          <NumberPad onPick={answer} disabled={busy} />
        )}
      </section>

      <p className="small dim">
        <Link href="#" onClick={(e) => { e.preventDefault(); finish(); }}>Leave this drill</Link> — your streak counts finished drills only.
      </p>
    </>
  );
}

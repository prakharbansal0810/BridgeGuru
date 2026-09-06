"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type BridgeSeat, type CountingBoard, type CountingLanding, type CountingMode, type CountingSessionState } from "@/lib/api";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";
import { DealTable, SeatLegend, cardImageSrc, pairOf, type DealTableView } from "../learner-quiz/_shared";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const SEAT_NAME: Record<BridgeSeat, string> = { N: "North", E: "East", S: "South", W: "West" };
const card = (c: BridgeCard) => `${SUIT_SYMBOL[c.suit]}${RANK[c.rank] ?? c.rank}`;
const CARD_MS = 2000;

function CardFace({ c, className }: { c: BridgeCard; className?: string }) {
  return (
    <span className={`count-face${className ? ` ${className}` : ""}`}>
      <img src={cardImageSrc(c)} alt={card(c)} draggable={false} />
    </span>
  );
}

function HandRows({ cards }: { cards: BridgeCard[] }) {
  return (
    <div className="count-hand">
      {(["S", "H", "C", "D"] as const).map((suit) => {
        const ranks = cards.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank);
        return (
          <div key={suit} className={`count-hand-suit${suit === "H" || suit === "D" ? " red" : ""}`}>
            <b>{SUIT_SYMBOL[suit]}</b>
            {ranks.length
              ? <span className="count-faces">{ranks.map((c) => <CardFace key={c.rank} c={c} />)}</span>
              : <span className="count-void">—</span>}
          </div>
        );
      })}
    </div>
  );
}

function TrickList({ tricks, withSeats }: { tricks: CountingBoard["tricks"]; withSeats?: boolean }) {
  return (
    <div className="count-tricklist">
      {tricks.map((t, i) => (
        <div key={i} className="count-trick">
          <span className="count-trick-no">{i + 1}</span>
          <div className="count-trick-cards">
            {t.cards.map((p, j) => (
              <span key={j} className={`count-trick-slot${p.seat === t.winner ? " won" : ""}`}>
                {withSeats && <em>{p.seat}</em>}
                <CardFace c={p.card} />
              </span>
            ))}
          </div>
          <span className="count-trick-won">{t.winner ? SEAT_NAME[t.winner] : ""}</span>
        </div>
      ))}
    </div>
  );
}

type SegStart = NonNullable<CountingSessionState["current"]>["start"];

/**
 * Memory mode: play the segment's tricks forward on the shared DealTable, one
 * card every CARD_MS, then call onDone. The learner sits South; dummy is open;
 * the defenders are face-down (you watch their played cards land in the arena).
 */
function SegmentBoard({ start, tricks, fromTrickNo, onDone }: {
  start: SegStart;
  tricks: CountingBoard["tricks"];
  fromTrickNo: number;
  onDone: () => void;
}) {
  const reduced = useMemo(
    () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  const totalCards = tricks.reduce((n, t) => n + t.cards.length, 0);
  const [step, setStep] = useState(0); // cards revealed so far

  useEffect(() => {
    if (!start || totalCards === 0) { onDone(); return; }
    if (reduced) {
      // `shownStep` already reads as `totalCards` when reduced — just hold, then done.
      const h = window.setTimeout(onDone, Math.max(3500, totalCards * 700));
      return () => window.clearTimeout(h);
    }
    let i = 0;
    const iv = window.setInterval(() => {
      i += 1;
      setStep(i);
      if (i >= totalCards) { window.clearInterval(iv); window.setTimeout(onDone, 1400); }
    }, CARD_MS);
    return () => window.clearInterval(iv);
  }, [start, totalCards, reduced, onDone]);

  const shownStep = reduced ? totalCards : step;

  const view: DealTableView = useMemo(() => {
    if (!start) return { hands: { S: [], N: [] }, currentTrick: [], remaining: { E: 0, W: 0 }, activeSeat: null, nsWon: 0, ewWon: 0, bottomSeat: "S" };
    const yourHand = [...start.yourHand];
    const dummy = [...start.dummy];
    let remE = start.remainingE, remW = start.remainingW;
    let ns = start.nsWon, ew = start.ewWon;
    let seen = 0;
    let curTi = -1;
    let currentTrick: { seat: BridgeSeat; card: BridgeCard }[] = [];
    let winner: BridgeSeat | null = null;
    let activeSeat: BridgeSeat | null = null;

    for (let ti = 0; ti < tricks.length && seen < shownStep; ti++) {
      const t = tricks[ti];
      const take = Math.min(t.cards.length, shownStep - seen);
      for (const p of t.cards.slice(0, take)) {
        if (p.seat === "S") { const k = yourHand.findIndex((c) => c.suit === p.card.suit && c.rank === p.card.rank); if (k >= 0) yourHand.splice(k, 1); }
        else if (p.seat === "N") { const k = dummy.findIndex((c) => c.suit === p.card.suit && c.rank === p.card.rank); if (k >= 0) dummy.splice(k, 1); }
        else if (p.seat === "E") remE -= 1;
        else if (p.seat === "W") remW -= 1;
      }
      seen += take;
      if (take === t.cards.length) {
        if (pairOf(t.winner as BridgeSeat) === "S") ns += 1; else ew += 1;
        if (seen === shownStep) { curTi = ti; currentTrick = t.cards.map((c) => ({ seat: c.seat, card: c.card })); winner = (t.winner ?? null) as BridgeSeat | null; activeSeat = winner; }
      } else {
        curTi = ti;
        currentTrick = t.cards.slice(0, take).map((c) => ({ seat: c.seat, card: c.card }));
        activeSeat = t.cards[take]?.seat ?? null;
      }
    }

    return {
      hands: { S: yourHand, N: dummy },
      currentTrick,
      remaining: { E: Math.max(0, remE), W: Math.max(0, remW) },
      activeSeat,
      bottomSeat: "S",
      winner,
      centreLabel: currentTrick.length === 0 ? `Trick ${fromTrickNo + Math.max(0, curTi + 1)}` : undefined,
      nsWon: ns,
      ewWon: ew,
    };
  }, [start, tricks, shownStep, fromTrickNo]);

  return (
    <div className="count-segment" aria-live="polite">
      <div className="spread">
        <span className="lab">Watch — trick{tricks.length === 1 ? "" : "s"} {fromTrickNo}{tricks.length > 1 ? `–${fromTrickNo + tricks.length - 1}` : ""}</span>
        {!reduced && shownStep < totalCards && <span className="small dim">{shownStep} / {totalCards} cards</span>}
      </div>
      <SeatLegend />
      <DealTable view={view} />
    </div>
  );
}

function Board({ board, showTricks = true }: { board: CountingBoard; showTricks?: boolean }) {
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
      {showTricks && board.tricks.length > 0 && (
        <div className="count-tricks">
          <span className="lab">Tricks played</span>
          <TrickList tricks={board.tricks} />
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

const MODE_BLURB: Record<CountingMode, string> = {
  review: "Every played trick stays on screen — tally from the record.",
  memory: "The new tricks play out once, then vanish. Answer from memory. It ramps as you improve.",
};

export default function CountingPage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [landing, setLanding] = useState<CountingLanding | null>(null);
  const [session, setSession] = useState<CountingSessionState | null>(null);
  const [mode, setMode] = useState<CountingMode>("review");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [lastAnswered, setLastAnswered] = useState<number | null>(null);
  // Snapshot of the question being graded, so the board + prompt stay put while
  // the feedback shows (the session's `current` has already advanced).
  const [gradedView, setGradedView] = useState<{ prompt: string; board: CountingBoard; fromTrickNo: number } | null>(null);
  // Memory mode: has the current segment finished playing?
  const [watched, setWatched] = useState(false);
  const [replayKey, setReplayKey] = useState(0);

  const loadLanding = useCallback(() => api.countingLanding().then(setLanding, setError), []);
  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [isSignedIn, loading, router]);
  useEffect(() => { if (hasRole("learner")) void loadLanding(); }, [hasRole, loadLanding]);

  const start = useCallback((m: CountingMode) => {
    setBusy(true);
    setError(null);
    setLastAnswered(null);
    setGradedView(null);
    setWatched(false);
    setReplayKey(0);
    api.startCountingSession(m).then(setSession, setError).finally(() => setBusy(false));
  }, []);

  // Reset the "watched" gate whenever a new memory question loads.
  const currentIndex = session?.current?.index ?? null;
  const isMemory = session?.mode === "memory";
  const prevIndexRef = useRef<number | null>(null);
  useEffect(() => {
    if (currentIndex !== prevIndexRef.current) {
      prevIndexRef.current = currentIndex;
      setWatched(!isMemory);
      setReplayKey(0);
    }
  }, [currentIndex, isMemory]);

  const answer = useCallback((value: number) => {
    if (!session || busy || !session.current) return;
    setBusy(true);
    setError(null);
    setLastAnswered(value);
    setGradedView({ prompt: session.current.prompt, board: session.current.board, fromTrickNo: session.current.segmentFromTrickNo });
    api.answerCountingQuestion(session.id, value).then(setSession, setError).finally(() => setBusy(false));
  }, [session, busy]);
  const nextQuestion = useCallback(() => { setLastAnswered(null); setGradedView(null); }, []);
  const finish = useCallback(() => { setSession(null); setLastAnswered(null); setGradedView(null); void loadLanding(); }, [loadLanding]);
  const onWatched = useCallback(() => setWatched(true), []);

  const justAnswered = useMemo(
    () => (lastAnswered === null || !session ? null : session.history[session.history.length - 1] ?? null),
    [lastAnswered, session],
  );

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="The counting drill" />;
  if (error && !session && !landing) return <ErrorPanel error={error} />;

  // ---- landing ----
  if (!session) {
    return (
      <>
        <div className="phead">
          <span className="lab">Counting drill</span>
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
            </section>
            <section className="panel panel-b count-mode">
              <span className="lab">Choose how you count</span>
              <div className="count-mode-pick" role="group" aria-label="Drill mode">
                {(["review", "memory"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`count-mode-btn${mode === m ? " is-on" : ""}`}
                    aria-pressed={mode === m}
                    onClick={() => setMode(m)}
                  >
                    <b>{m === "review" ? "See the record" : "From memory"}</b>
                    <span className="small dim">{MODE_BLURB[m]}</span>
                  </button>
                ))}
              </div>
              <button className="btn btn-p" disabled={busy} onClick={() => start(landing.active ? "review" : mode)}>
                {busy ? "Dealing…" : landing.active ? "Resume drill →" : "Start drill →"}
              </button>
              {landing.active && <p className="small dim">You have a drill in progress — resume it first.</p>}
            </section>
            {landing.recent.length > 0 && (
              <section className="panel panel-b">
                <span className="lab">Recent drills</span>
                <ul className="count-recent">
                  {landing.recent.map((r) => (
                    <li key={r.id}>
                      <span>{new Date(r.completedAt).toLocaleDateString()} <span className="small dim">· {r.mode === "memory" ? "from memory" : "with record"}</span></span>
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
          <span className="lab">Counting drill complete{session.mode === "memory" ? " · from memory" : ""}</span>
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
          <button className="btn btn-p" disabled={busy} onClick={() => start(session.mode)}>{busy ? "Dealing…" : "Another drill →"}</button>
          <button className="btn btn-q" onClick={finish}>Back to counting</button>
        </div>
      </>
    );
  }

  // ---- in a question (or showing feedback on the one just answered) ----
  const graded = justAnswered && gradedView;
  const view = graded ? gradedView : { prompt: session.current!.prompt, board: session.current!.board, fromTrickNo: session.current!.segmentFromTrickNo };
  const questionNo = justAnswered ? session.answered : session.answered + 1;
  const memoryQuestion = session.mode === "memory" && !graded;

  return (
    <>
      <div className="phead">
        <span className="lab">Counting drill · question {questionNo} of {session.total}{session.mode === "memory" ? " · from memory" : ""}</span>
        <h1>Count the hand</h1>
      </div>

      <div className="deal-status">
        <span className="badge badge-k">{view.board.contract}</span>
        <span className="small muted">Trick {view.board.trickNumber} · {session.score} right so far</span>
      </div>

      {/* The live memory question is the animated DealTable; everything else
          (review mode, and the graded recap) uses the compact board. */}
      {memoryQuestion && !watched ? (
        <section className="panel panel-b">
          <SegmentBoard
            key={replayKey}
            start={session.current!.start}
            tricks={session.current!.board.tricks}
            fromTrickNo={session.current!.segmentFromTrickNo}
            onDone={onWatched}
          />
        </section>
      ) : (
        <Board board={view.board} showTricks={session.mode !== "memory"} />
      )}

      {memoryQuestion && watched && (
        <section className="panel panel-b count-watched">
          <p className="small dim">The tricks have played. Answer from what you were tracking.</p>
          <button className="btn btn-q btn-sm" onClick={() => { setWatched(false); setReplayKey((k) => k + 1); }}>↻ Watch again</button>
        </section>
      )}

      <section className="panel panel-b count-question">
        <h2>{view.prompt}</h2>
        {justAnswered ? (
          <>
            <div className={`note ${justAnswered.correct ? "note-k" : ""}`}>
              <h4>{justAnswered.correct ? "✓ Correct" : `Not quite — the answer is ${justAnswered.correctAnswer}`}</h4>
              <p className="small">{justAnswered.explanation}</p>
            </div>
            {session.mode === "memory" && view.board.tricks.length > 0 && (
              <div className="count-tricks">
                <span className="lab">What just played</span>
                <TrickList tricks={view.board.tricks} withSeats />
              </div>
            )}
            <button className="btn btn-p" onClick={nextQuestion}>Next question →</button>
          </>
        ) : memoryQuestion && !watched ? (
          <p className="small dim">Watch the tricks above, then the number pad appears.</p>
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

"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type BridgeSeat, type RushLanding, type RushMode, type RushPositionView, type RushState } from "@/lib/api";
import { useSession } from "@/lib/session";
import { DealTable, SeatLegend, type DealTableView } from "../learner-quiz/_shared";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_LABEL: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const MODE_LABEL: Record<RushMode, string> = { declarer: "Declarer speed drill", defence: "Defence speed drill" };
const SEATS: BridgeSeat[] = ["N", "E", "S", "W"];
const TRICK_REVEAL_MS = 420; // incoming trick (cards played before your turn)
const HOLD_REVEAL_MS = 650;  // the cards played after you, once you've played
const HOLD_PAUSE_MS = 1000;  // how long the finished trick sits before the next position

type ArenaCard = { seat: BridgeSeat; card: BridgeCard };
type Held = {
  position: RushPositionView;
  /** Full trick in play order: cards before you, your card, cards after you. */
  trick: ArenaCard[];
  winner: BridgeSeat;
  /** false until the server has told us how the trick actually finished. */
  resolved: boolean;
};

/** One rush position → one moment on the shared table (you at the bottom). */
function rushView(
  p: RushPositionView,
  opts: { shown?: number; held?: Held; heldRevealed?: number } = {},
): DealTableView {
  const { shown = 0, held, heldRevealed = 0 } = opts;
  const yourIdx = p.currentTrick.length; // your card's slot in the completed trick
  const trick: ArenaCard[] = held
    ? held.trick.slice(0, Math.min(held.trick.length, yourIdx + 1 + heldRevealed))
    : p.currentTrick.slice(0, shown);
  // Only claim a winner once the server has told us the real finished trick.
  const allShown = !!held && held.resolved && trick.length === held.trick.length;

  // Any card sitting on the table is no longer in a hand we can see.
  const onTable = new Set(trick.map((t) => `${t.card.suit}${t.card.rank}`));
  const drop = (cards: BridgeCard[]) => cards.filter((c) => !onTable.has(`${c.suit}${c.rank}`));
  const hands: DealTableView["hands"] = { [p.seat]: held ? drop(p.yourHand) : p.yourHand };
  if (p.dummy && p.dummy.seat !== p.seat) hands[p.dummy.seat] = held ? drop(p.dummy.cards) : p.dummy.cards;

  const inTrick = new Set(trick.map((t) => t.seat));
  const remaining: DealTableView["remaining"] = {};
  for (const s of SEATS) {
    if (!hands[s]) remaining[s] = Math.max(0, 13 - p.tricksPlayed - (inTrick.has(s) ? 1 : 0));
  }
  return {
    hands,
    currentTrick: trick,
    remaining,
    activeSeat: held ? null : p.seat,
    bottomSeat: p.seat,
    winner: allShown ? held!.winner : undefined,
    nsWon: 0,
    ewWon: 0,
    centreLabel: !held && p.currentTrick.length === 0 ? "Your lead" : undefined,
  };
}

/**
 * The shared table for one rush position. Keyed by position id (and by the hold
 * phase), so each phase starts its reveal from zero.
 *  - normal: the cards played before your turn deal in one at a time;
 *  - held (after you play): your card + the cards the other seats played to
 *    finish the trick reveal one at a time, then a "won by" glow, then `onDone`.
 */
function RushBoard({ position, legal, onPlay, busy, held, onDone }: {
  position: RushPositionView;
  legal: Set<string>;
  onPlay: (c: BridgeCard) => void;
  busy: boolean;
  held?: Held | null;
  onDone?: () => void;
}) {
  const reduced = useMemo(
    () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  const incomingLen = position.currentTrick.length;
  const postCount = held ? held.trick.length - incomingLen - 1 : 0; // cards after yours

  const [shown, setShown] = useState(reduced ? incomingLen : 0);
  const [revealed, setRevealed] = useState(reduced ? postCount : 0);

  // Deal in the cards played *before* your turn (only when not holding).
  useEffect(() => {
    if (held || reduced || incomingLen === 0) return;
    let n = 0;
    const iv = window.setInterval(() => {
      n += 1;
      setShown(n);
      if (n >= incomingLen) window.clearInterval(iv);
    }, TRICK_REVEAL_MS);
    return () => window.clearInterval(iv);
  }, [held, reduced, incomingLen]);

  // Once the server has resolved the trick, reveal the cards played after you,
  // then hold the finished trick a beat, then hand back to the page.
  useEffect(() => {
    if (!held || !held.resolved) return;
    if (reduced || postCount <= 0) {
      const t = window.setTimeout(() => onDone?.(), HOLD_PAUSE_MS + (reduced ? 400 : 0));
      return () => window.clearTimeout(t);
    }
    let n = 0;
    let done: number | undefined;
    const iv = window.setInterval(() => {
      n += 1;
      setRevealed(n);
      if (n >= postCount) {
        window.clearInterval(iv);
        done = window.setTimeout(() => onDone?.(), HOLD_PAUSE_MS);
      }
    }, HOLD_REVEAL_MS);
    return () => { window.clearInterval(iv); if (done) window.clearTimeout(done); };
  }, [held, reduced, postCount, onDone]);

  const effRevealed = reduced && held?.resolved ? postCount : revealed;
  const view = held
    ? rushView(position, { held, heldRevealed: effRevealed })
    : rushView(position, { shown: reduced ? incomingLen : shown });

  return (
    <>
      <SeatLegend />
      <DealTable
        view={view}
        onPlay={held ? undefined : (_, c) => onPlay(c)}
        interactiveSeats={[position.seat]}
        legalCardKeys={legal}
        busy={busy || !!held}
      />
    </>
  );
}

export default function RushPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [landing, setLanding] = useState<RushLanding | null>(null);
  const [run, setRun] = useState<RushState | null>(null);
  const [flash, setFlash] = useState<RushState["lastAnswer"] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState(0);
  // The position + card being held on screen right after you play, so you can
  // see your card (and the trick complete) before the next one loads.
  const [held, setHeld] = useState<Held | null>(null);
  const finishing = useRef(false);

  const loadLanding = useCallback(() => api.rushLanding().then(setLanding, setError), []);
  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("learner")) void loadLanding(); }, [hasRole, loadLanding]);

  // Client countdown. `clock` is seeded from the server's secondsLeft wherever
  // `run` is set (start / answer / finish); this effect only ticks it down.
  useEffect(() => {
    if (!run || run.status !== "in_progress") return;
    const t = window.setInterval(() => setClock((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [run]);

  const finish = useCallback((id: string) => {
    if (finishing.current) return;
    finishing.current = true;
    api.finishRush(id).then((s) => { setRun(s); setClock(0); void loadLanding(); }, setError).finally(() => { finishing.current = false; });
  }, [loadLanding]);

  useEffect(() => {
    if (run && run.status === "in_progress" && clock === 0) finish(run.sessionId);
  }, [clock, run, finish]);

  const start = useCallback((mode: RushMode) => {
    setBusy(true);
    setError(null);
    setFlash(null);
    api.startRush(mode).then((s) => { setRun(s); setClock(s.secondsLeft); }, setError).finally(() => setBusy(false));
  }, []);

  const answer = useCallback((c: BridgeCard) => {
    if (!run || busy || held || !run.position) return;
    const pos = run.position;
    setBusy(true);
    // Freeze the board immediately with your card on the table; fill in how the
    // trick actually finished once the server answers.
    setHeld({
      position: pos,
      trick: [...pos.currentTrick, { seat: pos.seat, card: c }],
      winner: pos.seat,
      resolved: false,
    });
    api.answerRush(run.sessionId, c).then((s) => {
      setFlash(s.lastAnswer);
      setRun(s);
      setClock(s.secondsLeft);
      setHeld((h) => (h && s.lastAnswer
        ? { ...h, trick: s.lastAnswer.trick, winner: s.lastAnswer.trickWinner, resolved: true }
        : h));
    }, (e) => { setError(e); setHeld(null); }).finally(() => setBusy(false));
  }, [run, busy, held]);

  const endHold = useCallback(() => { setHeld(null); setFlash(null); }, []);

  if (!hasRole("learner")) return null;

  // --- in a run ---
  if (run && run.status === "in_progress" && run.position) {
    // While the "you just played" hold is up, keep rendering the position you
    // acted on (trick resolving on the table) — not the next one.
    const p = held ? held.position : run.position;
    const legal = held ? new Set<string>() : new Set(p.legalCardKeys);
    return (
      <>
        <div className="rush-hud">
          <span className={`rush-clock${clock <= 15 ? " is-low" : ""}`}>{Math.floor(clock / 60)}:{String(clock % 60).padStart(2, "0")}</span>
          <span className="rush-hud-stat"><b>{run.score}</b> pts</span>
          <span className="rush-hud-stat"><b>{run.streak}</b> streak</span>
          <span className="rush-hud-stat">level <b>{run.level}</b></span>
          <button className="btn btn-s btn-sm" onClick={() => finish(run.sessionId)}>Stop</button>
        </div>

        <section className={`panel panel-b rush-board${flash ? (flash.correct ? " is-right" : " is-wrong") : ""}`}>
          <div className="spread">
            <span className="badge">{p.contract}</span>
            <span className="small dim">difficulty {p.band}/5 · {MODE_LABEL[run.mode]}</span>
          </div>
          <p className="small"><strong>{p.prompt}</strong></p>

          <RushBoard
            key={held ? `held-${held.position.positionId}` : p.positionId}
            position={p}
            legal={legal}
            onPlay={answer}
            busy={busy || !!held}
            held={held}
            onDone={endHold}
          />

          {flash && (
            <p className={`rush-flash ${flash.correct ? "ok" : "bad"}`}>
              {flash.correct ? `✓ +${flash.pointsAwarded}` : `✗ best: ${flash.bestCards.map((k) => SUIT_SYMBOL[k[0]] + (RANK_LABEL[+k.slice(1)] ?? k.slice(1))).join(" / ")}`}
            </p>
          )}
          {error != null && <ErrorPanel error={error} />}
        </section>
      </>
    );
  }

  // --- result ---
  if (run && run.status === "finished") {
    const rating = landing?.ratings.find((r) => r.mode === run.mode);
    return (
      <>
        <div className="phead">
          <span className="lab">{MODE_LABEL[run.mode]}</span>
          <h1>Time!</h1>
        </div>
        <section className="panel panel-b rush-result">
          <div className="rush-result-score">{run.score}</div>
          <p>
            {run.correct} right of {run.attempted} · best streak {run.bestStreak}
            {rating ? <> · rush rating <b>{rating.rating}</b> ({rating.band})</> : null}
          </p>
          <div className="btn-row">
            <button className="btn btn-p" onClick={() => start(run.mode)}>Go again</button>
            <button className="btn btn-s" onClick={() => { setRun(null); void loadLanding(); }}>Back</button>
          </div>
        </section>
      </>
    );
  }

  // --- landing ---
  return (
    <>
      <div className="phead">
        <span className="lab">Speed drill</span>
        <h1>Three minutes. One decision at a time.</h1>
        <p className="sub">
          Fast-fire card problems that get harder every time you&rsquo;re right. Declarer or defence — beat the
          clock, build a streak, and grow a rating.
        </p>
      </div>

      {error != null && <ErrorPanel error={error} />}
      {!landing ? (
        <p className="small dim">Loading…</p>
      ) : (
        <div className="rush-modes">
          {(["declarer", "defence"] as RushMode[]).map((mode) => {
            const r = landing.ratings.find((x) => x.mode === mode)!;
            const pool = landing.poolReady[mode];
            return (
              <section key={mode} className="panel panel-b rush-mode">
                <span className="lab">{MODE_LABEL[mode]}</span>
                <div className="rush-mode-rating">
                  <b>{r.runs > 0 ? r.rating : "—"}</b>
                  <span className="small dim">{r.runs > 0 ? r.band : "no runs yet"}</span>
                </div>
                <p className="small dim">
                  {r.runs > 0 ? `best ${r.bestScore} pts · ${r.runs} run${r.runs === 1 ? "" : "s"}` : "Your first run sets the baseline."}
                </p>
                <button className="btn btn-p" disabled={busy} onClick={() => start(mode)}>
                  {busy ? "Setting up…" : "Start rush"}
                </button>
                {pool < 4 && <p className="small dim">Positions warm up as you play — the first run may take a moment to set up.</p>}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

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
const TRICK_REVEAL_MS = 420;

/** One rush position → one moment on the shared table (you at the bottom).
 *  `shownTrickCards` limits how many of the already-played trick cards are on
 *  the table, so a fresh position's trick can animate in one card at a time. */
function rushView(p: RushPositionView, shownTrickCards: number): DealTableView {
  const hands: DealTableView["hands"] = { [p.seat]: p.yourHand };
  if (p.dummy && p.dummy.seat !== p.seat) hands[p.dummy.seat] = p.dummy.cards;
  const shown = p.currentTrick.slice(0, shownTrickCards);
  const inTrick = new Set(shown.map((t) => t.seat));
  const remaining: DealTableView["remaining"] = {};
  for (const s of SEATS) {
    if (!hands[s]) remaining[s] = Math.max(0, 13 - p.tricksPlayed - (inTrick.has(s) ? 1 : 0));
  }
  return {
    hands,
    currentTrick: shown,
    remaining,
    activeSeat: p.seat,
    bottomSeat: p.seat,
    nsWon: 0,
    ewWon: 0,
    centreLabel: p.currentTrick.length === 0 ? "Your lead" : undefined,
  };
}

/**
 * The shared table for one rush position. Mounted with `key={positionId}` so a
 * new position starts fresh: the cards already played this trick deal in one at
 * a time (TRICK_REVEAL_MS apart) so you can see who played what, but your hand
 * stays live the whole time — an expert can just play.
 */
function RushBoard({ position, legal, onPlay, busy }: {
  position: RushPositionView;
  legal: Set<string>;
  onPlay: (c: BridgeCard) => void;
  busy: boolean;
}) {
  const trickLen = position.currentTrick.length;
  const reduced = useMemo(
    () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  const [shown, setShown] = useState(reduced ? trickLen : 0);

  useEffect(() => {
    if (reduced || trickLen === 0) return;
    let n = 0;
    const iv = window.setInterval(() => {
      n += 1;
      setShown(n);
      if (n >= trickLen) window.clearInterval(iv);
    }, TRICK_REVEAL_MS);
    return () => window.clearInterval(iv);
  }, [reduced, trickLen]);

  return (
    <>
      <SeatLegend />
      <DealTable
        view={rushView(position, shown)}
        onPlay={(_, c) => onPlay(c)}
        interactiveSeats={[position.seat]}
        legalCardKeys={legal}
        busy={busy}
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
    if (!run || busy) return;
    setBusy(true);
    api.answerRush(run.sessionId, c).then((s) => {
      setFlash(s.lastAnswer);
      setRun(s);
      setClock(s.secondsLeft);
      window.setTimeout(() => setFlash(null), 700);
    }, setError).finally(() => setBusy(false));
  }, [run, busy]);

  if (!hasRole("learner")) return null;

  // --- in a run ---
  if (run && run.status === "in_progress" && run.position) {
    const p = run.position;
    const legal = new Set(p.legalCardKeys);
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

          <RushBoard key={p.positionId} position={p} legal={legal} onPlay={answer} busy={busy} />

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

"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type RushLanding, type RushMode, type RushState } from "@/lib/api";
import { useSession } from "@/lib/session";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_LABEL: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const keyOf = (c: BridgeCard) => `${c.suit}${c.rank}`;
const label = (c: BridgeCard) => `${SUIT_SYMBOL[c.suit]}${RANK_LABEL[c.rank] ?? c.rank}`;
const red = (c: BridgeCard) => c.suit === "H" || c.suit === "D";
const bySuit = (cards: BridgeCard[]) => {
  const order = { S: 0, H: 1, C: 2, D: 3 } as const;
  return [...cards].sort((a, b) => order[a.suit] - order[b.suit] || b.rank - a.rank);
};
const MODE_LABEL: Record<RushMode, string> = { declarer: "Declarer speed drill", defence: "Defence speed drill" };

function Cards({ cards, legal, onPlay, busy }: {
  cards: BridgeCard[]; legal?: Set<string>; onPlay?: (c: BridgeCard) => void; busy?: boolean;
}) {
  return (
    <div className="rush-cards">
      {bySuit(cards).map((c) => {
        const playable = legal?.has(keyOf(c)) ?? false;
        return onPlay ? (
          <button key={keyOf(c)} className={`rush-card${red(c) ? " red-suit" : " black-suit"}`} disabled={busy || !playable} onClick={() => onPlay(c)}>
            {label(c)}
          </button>
        ) : (
          <span key={keyOf(c)} className={`rush-card is-static${red(c) ? " red-suit" : " black-suit"}`}>{label(c)}</span>
        );
      })}
    </div>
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

          {p.dummy && (
            <div className="rush-hand">
              <span className="lab">Dummy · {p.dummy.seat === "N" ? "North" : p.dummy.seat === "S" ? "South" : p.dummy.seat}</span>
              <Cards cards={p.dummy.cards} />
            </div>
          )}
          {p.currentTrick.length > 0 && (
            <div className="rush-hand">
              <span className="lab">This trick</span>
              <div className="rush-cards">
                {p.currentTrick.map((tc, i) => (
                  <span key={i} className={`rush-card is-static${red(tc.card) ? " red-suit" : " black-suit"}`}>{tc.seat[0]} {label(tc.card)}</span>
                ))}
              </div>
            </div>
          )}
          <div className="rush-hand">
            <span className="lab">You · {p.seatLabel}</span>
            <Cards cards={p.yourHand} legal={legal} onPlay={answer} busy={busy} />
          </div>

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

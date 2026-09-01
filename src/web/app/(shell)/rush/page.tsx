"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type BridgeSeat, type RushDealResult, type RushDealView, type RushLanding, type RushMode, type RushState } from "@/lib/api";
import { useSession } from "@/lib/session";
import { DealTable, SeatLegend, usePacedDeal, type DealTableView, type PacedReveal } from "../learner-quiz/_shared";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_LABEL: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const SEAT_FULL: Record<BridgeSeat, string> = { N: "North", E: "East", S: "South", W: "West" };
const MODE_LABEL: Record<RushMode, string> = { declarer: "Declarer speed drill", defence: "Defence speed drill" };

/** "S13" → "♠A". */
function cardLabel(key: string): string {
  const suit = key[0];
  const rank = Number(key.slice(1));
  return `${SUIT_SYMBOL[suit] ?? suit}${RANK_LABEL[rank] ?? rank}`;
}

function seatLabelsFor(deal: RushDealView): Record<BridgeSeat, string> {
  const mine = new Set(deal.learnerSeats);
  const roleOf = (seat: BridgeSeat) =>
    seat === deal.dummySeat ? "Dummy" : seat === deal.declarer ? "Declarer" : "Defender";
  const label = (seat: BridgeSeat) => `${SEAT_FULL[seat]} · ${roleOf(seat)}${mine.has(seat) ? " (you)" : " (bot)"}`;
  return { N: label("N"), E: label("E"), S: label("S"), W: label("W") };
}

/** One rush deal, at whatever moment (live or mid-reveal) → the shared table. */
function buildView(deal: RushDealView, reveal: PacedReveal | null): DealTableView {
  const dispTricks = reveal ? reveal.tricks : deal.tricks;
  const dispCurrent = reveal ? reveal.currentTrick : deal.currentTrick;
  const nsWon = reveal ? dispTricks.filter((t) => t.winner === "N" || t.winner === "S").length : deal.nsWon;
  const ewWon = reveal ? dispTricks.length - nsWon : deal.ewWon;
  // Hide any card that's mid-flight in the reveal from its owner's hand row.
  const inFlight = new Set(reveal ? reveal.currentTrick.slice(deal.currentTrick.length).map((p) => `${p.card.suit}${p.card.rank}`) : []);
  const hands: DealTableView["hands"] = {};
  (Object.keys(deal.hands) as BridgeSeat[]).forEach((seat) => {
    hands[seat] = (deal.hands[seat] ?? []).filter((c) => !inFlight.has(`${c.suit}${c.rank}`));
  });
  return {
    hands,
    currentTrick: dispCurrent,
    remaining: deal.remaining,
    activeSeat: reveal ? reveal.activeSeat : deal.turn,
    collecting: reveal?.collecting ?? null,
    bottomSeat: deal.bottomSeat,
    centreLabel: dispCurrent.length || dispTricks.length >= 13 ? undefined : `Trick ${dispTricks.length + 1}`,
    nsWon,
    ewWon,
  };
}

function RushBoard({ deal, reveal, onPlay, busy }: {
  deal: RushDealView; reveal: PacedReveal | null; onPlay: (seat: BridgeSeat, card: BridgeCard) => void; busy: boolean;
}) {
  const seatLabels = useMemo(() => seatLabelsFor(deal), [deal]);
  const view = useMemo(() => buildView(deal, reveal), [deal, reveal]);
  return (
    <>
      <SeatLegend labels={seatLabels} />
      <DealTable
        view={view}
        onPlay={onPlay}
        interactiveSeats={deal.learnerSeats}
        legalCardKeys={new Set(deal.legalCardKeys)}
        busy={busy}
        seatLabels={seatLabels}
      />
    </>
  );
}

function verdict(r: RushDealResult): string {
  const diff = r.tricksWon - r.parTricks;
  if (!r.decisions.length) return "Nothing to decide from here — the cards were already forced.";
  if (diff > 0) return `${r.tricksWon} tricks — ${diff} more than the par from where you took over.`;
  if (diff === 0) return `${r.tricksWon} tricks — matched the double-dummy par from where you took over.`;
  return `${r.tricksWon} tricks — ${-diff} short of the par from where you took over (${r.parTricks}).`;
}

function DealResultView({ result, mode, score, dealsPlayed, busy, onNext, onStop }: {
  result: RushDealResult; mode: RushMode; score: number; dealsPlayed: number; busy: boolean;
  onNext: () => void; onStop: () => void;
}) {
  return (
    <>
      <div className="phead">
        <span className="lab">Deal {result.dealNumber} · {MODE_LABEL[mode]}</span>
        <h1>{result.contract}</h1>
      </div>
      <section className="panel panel-b rush-result">
        <div className="rush-result-score">+{result.points}</div>
        <p>{verdict(result)}</p>
        {result.decisions.length > 0 && (
          <div className="rush-review">
            {result.decisions.map((d, i) => (
              <div key={i} className={`rush-review-row ${d.correct ? "ok" : "bad"}`}>
                <span className="rush-review-trick">Trick {d.trick}</span>
                <span className="rush-review-seat">{SEAT_FULL[d.seat]}</span>
                <span className="rush-review-card">{cardLabel(d.cardKey)}</span>
                <span className="rush-review-mark">
                  {d.correct ? "✓ best card" : `✗ best: ${d.bestCardKeys.map(cardLabel).join(" / ")}`}
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="small dim">Session so far: {score} pts · {dealsPlayed} deal{dealsPlayed === 1 ? "" : "s"}</p>
        <div className="btn-row">
          <button className="btn btn-p" disabled={busy} onClick={onNext}>{busy ? "Dealing…" : "Next deal →"}</button>
          <button className="btn btn-s" disabled={busy} onClick={onStop}>Stop</button>
        </div>
      </section>
    </>
  );
}

export default function RushPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [landing, setLanding] = useState<RushLanding | null>(null);
  const [run, setRun] = useState<RushState | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [startBusy, setStartBusy] = useState(false);
  const [stepBusy, setStepBusy] = useState(false); // next-deal / stop
  const [dealClock, setDealClock] = useState(0);
  const paced = usePacedDeal();
  const busy = startBusy || stepBusy || paced.busy;
  const timedOut = useRef(false);

  const loadLanding = useCallback(() => api.rushLanding().then(setLanding, setError), []);
  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("learner")) void loadLanding(); }, [hasRole, loadLanding]);

  // Set state from a server response; `freshDeal` seeds the per-deal clock —
  // true only when this response is the *start* of a deal (start / next
  // deal), never mid-deal (a card played into the same deal keeps the clock
  // running) — a plain assignment inside the caller's own callback, not a
  // synchronous setState-in-effect.
  const applyState = useCallback((s: RushState, freshDeal: boolean) => {
    setRun(s);
    if (freshDeal && s.deal && s.deal.turn) {
      setDealClock(s.deal.secondsBudget);
      timedOut.current = false;
    }
  }, []);

  const inLiveDeal = !!run && run.status === "in_progress" && !!run.deal && run.deal.turn !== null && !run.dealResult;

  // Tick the per-deal clock while a deal is live and nothing's mid-reveal.
  useEffect(() => {
    if (!inLiveDeal || paced.busy) return;
    const t = window.setInterval(() => setDealClock((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [inLiveDeal, paced.busy]);

  const submit = useCallback((card: BridgeCard | null) => {
    if (!run?.deal || paced.busy) return;
    setError(null);
    const deal = run.deal;
    void paced.runMove(
      { tricks: deal.tricks, currentTrick: deal.currentTrick },
      () => api.playRushCard(run.sessionId, card).then((s) => ({ tricks: s.deal!.tricks, currentTrick: s.deal!.currentTrick, full: s })),
      (next) => applyState(next.full, false),
      setError,
    );
  }, [run, paced, applyState]);

  // The clock hitting zero ends the deal right there — same path as a card,
  // just with none to play. Guarded so it only fires once per deal.
  useEffect(() => {
    if (inLiveDeal && !paced.busy && dealClock === 0 && !timedOut.current) {
      timedOut.current = true;
      submit(null);
    }
  }, [dealClock, inLiveDeal, paced.busy, submit]);

  const playCard = useCallback((_seat: BridgeSeat, card: BridgeCard) => submit(card), [submit]);

  const start = useCallback((mode: RushMode) => {
    setStartBusy(true);
    setError(null);
    api.startRush(mode).then((s) => applyState(s, true), setError).finally(() => setStartBusy(false));
  }, [applyState]);

  const nextDeal = useCallback(() => {
    if (!run) return;
    setStepBusy(true);
    setError(null);
    api.nextRushDeal(run.sessionId).then((s) => applyState(s, true), setError).finally(() => setStepBusy(false));
  }, [run, applyState]);

  const stop = useCallback(() => {
    if (!run) return;
    setStepBusy(true);
    api.finishRush(run.sessionId).then((s) => { applyState(s, false); void loadLanding(); }, setError).finally(() => setStepBusy(false));
  }, [run, applyState, loadLanding]);

  if (!hasRole("learner")) return null;

  // --- session finished ---
  if (run && run.status === "finished") {
    const rating = landing?.ratings.find((r) => r.mode === run.mode);
    return (
      <>
        <div className="phead">
          <span className="lab">{MODE_LABEL[run.mode]}</span>
          <h1>Session done</h1>
        </div>
        <section className="panel panel-b rush-result">
          <div className="rush-result-score">{run.score}</div>
          <p>
            {run.dealsPlayed} deal{run.dealsPlayed === 1 ? "" : "s"} · {run.correct} of {run.attempted} cards right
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

  // --- between deals: the just-finished deal's review, waiting for "Next deal" ---
  if (run && run.status === "in_progress" && run.dealResult) {
    return (
      <DealResultView
        result={run.dealResult}
        mode={run.mode}
        score={run.score}
        dealsPlayed={run.dealsPlayed}
        busy={busy}
        onNext={nextDeal}
        onStop={stop}
      />
    );
  }

  // --- a deal in progress ---
  if (run && run.status === "in_progress" && run.deal) {
    const deal = run.deal;
    return (
      <>
        <div className="rush-hud">
          <span className={`rush-clock${dealClock <= 8 ? " is-low" : ""}`}>{Math.floor(dealClock / 60)}:{String(dealClock % 60).padStart(2, "0")}</span>
          <span className="rush-hud-stat"><b>{run.score}</b> pts</span>
          <span className="rush-hud-stat"><b>{run.dealsPlayed}</b> deals</span>
          <span className="rush-hud-stat">band <b>{deal.band}</b>/5</span>
          <button className="btn btn-s btn-sm" disabled={busy} onClick={stop}>Stop</button>
        </div>

        {/* Keyed by deal number: a brand-new deal fully remounts this panel
            (fresh entrance animation, no stale state) — a new drill is
            unmistakably a new drill, not a continuation. */}
        <section key={`deal-${deal.dealNumber}`} className="panel panel-b rush-board rush-deal-in">
          <div className="spread">
            <span className="badge">{deal.contract}</span>
            <span className="small dim">Deal {deal.dealNumber} · {deal.cardsToPlay} card{deal.cardsToPlay === 1 ? "" : "s"} to play</span>
          </div>
          <RushBoard deal={deal} reveal={paced.reveal} onPlay={playCard} busy={busy} />
          {error != null && <ErrorPanel error={error} />}
        </section>
      </>
    );
  }

  // --- landing ---
  return (
    <>
      <div className="phead">
        <span className="lab">Speed drill</span>
        <h1>Jump into a deal already underway.</h1>
        <p className="sub">
          Take over a hand somewhere past the middle — the 7th to 12th trick — and play it out. We&rsquo;ll show you
          right or wrong, and the best card, once the deal&rsquo;s done. Declarer or defence, deal after deal.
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
                  {r.runs > 0
                    ? `${Math.round(r.accuracy * 100)}% right · ${r.dealsPlayed} deal${r.dealsPlayed === 1 ? "" : "s"} played`
                    : "Your first run sets the baseline."}
                </p>
                <button className="btn btn-p" disabled={busy} onClick={() => start(mode)}>
                  {startBusy ? "Dealing…" : "Start rush"}
                </button>
                {pool < 4 && <p className="small dim">Deals warm up as you play — the first run may take a moment to set up.</p>}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

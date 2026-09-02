"use client";

import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type BridgeSeat, type RushDealResult, type RushDealView, type RushLanding, type RushMode, type RushState } from "@/lib/api";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";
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
const SUIT_ORDER = ["S", "H", "D", "C"] as const;
const isRed = (s: string) => s === "H" || s === "D";
/** The suit pip, red for hearts/diamonds like everywhere else in the app. */
const Pip = ({ s }: { s: string }) => <span className={isRed(s) ? "red-suit" : undefined}>{SUIT_SYMBOL[s] ?? s}</span>;
/** One played card, e.g. S <♣>5 — seat prefix, coloured pip, rank. */
const CardBit = ({ c }: { c: BridgeCard }) => <><Pip s={c.suit} />{RANK_LABEL[c.rank] ?? c.rank}</>;
/** A seat's holding, only the suits it actually holds: "♠ K J 4   ♥ Q 9   ♣ A 8 3". */
function HandLine({ cards }: { cards: BridgeCard[] }) {
  const present = SUIT_ORDER.filter((s) => cards.some((c) => c.suit === s));
  if (!present.length) return <span className="rush-recap-suit rush-recap-void">nothing left</span>;
  return (
    <>
      {present.map((s) => {
        const ranks = cards.filter((c) => c.suit === s).sort((a, b) => b.rank - a.rank).map((c) => RANK_LABEL[c.rank] ?? c.rank);
        return <span key={s} className="rush-recap-suit"><Pip s={s} /> {ranks.join(" ")}</span>;
      })}
    </>
  );
}

function seatLabelsFor(deal: RushDealView): Record<BridgeSeat, string> {
  const mine = new Set(deal.learnerSeats);
  const roleOf = (seat: BridgeSeat) =>
    seat === deal.dummySeat ? "Dummy" : seat === deal.declarer ? "Declarer" : "Defender";
  const label = (seat: BridgeSeat) => `${SEAT_FULL[seat]} · ${roleOf(seat)}${mine.has(seat) ? " (you)" : " (bot)"}`;
  return { N: label("N"), E: label("E"), S: label("S"), W: label("W") };
}

/** A card you've clicked that the server hasn't confirmed yet — shown on the
 *  table (and out of your hand) at once so play feels immediate. */
type PendingPlay = { seat: BridgeSeat; card: BridgeCard };

/** One rush deal, at whatever moment (live, your card in flight, or mid-reveal)
 *  → the shared table. */
function buildView(deal: RushDealView, reveal: PacedReveal | null, pending: PendingPlay | null): DealTableView {
  const dispTricks = reveal ? reveal.tricks : deal.tricks;
  const dispCurrent = reveal
    ? reveal.currentTrick
    : pending
      ? [...deal.currentTrick, pending]
      : deal.currentTrick;
  const nsWon = reveal ? dispTricks.filter((t) => t.winner === "N" || t.winner === "S").length : deal.nsWon;
  const ewWon = reveal ? dispTricks.length - nsWon : deal.ewWon;

  // Every card on the table — in a finished trick, in the trick in progress,
  // or your just-clicked card before the server replies — is out of its
  // owner's hand and off their face-down count, straight away.
  const plays = [...dispTricks.flatMap((t) => t.cards), ...dispCurrent];
  const onTable = new Set(plays.map((p) => `${p.card.suit}${p.card.rank}`));
  const hands: DealTableView["hands"] = {};
  (Object.keys(deal.hands) as BridgeSeat[]).forEach((seat) => {
    hands[seat] = (deal.hands[seat] ?? []).filter((c) => !onTable.has(`${c.suit}${c.rank}`));
  });
  const remaining: DealTableView["remaining"] = {};
  (["N", "E", "S", "W"] as BridgeSeat[]).forEach((seat) => {
    if (!hands[seat]) remaining[seat] = 13 - plays.filter((p) => p.seat === seat).length;
  });

  return {
    hands,
    currentTrick: dispCurrent,
    remaining,
    activeSeat: reveal ? reveal.activeSeat : pending ? null : deal.turn,
    collecting: reveal?.collecting ?? null,
    bottomSeat: deal.bottomSeat,
    centreLabel: dispCurrent.length || dispTricks.length >= 13 ? undefined : `Trick ${dispTricks.length + 1}`,
    nsWon,
    ewWon,
  };
}

function RushBoard({ deal, reveal, pending, onPlay, busy }: {
  deal: RushDealView; reveal: PacedReveal | null; pending: PendingPlay | null;
  onPlay: (seat: BridgeSeat, card: BridgeCard) => void; busy: boolean;
}) {
  const seatLabels = useMemo(() => seatLabelsFor(deal), [deal]);
  const view = useMemo(() => buildView(deal, reveal, pending), [deal, reveal, pending]);
  const turn = view.activeSeat;
  const mine = !!turn && deal.learnerSeats.includes(turn);
  const twoHands = deal.learnerSeats.length === 2;
  const turnText = pending
    ? "Playing your card…"
    : !turn
      ? "Resolving the trick…"
      : mine
        ? twoHands
          ? `Your turn — ${turn === deal.dummySeat ? "play from dummy" : "play your hand"}`
          : "Your turn"
        : `${SEAT_FULL[turn]} to play…`;
  return (
    <>
      <p className={`rush-turn${mine && !pending ? " is-you" : " is-wait"}`}>{turnText}</p>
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
  if (!r.decisions.some((d) => d.mattered)) {
    return "Every card from here was forced or made no difference — nothing to get wrong.";
  }
  const real = r.decisions.filter((d) => d.mattered);
  const clean = real.every((d) => d.lostTricks === 0);
  if (diff > 0) return `${r.tricksWon} tricks — ${diff} more than par. ${clean ? "Every real choice was right." : ""}`.trim();
  if (diff === 0) return clean
    ? `${r.tricksWon} tricks — matched par, and you found every card.`
    : `${r.tricksWon} tricks — matched par overall, but a card or two was loose.`;
  return `${r.tricksWon} tricks — ${-diff} short of par (${r.parTricks}). The ✗ tricks below are where it went.`;
}

function DealResultView({ result, mode, score, dealsPlayed, busy, onNext, onStop }: {
  result: RushDealResult; mode: RushMode; score: number; dealsPlayed: number; busy: boolean;
  onNext: () => void; onStop: () => void;
}) {
  const mineSeats = new Set(result.learnerSeats);
  const oppTricks = 13 - result.tricksWon;
  const yourSideNS = result.learnerSeats[0] === "N" || result.learnerSeats[0] === "S";
  const yourSideLabel = yourSideNS ? "N/S" : "E/W";
  const handoff = result.handoffTrick ?? 1;
  // A trick can hold two of your decisions in declarer mode (you play a
  // hand, then dummy later in the same trick), so key to a list.
  const decisionsByTrick = new Map<number, typeof result.decisions>();
  for (const d of result.decisions) {
    decisionsByTrick.set(d.trick, [...(decisionsByTrick.get(d.trick) ?? []), d]);
  }
  const wonByYourSide = (w?: BridgeSeat) => !!w && (w === "N" || w === "S") === yourSideNS;
  const allTricks = (result.tricks ?? []).map((t, i) => ({ t, n: i + 1 }));

  return (
    <>
      <div className="phead">
        <span className="lab">Deal {result.dealNumber} · {MODE_LABEL[mode]}</span>
        <h1>{result.contract}</h1>
      </div>
      <section className="panel panel-b rush-result">
        <div className="rush-result-score">+{result.points}</div>
        <p>{verdict(result)}</p>
        <p className="small dim">
          You took over at trick {result.handoffTrick ?? "?"}. Final: {yourSideLabel} (your side) {result.tricksWon},
          {" "}the other side {oppTricks} · par from there was {result.parTricks}.
        </p>

        {result.handoffHands && (
          <div className="rush-recap-hands">
            <span className="rush-recap-lab">The hands when you came in</span>
            {(["N", "E", "S", "W"] as BridgeSeat[]).map((seat) => (
              <div key={seat} className={`rush-recap-hand${mineSeats.has(seat) ? " is-you" : ""}`}>
                <span className="rush-recap-seat">{SEAT_FULL[seat]}{mineSeats.has(seat) ? " (you)" : ""}</span>
                <span className="rush-recap-cards"><HandLine cards={result.handoffHands[seat] ?? []} /></span>
              </div>
            ))}
          </div>
        )}

        {allTricks.length > 0 ? (
          <div className="rush-review">
            <span className="rush-recap-lab">Every trick — before you came in, and after</span>
            {allTricks.map(({ t, n }) => {
              const ds = decisionsByTrick.get(n) ?? [];
              // If any of your cards this trick was a real choice, show those;
              // otherwise a single "no difference" note.
              const real = ds.filter((d) => d.mattered);
              const shown = real.length ? real : ds.slice(0, 1);
              const worst = Math.max(0, ...real.map((d) => d.lostTricks));
              const pre = n < handoff;
              const tone = ds.length === 0 ? "" : worst > 0 ? " bad" : real.length ? " ok" : " flat";
              return (
                <Fragment key={n}>
                  {n === handoff && handoff > 1 && <div className="rush-handoff-mark">↓ you took over here ↓</div>}
                  <div className={`rush-trick-row${pre ? " pre" : ""}${tone}`}>
                    <span className="rush-trick-n">Trick {n}</span>
                    <span className="rush-trick-cards">
                      {t.cards.map((c, i) => (
                        <span
                          key={i}
                          className={`rush-trick-card${mineSeats.has(c.seat) ? " mine" : ""}${t.winner === c.seat ? " won" : ""}`}
                        >
                          {c.seat}&nbsp;<CardBit c={c.card} />
                        </span>
                      ))}
                    </span>
                    <span className={`rush-trick-won${wonByYourSide(t.winner) ? " mine" : ""}`}>
                      {t.winner ? `${SEAT_FULL[t.winner]} won` : ""}
                    </span>
                    {shown.length > 0 && (
                      <span className="rush-trick-mark">
                        {shown.map((d, k) => (
                          <span key={k} className="rush-mark-part">
                            {shown.length > 1 ? `${d.seat}: ` : ""}
                            {!d.mattered
                              ? "any card, same result"
                              : d.lostTricks === 0
                                ? "✓ best card"
                                : `✗ best ${d.bestCardKeys.map(cardLabel).join(" / ")} (−${d.lostTricks})`}
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                </Fragment>
              );
            })}
          </div>
        ) : result.decisions.length > 0 ? (
          <div className="rush-review">
            {result.decisions.map((d, i) => (
              <div key={i} className={`rush-trick-row ${!d.mattered ? "flat" : d.lostTricks === 0 ? "ok" : "bad"}`}>
                <span className="rush-trick-n">Trick {d.trick}</span>
                <span className="rush-trick-cards">{SEAT_FULL[d.seat]}&nbsp;{cardLabel(d.cardKey)}</span>
                <span className="rush-trick-mark">
                  {!d.mattered
                    ? "any card — same result"
                    : d.lostTricks === 0
                      ? "✓ best card"
                      : `✗ best ${d.bestCardKeys.map(cardLabel).join(" / ")} — cost ${d.lostTricks} trick${d.lostTricks === 1 ? "" : "s"}`}
                </span>
              </div>
            ))}
          </div>
        ) : null}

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
  const { hasRole, isSignedIn, loading } = useSession();
  const [landing, setLanding] = useState<RushLanding | null>(null);
  const [run, setRun] = useState<RushState | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [startBusy, setStartBusy] = useState(false);
  const [stepBusy, setStepBusy] = useState(false); // next-deal / stop
  const [dealClock, setDealClock] = useState(0);
  const [pendingPlay, setPendingPlay] = useState<PendingPlay | null>(null);
  const paced = usePacedDeal();
  const busy = startBusy || stepBusy || paced.busy;
  const timedOut = useRef(false);

  const loadLanding = useCallback(() => api.rushLanding().then(setLanding, setError), []);
  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [isSignedIn, loading, router]);
  useEffect(() => { if (hasRole("learner")) void loadLanding(); }, [hasRole, loadLanding]);

  // Set state from a server response; `freshDeal` seeds the per-deal clock —
  // true only when this response is the *start* of a deal (start / next
  // deal), never mid-deal (a card played into the same deal keeps the clock
  // running) — a plain assignment inside the caller's own callback, not a
  // synchronous setState-in-effect.
  const applyState = useCallback((s: RushState, freshDeal: boolean) => {
    setRun(s);
    if (freshDeal) {
      setPendingPlay(null);
      if (s.deal && s.deal.turn) {
        setDealClock(s.deal.secondsBudget);
        timedOut.current = false;
      }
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
    if (!run?.deal || paced.busy || (card && pendingPlay)) return;
    setError(null);
    const deal = run.deal;
    // Show your card on the table (and out of your hand) at once — don't wait
    // for the round-trip.
    if (card && deal.turn) setPendingPlay({ seat: deal.turn, card });
    void paced.runMove(
      { tricks: deal.tricks, currentTrick: deal.currentTrick },
      () => api.playRushCard(run.sessionId, card).then((s) => ({ tricks: s.deal!.tricks, currentTrick: s.deal!.currentTrick, full: s })),
      (next) => { setPendingPlay(null); applyState(next.full, false); },
      (e) => { setPendingPlay(null); setError(e); },
    );
  }, [run, paced, applyState, pendingPlay]);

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

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="The speed drill" />;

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
          <RushBoard deal={deal} reveal={paced.reveal} pending={pendingPlay} onPlay={playCard} busy={busy} />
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

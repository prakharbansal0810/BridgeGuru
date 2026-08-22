"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, type BridgeCard, type BridgeSeat, type PlacementState } from "@/lib/api";
import { LEVEL } from "@/lib/format";
import { useSession } from "@/lib/session";

const SUIT_SYMBOL = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;
const RANK = { 11: "J", 12: "Q", 13: "K", 14: "A" } as Record<number, string>;
const cardKey = (card: BridgeCard) => `${card.suit}${card.rank}`;

// How long a defender's card sits face-down (conceptually) before it
// appears — the whole point being reported here: without this, all of a
// defender's response landed in the same instant as your own click, with
// no way to actually watch what they did. Doesn't apply to your own card,
// which shows the moment you click it — that's your own action, not
// something to wait on.
const DEFENDER_REVEAL_MS = 2400;
// Once the 4th card of a trick lands, hold the full trick on the table for
// a beat before it's swept into history — otherwise the same "too fast to
// follow" complaint just moves to the moment a trick completes.
const TRICK_SETTLE_MS = 900;

type TrickPlay = { seat: BridgeSeat; card: BridgeCard };
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Every card played so far, in play order — completed tricks' cards first, then whatever's in progress. */
function flattenPlays(s: Pick<PlacementState, "tricks" | "currentTrick">): TrickPlay[] {
  return [...(s.tricks || []).flatMap((t) => t.cards), ...(s.currentTrick || [])];
}

function CardButton({ card, enabled, onClick }: { card: BridgeCard; enabled: boolean; onClick: () => void }) {
  return <button className={`playing-card suit-${card.suit.toLowerCase()}`} disabled={!enabled} onClick={onClick} aria-label={`${SUIT_SYMBOL[card.suit]} ${RANK[card.rank] || card.rank}`}><b>{RANK[card.rank] || card.rank}</b><span>{SUIT_SYMBOL[card.suit]}</span></button>;
}

/** One position on the table: the plain seat marker until that seat has played to the trick on display, then the actual card, framed in that seat's colour. */
function TrickSlot({ seat, play }: { seat: BridgeSeat; play?: TrickPlay }) {
  return (
    <div className={`trick-slot ${seat === "N" ? "north" : seat === "E" ? "east" : seat === "S" ? "south" : "west"}`}>
      {play ? (
        <span className={`trick-card suit-${play.card.suit.toLowerCase()}`} key={cardKey(play.card)}>
          <b>{RANK[play.card.rank] || play.card.rank}</b>
          <span>{SUIT_SYMBOL[play.card.suit]}</span>
        </span>
      ) : (
        <span className="seat-mark">{seat}</span>
      )}
    </div>
  );
}

function SeatLegend() {
  return (
    <div className="seat-legend">
      <span className="sn"><i />North · dummy</span>
      <span className="se"><i />East · defender</span>
      <span className="ss"><i />South · you</span>
      <span className="sw"><i />West · defender</span>
    </div>
  );
}

function DealStage({ state, onUpdate }: { state: PlacementState; onUpdate: (next: PlacementState) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // While set, this — not `state` — drives the trick display: the reveal
  // sequence below builds it up one card at a time. Hands/turn/legal moves
  // always come from `state` itself, since your own hand only ever changes
  // the instant you act, never mid-reveal.
  const [reveal, setReveal] = useState<{ tricks: NonNullable<PlacementState["tricks"]>; currentTrick: TrickPlay[] } | null>(null);
  const cancelled = useRef(false);
  useEffect(() => {
    // Reset on every effect run, not just set true in cleanup: dev
    // StrictMode mounts, cleans up, and mounts again for every component,
    // simulating an unmount without a real one — cleanup-only would leave
    // `cancelled.current` permanently true after that first simulated
    // cycle, silently skipping every guarded update below (including
    // `setBusy(false)` in play()'s own finally) for the component's whole
    // real lifetime. Same class of bug already hit once this session in
    // AppShell.tsx's theme persistence.
    cancelled.current = false;
    return () => { cancelled.current = true; };
  }, []);

  const legal = useMemo(() => new Set(state.legalCardKeys || []), [state.legalCardKeys]);
  const displayTricks = reveal ? reveal.tricks : state.tricks || [];
  const displayCurrentTrick = reveal ? reveal.currentTrick : state.currentTrick || [];
  const slotFor = (seat: BridgeSeat) => displayCurrentTrick.find((p) => p.seat === seat);

  async function play(seat: "N" | "S", card: BridgeCard) {
    setBusy(true);
    setError(null);
    try {
      const before = { tricks: state.tricks || [], currentTrick: state.currentTrick || [] };
      const next = await api.playPlacementCard(state.assessmentId, seat === "N" ? "dummy" : "declarer", card);
      const newPlays = flattenPlays(next).slice(flattenPlays(before).length);

      if (newPlays.length <= 1) {
        // Just your own card — nothing to watch for, hand off immediately.
        onUpdate(next);
        return;
      }

      // Reveal your own card straight away, then each defender response
      // after its own delay. `working` only ever grows (a trick can hold
      // up to 4 cards here before the true state — which has already
      // filed it into `tricks` — takes over), so the table can show a
      // completed trick at all four seats for a moment before it clears.
      let working: TrickPlay[] = [...before.currentTrick, newPlays[0]];
      if (cancelled.current) return;
      setReveal({ tricks: before.tricks, currentTrick: working });

      for (let i = 1; i < newPlays.length; i++) {
        await delay(DEFENDER_REVEAL_MS);
        if (cancelled.current) return;
        working = [...working, newPlays[i]];
        setReveal({ tricks: before.tricks, currentTrick: working });
      }

      await delay(TRICK_SETTLE_MS);
      if (cancelled.current) return;
      onUpdate(next);
      setReveal(null);
    } catch (err) {
      if (!cancelled.current) setError(err instanceof Error ? err.message : "That card could not be played.");
    } finally {
      if (!cancelled.current) setBusy(false);
    }
  }

  const hand = (seat: BridgeSeat) => (
    <div className="card-hand">
      {(state.hands?.[seat] || []).map((card) => (
        <CardButton key={cardKey(card)} card={card} enabled={!busy && state.turn === seat && legal.has(cardKey(card))} onClick={() => play(seat as "N" | "S", card)} />
      ))}
    </div>
  );

  return (
    <>
      <div className="phead">
        <span className="lab">Adaptive placement · {state.difficulty} challenge</span>
        <h1>Plan and play the deal</h1>
        <p className="sub">You are South, declarer in 3NT. Play both your hand and dummy. Legal choices are highlighted; defenders play automatically.</p>
      </div>
      <div className="deal-status">
        <span className="badge badge-k">{state.contract}</span>
        <span className="small muted">{displayTricks.length} of 13 tricks complete</span>
        <span className="small"><b>{reveal ? "Defenders are playing" : state.turn === "N" ? "Your turn from dummy" : state.turn === "S" ? "Your turn from South" : "Defenders are playing"}</b></span>
      </div>
      <SeatLegend />
      <div className="placement-table">
        <div className="table-hand north"><span className="lab">North · Dummy</span>{hand("N")}</div>
        <TrickSlot seat="N" play={slotFor("N")} />
        <TrickSlot seat="W" play={slotFor("W")} />
        <span className="trick-centre">{displayCurrentTrick.length ? `Trick ${displayTricks.length + 1}` : "Next trick"}</span>
        <TrickSlot seat="E" play={slotFor("E")} />
        <TrickSlot seat="S" play={slotFor("S")} />
        <div className="table-hand south"><span className="lab">South · Declarer</span>{hand("S")}</div>
      </div>
      {error && <p className="feedback">{error}</p>}
      <p className="small dim placement-hint">Think before each card: count your immediate winners, identify the suit that can produce more tricks, then protect your entries.</p>
    </>
  );
}

function ResultStage({ state }: { state: PlacementState }) {
  const outcome = state.decisionPointStatus === "correct" ? "You recognised and took the key finesse." : state.decisionPointStatus === "not_reached" ? "The key declarer-play decision was not reached in this deal." : "The deal contained a finesse opportunity that was missed this time.";
  return <><div className="phead"><span className="lab">Placement complete</span><h1>Your indicative level is {LEVEL[state.resultLevel || ""] || state.resultLevel}</h1><p className="sub">This result reflects observed play in a freshly generated deal. Your instructor can refine it through further observation.</p></div>
    <div className="result-grid"><div className="panel"><div className="panel-b"><span className="lab">Assessment summary</span><div className="result-score"><strong>{state.declarerTricksWon}</strong><span>Declarer tricks</span></div><p className="learning-result">{outcome}</p></div></div><div className="panel"><div className="panel-b"><span className="lab">Recommended starting point</span><h2>{state.recommendation?.title}</h2><ul className="concept-list">{state.recommendation?.concepts.map((concept) => <li key={concept}>{concept}</li>)}</ul><Link href="/find-instructor" className="btn btn-p">Find the right instructor →</Link></div></div></div>
    <div className="btn-row" style={{ marginTop: "var(--s4)" }}><Link href="/learner-dashboard" className="btn btn-q">Back to my learning</Link><Link href="/learner-quiz" className="btn btn-q">Start a new assessment</Link></div></>;
}

export default function PlacementDealPage() {
  const router = useRouter(); const { hasRole, loading } = useSession(); const [state, setState] = useState<PlacementState | null>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [loading, hasRole, router]);
  useEffect(() => { if (!hasRole("learner")) return; api.placementState().then(setState).catch((err) => { if (err instanceof ApiError && err.status === 404) router.replace("/learner-quiz"); else setError(err instanceof Error ? err.message : "Unable to load placement."); }); }, [hasRole, router]);
  if (error) return <div className="note"><h4>Placement unavailable</h4><p className="small">{error}</p></div>;
  if (!state) return <p className="small dim">Preparing your placement…</p>;
  if (state.status === "deal_in_progress") return <DealStage state={state} onUpdate={setState} />;
  return <ResultStage state={state} />;
}

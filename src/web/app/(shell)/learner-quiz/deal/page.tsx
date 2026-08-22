"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, type BridgeCard, type BridgeSeat, type DealAnalysis, type PlacementState, type TrickPlayAnalysis } from "@/lib/api";
import { LEVEL } from "@/lib/format";
import { useSession } from "@/lib/session";

const SUIT_SYMBOL = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;
const RANK = { 11: "J", 12: "Q", 13: "K", 14: "A" } as Record<number, string>;
const cardKey = (card: BridgeCard) => `${card.suit}${card.rank}`;
// Matches the vendored deck's own file naming exactly — rank first
// ("2".."10","J","Q","K","A"), then the suit letter, no separator.
const cardImageSrc = (card: BridgeCard) => `/cards/${RANK[card.rank] || card.rank}${card.suit}.svg`;
const SEAT_LABEL: Record<BridgeSeat, string> = { N: "North · Dummy", E: "East · Defender", S: "South · Declarer", W: "West · Defender" };
const SEAT_CLASS: Record<BridgeSeat, string> = { N: "n", E: "e", S: "s", W: "w" };
// A real table keeps one shared pile per partnership, not one per seat —
// North+South's tricks always collect toward South, East+West's always
// toward West, regardless of which specific seat of the pair actually
// held the winning card.
const pairOf = (winner: BridgeSeat): "S" | "W" => (winner === "N" || winner === "S" ? "S" : "W");

// How long a defender's card sits before it appears — the whole point
// being addressed here: without this, a defender's response to your card
// landed in the same instant as your own click, with no way to actually
// watch what they did. Doesn't apply to your own card, which shows the
// moment you click it.
const DEFENDER_REVEAL_MS = 2400;
// Once the 4th card of a trick lands, hold the complete trick on the
// table for a real beat before it's swept toward whoever won it.
const TRICK_SETTLE_MS = 1700;
// How long the "swept toward the winner" collect animation gets to play
// before the arena actually clears.
const COLLECT_MS = 600;

type TrickPlay = { seat: BridgeSeat; card: BridgeCard };
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Every card played so far, in play order — completed tricks' cards first, then whatever's in progress. */
function flattenPlays(s: Pick<PlacementState, "tricks" | "currentTrick">): TrickPlay[] {
  return [...(s.tricks || []).flatMap((t) => t.cards), ...(s.currentTrick || [])];
}

function CardButton({ card, enabled, onClick }: { card: BridgeCard; enabled: boolean; onClick: () => void }) {
  return (
    <button className="playing-card" disabled={!enabled} onClick={onClick} aria-label={`${SUIT_SYMBOL[card.suit]} ${RANK[card.rank] || card.rank}`}>
      <img src={cardImageSrc(card)} alt="" draggable={false} />
    </button>
  );
}

/** One of the four positions in the arena — just the card once it's played, sliding in from that seat's own side. Identity now lives on the avatars/labels around the table, not here, so an empty trick doesn't show four idle markers. */
function ArenaSlot({ seat, play }: { seat: BridgeSeat; play?: TrickPlay }) {
  return (
    <div className={`arena-slot ${SEAT_CLASS[seat]}`}>
      {play && (
        <span className="trick-card" key={cardKey(play.card)}>
          <img src={cardImageSrc(play.card)} alt={`${SUIT_SYMBOL[play.card.suit]} ${RANK[play.card.rank] || play.card.rank}, played by ${SEAT_LABEL[seat]}`} draggable={false} />
        </span>
      )}
    </div>
  );
}

/** The compass marker and stand-in "player" for one seat in one — a bordered circle in that seat's colour, showing the seat letter today and a real player's initials once this is played against actual people rather than North/dummy and two bots. Pulses while it's genuinely that seat's turn to act. */
function SeatAvatar({ seat, active }: { seat: BridgeSeat; active: boolean }) {
  return <span className={`seat-avatar ${SEAT_CLASS[seat]}${active ? " on-turn" : ""}`}>{seat}</span>;
}

function SeatLegend() {
  return (
    <div className="seat-legend">
      <span className="sn"><i />{SEAT_LABEL.N}</span>
      <span className="se"><i />{SEAT_LABEL.E}</span>
      <span className="ss"><i />{SEAT_LABEL.S}</span>
      <span className="sw"><i />{SEAT_LABEL.W}</span>
    </div>
  );
}

function DealStage({ state, onUpdate }: { state: PlacementState; onUpdate: (next: PlacementState) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // While set, this — not `state` — drives the arena and the turn
  // pointer: the reveal sequence below builds it up one card at a time,
  // tracks whichever seat is currently being waited on, and briefly flags
  // a winning seat once a trick completes so the collect animation can
  // run. Hands/legal moves always come from `state` itself, since your
  // own hand only ever changes the instant you act, never mid-reveal.
  const [reveal, setReveal] = useState<{ tricks: NonNullable<PlacementState["tricks"]>; currentTrick: TrickPlay[]; collecting: BridgeSeat | null; activeSeat: BridgeSeat | null } | null>(null);
  const cancelled = useRef(false);
  useEffect(() => {
    // Reset on every effect run, not just set true in cleanup: dev
    // StrictMode mounts, cleans up, and mounts again for every component,
    // simulating an unmount without a real one — cleanup-only would leave
    // `cancelled.current` permanently true after that first simulated
    // cycle, silently skipping every guarded update below (including
    // `setBusy(false)` in play()'s own finally) for the component's whole
    // real lifetime.
    cancelled.current = false;
    return () => { cancelled.current = true; };
  }, []);

  const legal = useMemo(() => new Set(state.legalCardKeys || []), [state.legalCardKeys]);
  const displayTricks = reveal ? reveal.tricks : state.tricks || [];
  const displayCurrentTrick = reveal ? reveal.currentTrick : state.currentTrick || [];
  const collecting = reveal?.collecting ?? null;
  const activeSeat = reveal ? reveal.activeSeat : state.turn ?? null;
  const slotFor = (seat: BridgeSeat) => displayCurrentTrick.find((p) => p.seat === seat);
  const remaining = (seat: BridgeSeat) => 13 - flattenPlays({ tricks: displayTricks, currentTrick: displayCurrentTrick }).filter((p) => p.seat === seat).length;

  async function play(seat: "N" | "S", card: BridgeCard) {
    setBusy(true);
    setError(null);
    try {
      const before = { tricks: state.tricks || [], currentTrick: state.currentTrick || [] };
      const next = await api.playPlacementCard(state.assessmentId, seat === "N" ? "dummy" : "declarer", card);
      const newPlays = flattenPlays(next).slice(flattenPlays(before).length);

      // Reveal your own card straight away, then each defender response
      // after its own delay — the turn pointer moves to whichever seat
      // is next up at every step, so it's always showing who the table
      // is actually waiting on.
      let working: TrickPlay[] = [...before.currentTrick, newPlays[0]];
      if (cancelled.current) return;
      setReveal({ tricks: before.tricks, currentTrick: working, collecting: null, activeSeat: newPlays[1]?.seat ?? null });

      for (let i = 1; i < newPlays.length; i++) {
        await delay(DEFENDER_REVEAL_MS);
        if (cancelled.current) return;
        working = [...working, newPlays[i]];
        setReveal({ tricks: before.tricks, currentTrick: working, collecting: null, activeSeat: newPlays[i + 1]?.seat ?? null });
      }

      if (working.length === 4) {
        // The trick completed as part of this action — hold it fully
        // visible, then sweep it toward the winning pair's shared pile.
        await delay(TRICK_SETTLE_MS);
        if (cancelled.current) return;
        const winner = next.tricks?.[before.tricks.length]?.winner ?? null;
        setReveal({ tricks: before.tricks, currentTrick: working, collecting: winner ? pairOf(winner) : null, activeSeat: null });
        await delay(COLLECT_MS);
        if (cancelled.current) return;
      }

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

  const sideRail = (seat: "E" | "W") => (
    <div className={`side-rail ${seat === "W" ? "west" : "east"}`}>
      <div className="side-id">
        <SeatAvatar seat={seat} active={activeSeat === seat} />
        <span className="side-label">{SEAT_LABEL[seat]}</span>
      </div>
      <div className="facedown-stack">{Array.from({ length: remaining(seat) }).map((_, i) => <span className="facedown" key={i} />)}</div>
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
      <div className="deal-table">
        <div className="seat-heading n">
          <SeatAvatar seat="N" active={activeSeat === "N"} />
          <span className="seat-label">{SEAT_LABEL.N}</span>
        </div>
        {hand("N")}
        <div className="table-mid">
          {sideRail("W")}
          <div className={`trick-arena${collecting ? ` collecting-${SEAT_CLASS[collecting]}` : ""}`}>
            <ArenaSlot seat="N" play={slotFor("N")} />
            <ArenaSlot seat="E" play={slotFor("E")} />
            <ArenaSlot seat="S" play={slotFor("S")} />
            <ArenaSlot seat="W" play={slotFor("W")} />
            {!displayCurrentTrick.length && <span className="trick-centre-label">{displayTricks.length >= 13 ? "Deal complete" : `Trick ${displayTricks.length + 1}`}</span>}
          </div>
          {sideRail("E")}
        </div>
        {hand("S")}
        <div className="seat-heading s">
          <SeatAvatar seat="S" active={activeSeat === "S"} />
          <span className="seat-label">{SEAT_LABEL.S}</span>
        </div>
      </div>
      {error && <p className="feedback">{error}</p>}
      <p className="small dim placement-hint">Think before each card: count your immediate winners, identify the suit that can produce more tricks, then protect your entries.</p>
      <p className="small dim card-credit">Card artwork: <a href="https://github.com/notpeter/Vector-Playing-Cards" target="_blank" rel="noopener noreferrer">Byron Knoll, public domain</a>.</p>
    </>
  );
}

function AnalysisRow({ play }: { play: TrickPlayAnalysis }) {
  return (
    <div className={`analysis-row ${play.wasOptimal ? "optimal" : "suboptimal"}`}>
      <span className="trick-no">Trick {play.trickNumber}</span>
      <div className="analysis-cards">
        <span className="small muted">{SEAT_LABEL[play.seat]} played</span>
        <img src={cardImageSrc(play.cardPlayed)} alt={`${SUIT_SYMBOL[play.cardPlayed.suit]} ${RANK[play.cardPlayed.rank] || play.cardPlayed.rank}`} />
        {!play.wasOptimal && (
          <span className="analysis-better small muted">
            — best was{" "}
            {play.betterCards.map((c) => (
              <img key={cardKey(c)} src={cardImageSrc(c)} alt={`${SUIT_SYMBOL[c.suit]} ${RANK[c.rank] || c.rank}`} />
            ))}
          </span>
        )}
      </div>
      <span className="analysis-verdict">{play.wasOptimal ? "Optimal" : `${play.tricksLost} trick${play.tricksLost === 1 ? "" : "s"} lost`}</span>
    </div>
  );
}

/** Real double-dummy analysis, computed on demand (not eagerly — see api.dealAnalysis's own comment on why this is a real, multi-second solve unlike the rest of this API). */
function AnalysisPanel() {
  const [status, setStatus] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [analysis, setAnalysis] = useState<DealAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setStatus("loading");
    setError(null);
    try {
      setAnalysis(await api.dealAnalysis());
      setStatus("loaded");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the analysis.");
      setStatus("error");
    }
  }

  return (
    <div className="panel" style={{ marginTop: "var(--s4)" }}>
      <div className="panel-b">
        <span className="lab">Trick-by-trick analysis</span>
        {status === "idle" && (
          <>
            <p className="small muted" style={{ marginTop: "var(--s2)" }}>See the double-dummy-optimal card at every point you were on play, and how your actual line compares.</p>
            <button className="btn btn-p" style={{ marginTop: "var(--s3)" }} onClick={load}>See what you could have played</button>
          </>
        )}
        {status === "loading" && <p className="small dim" style={{ marginTop: "var(--s2)" }}>Solving every position in the deal — this takes a few seconds&hellip;</p>}
        {status === "error" && (
          <>
            <p className="feedback" style={{ marginTop: "var(--s2)" }}>{error}</p>
            <button className="btn btn-q" style={{ marginTop: "var(--s3)" }} onClick={load}>Try again</button>
          </>
        )}
        {status === "loaded" && analysis && (
          <>
            <div className="analysis-summary" style={{ marginTop: "var(--s3)" }}>
              {analysis.totalTricksLost === 0 ? (
                <strong style={{ color: "var(--good)" }}>Every decision was double-dummy optimal</strong>
              ) : (
                <>
                  <strong>{analysis.totalTricksLost}</strong>
                  <span className="small muted">trick{analysis.totalTricksLost === 1 ? "" : "s"} given up to non-optimal play, across {analysis.plays.length} decision{analysis.plays.length === 1 ? "" : "s"}</span>
                </>
              )}
            </div>
            <div className="analysis-list">
              {analysis.plays.map((play) => <AnalysisRow key={`${play.trickNumber}-${play.seat}`} play={play} />)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ResultStage({ state }: { state: PlacementState }) {
  const outcome = state.decisionPointStatus === "correct" ? "You recognised and took the key finesse." : state.decisionPointStatus === "not_reached" ? "The key declarer-play decision was not reached in this deal." : "The deal contained a finesse opportunity that was missed this time.";
  return <><div className="phead"><span className="lab">Placement complete</span><h1>Your indicative level is {LEVEL[state.resultLevel || ""] || state.resultLevel}</h1><p className="sub">This result reflects observed play in a freshly generated deal. Your instructor can refine it through further observation.</p></div>
    <div className="result-grid"><div className="panel"><div className="panel-b"><span className="lab">Assessment summary</span><div className="result-score"><strong>{state.declarerTricksWon}</strong><span>Declarer tricks</span></div><p className="learning-result">{outcome}</p></div></div><div className="panel"><div className="panel-b"><span className="lab">Recommended starting point</span><h2>{state.recommendation?.title}</h2><ul className="concept-list">{state.recommendation?.concepts.map((concept) => <li key={concept}>{concept}</li>)}</ul><Link href="/find-instructor" className="btn btn-p">Find the right instructor →</Link></div></div></div>
    <AnalysisPanel />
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

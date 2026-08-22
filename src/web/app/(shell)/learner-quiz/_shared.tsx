"use client";

// Shared between the live-play deal page (deal/page.tsx) and the
// past-assessment history pages (history/page.tsx, history/[id]/page.tsx)
// — the same table visuals and result/analysis presentation regardless of
// whether the deal is being played live or revisited afterward.
import Link from "next/link";
import { useMemo, useState } from "react";
import type { BridgeCard, BridgeSeat, DealAnalysis, PlacementState, TrickPlayAnalysis } from "@/lib/api";

export const SUIT_SYMBOL = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;
export const RANK = { 11: "J", 12: "Q", 13: "K", 14: "A" } as Record<number, string>;
export const cardKey = (card: BridgeCard) => `${card.suit}${card.rank}`;
// Matches the vendored deck's own file naming exactly — rank first
// ("2".."10","J","Q","K","A"), then the suit letter, no separator.
export const cardImageSrc = (card: BridgeCard) => `/cards/${RANK[card.rank] || card.rank}${card.suit}.svg`;
export const SEAT_LABEL: Record<BridgeSeat, string> = { N: "North · Dummy", E: "East · Defender", S: "South · Declarer", W: "West · Defender" };
export const SEAT_CLASS: Record<BridgeSeat, string> = { N: "n", E: "e", S: "s", W: "w" };
// A real table keeps one shared pile per partnership, not one per seat —
// North+South's tricks always collect toward South, East+West's always
// toward West, regardless of which specific seat of the pair actually
// held the winning card.
export const pairOf = (winner: BridgeSeat): "S" | "W" => (winner === "N" || winner === "S" ? "S" : "W");

export type ArenaTrickCard = { seat: BridgeSeat; card: BridgeCard };

/** One of the four positions in the arena — just the card once it's played, sliding in from that seat's own side (or, in the replay, simply present). `winner` outlines the slot that took the trick. */
export function ArenaSlot({ seat, play, winner }: { seat: BridgeSeat; play?: ArenaTrickCard; winner?: boolean }) {
  return (
    <div className={`arena-slot ${SEAT_CLASS[seat]}${winner ? " winner" : ""}`}>
      {play && (
        <span className="trick-card" key={cardKey(play.card)}>
          <img src={cardImageSrc(play.card)} alt={`${SUIT_SYMBOL[play.card.suit]} ${RANK[play.card.rank] || play.card.rank}, played by ${SEAT_LABEL[seat]}`} draggable={false} />
        </span>
      )}
    </div>
  );
}

/** The compass marker and stand-in "player" for one seat — a bordered circle in that seat's colour, showing the seat letter today and a real player's initials once this is played against actual people rather than North/dummy and two bots. Pulses while it's genuinely that seat's turn to act. */
export function SeatAvatar({ seat, active }: { seat: BridgeSeat; active: boolean }) {
  return <span className={`seat-avatar ${SEAT_CLASS[seat]}${active ? " on-turn" : ""}`}>{seat}</span>;
}

export function SeatLegend() {
  return (
    <div className="seat-legend">
      <span className="sn"><i />{SEAT_LABEL.N}</span>
      <span className="se"><i />{SEAT_LABEL.E}</span>
      <span className="ss"><i />{SEAT_LABEL.S}</span>
      <span className="sw"><i />{SEAT_LABEL.W}</span>
    </div>
  );
}

/** Small "tricks won" badge for one partnership — a couple of fanned card-backs plus a running count, the same visual language as the side rail's facedown-stack. `pair` is "S" for North/South, "W" for East/West (matches pairOf's own convention). */
export function TrickPile({ pair, count }: { pair: "S" | "W"; count: number }) {
  const label = pair === "S" ? "N/S" : "E/W";
  return (
    <div className={`trick-pile ${SEAT_CLASS[pair]}`}>
      <div className="trick-pile-cards" aria-hidden="true">
        <span className="facedown-sm" />
        {count > 0 && <span className="facedown-sm" />}
      </div>
      <span className="trick-pile-count">{label} {count}</span>
    </div>
  );
}

/** The "how did it go" summary panel — assessment score, key-decision outcome, and the recommended next step. Shared by the just-finished result screen and the history detail page, which show the same information for a completed assessment either way. */
export function ResultSummary({ state }: { state: PlacementState }) {
  const outcome = state.decisionPointStatus === "correct" ? "You recognised and took the key finesse." : state.decisionPointStatus === "not_reached" ? "The key declarer-play decision was not reached in this deal." : "The deal contained a finesse opportunity that was missed this time.";
  return (
    <div className="result-grid">
      <div className="panel"><div className="panel-b">
        <span className="lab">Assessment summary</span>
        <div className="result-score"><strong>{state.declarerTricksWon}</strong><span>Declarer tricks</span></div>
        <p className="learning-result">{outcome}</p>
      </div></div>
      <div className="panel"><div className="panel-b">
        <span className="lab">Recommended starting point</span>
        <h2>{state.recommendation?.title}</h2>
        <ul className="concept-list">{state.recommendation?.concepts.map((concept) => <li key={concept}>{concept}</li>)}</ul>
        <Link href="/find-instructor" className="btn btn-p">Find the right instructor →</Link>
      </div></div>
    </div>
  );
}

/**
 * Replays the completed deal trick by trick — all four hands, the actual
 * winner, and (for whichever N/S decision in that trick wasn't
 * double-dummy optimal) a callout naming the better card(s) and why. A
 * numbered strip lets you jump straight to any trick; tricks containing a
 * mistake are marked on the strip itself, so you can find them without
 * stepping through all thirteen. Replaces the old flat vertical list,
 * which showed the same trick number twice whenever both North's and
 * South's plays in one trick were being reported (a trick always has
 * exactly one of each).
 */
export function ReplayAnalysis({ tricks, analysis }: { tricks: NonNullable<PlacementState["tricks"]>; analysis: DealAnalysis }) {
  const [trickIndex, setTrickIndex] = useState(0);
  const total = tricks.length;
  const trickNumber = trickIndex + 1;
  const trick = tricks[trickIndex];

  const mistakeTrickNumbers = useMemo(() => new Set(analysis.plays.filter((p) => !p.wasOptimal).map((p) => p.trickNumber)), [analysis.plays]);
  const playsThisTrick = useMemo(() => analysis.plays.filter((p) => p.trickNumber === trickNumber), [analysis.plays, trickNumber]);
  const { ns, ew } = useMemo(() => {
    let ns = 0, ew = 0;
    for (let i = 0; i <= trickIndex; i++) {
      const w = tricks[i].winner;
      if (!w) continue;
      if (pairOf(w) === "S") ns++; else ew++;
    }
    return { ns, ew };
  }, [tricks, trickIndex]);

  const slotFor = (seat: BridgeSeat) => trick.cards.find((c) => c.seat === seat);

  return (
    <div className="replay">
      <div className="replay-tally">
        <span className="small muted">Trick {trickNumber} of {total}</span>
        <span className="small"><b>N/S {ns} · E/W {ew}</b></span>
      </div>
      <div className="trick-nav" role="tablist" aria-label="Jump to a trick">
        {tricks.map((_, i) => {
          const n = i + 1;
          return (
            <button
              key={n}
              type="button"
              role="tab"
              aria-selected={trickIndex === i}
              className={`trick-chip${trickIndex === i ? " selected" : ""}${mistakeTrickNumbers.has(n) ? " mistake" : ""}`}
              onClick={() => setTrickIndex(i)}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="btn-row replay-controls">
        <button className="btn btn-q btn-sm" disabled={trickIndex === 0} onClick={() => setTrickIndex((i) => Math.max(0, i - 1))}>← Previous trick</button>
        <button className="btn btn-q btn-sm" disabled={trickIndex === total - 1} onClick={() => setTrickIndex((i) => Math.min(total - 1, i + 1))}>Next trick →</button>
      </div>
      <div className="trick-arena replay-arena">
        <ArenaSlot seat="N" play={slotFor("N")} winner={trick.winner === "N"} />
        <ArenaSlot seat="E" play={slotFor("E")} winner={trick.winner === "E"} />
        <ArenaSlot seat="S" play={slotFor("S")} winner={trick.winner === "S"} />
        <ArenaSlot seat="W" play={slotFor("W")} winner={trick.winner === "W"} />
        {trick.winner && <span className="trick-centre-label">Won by {SEAT_LABEL[trick.winner].split(" ")[0]}</span>}
      </div>
      {playsThisTrick.length === 0 && <p className="small dim" style={{ textAlign: "center" }}>Neither North nor South was on play this trick — the defense led and won it outright.</p>}
      {playsThisTrick.map((play) => <TrickMistake key={play.seat} play={play} />)}
    </div>
  );
}

function TrickMistake({ play }: { play: TrickPlayAnalysis }) {
  if (play.wasOptimal) {
    return <div className="analysis-row optimal"><span className="analysis-verdict">✓ {SEAT_LABEL[play.seat]}&rsquo;s {cardName(play.cardPlayed)} was double-dummy optimal.</span></div>;
  }
  return (
    <div className="analysis-row suboptimal">
      <div className="analysis-cards">
        <span className="small muted">{SEAT_LABEL[play.seat]} played</span>
        <img src={cardImageSrc(play.cardPlayed)} alt={cardName(play.cardPlayed)} />
        <span className="analysis-better small muted">
          — best was{" "}
          {play.betterCards.map((c) => (
            <img key={cardKey(c)} src={cardImageSrc(c)} alt={cardName(c)} />
          ))}
        </span>
        <span className="analysis-verdict">{play.tricksLost} trick{play.tricksLost === 1 ? "" : "s"} lost</span>
      </div>
      {play.commentary && <p className="analysis-commentary small">{play.commentary}</p>}
    </div>
  );
}

function cardName(card: BridgeCard) { return `${SUIT_SYMBOL[card.suit]} ${RANK[card.rank] || card.rank}`; }

/** Real double-dummy analysis, computed on demand (not eagerly — see api.dealAnalysis's own comment on why this is a real, multi-second solve unlike the rest of this API). `load` is passed in so the deal page and the history page can point it at different endpoints (the current attempt vs. one specific past one). */
export function AnalysisPanel({ tricks, load }: { tricks: NonNullable<PlacementState["tricks"]>; load: () => Promise<DealAnalysis> }) {
  const [status, setStatus] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [analysis, setAnalysis] = useState<DealAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setStatus("loading");
    setError(null);
    try {
      setAnalysis(await load());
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
            <p className="small muted" style={{ marginTop: "var(--s2)" }}>Replay the deal card by card and see the double-dummy-optimal play at every point you were on play.</p>
            <button className="btn btn-p" style={{ marginTop: "var(--s3)" }} onClick={run}>See what you could have played</button>
          </>
        )}
        {status === "loading" && <p className="small dim" style={{ marginTop: "var(--s2)" }}>Solving every position in the deal — this takes a few seconds&hellip;</p>}
        {status === "error" && (
          <>
            <p className="feedback" style={{ marginTop: "var(--s2)" }}>{error}</p>
            <button className="btn btn-q" style={{ marginTop: "var(--s3)" }} onClick={run}>Try again</button>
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
            <ReplayAnalysis tricks={tricks} analysis={analysis} />
          </>
        )}
      </div>
    </div>
  );
}

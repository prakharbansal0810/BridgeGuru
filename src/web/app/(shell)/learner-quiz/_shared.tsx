"use client";

// Shared between the live-play deal page (deal/page.tsx) and the
// past-assessment history pages (history/page.tsx, history/[id]/page.tsx)
// — the same table visuals and result/analysis presentation regardless of
// whether the deal is being played live or revisited afterward.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { AuctionCall, BridgeCard, BridgeSeat, DealAnalysis, PlacementRetryState, PlacementState, RetryMove, TrickPlayAnalysis } from "@/lib/api";
import { useCardView, type CardView } from "@/lib/cardView";
import { LEVEL } from "@/lib/format";

export const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// House display order: spades, hearts, clubs, diamonds — alternating
// colour so two red or two black suits never sit next to each other.
const DISPLAY_SUIT_ORDER: Record<BridgeCard["suit"], number> = { S: 0, H: 1, C: 2, D: 3 };
/** Sort a hand for display: by house suit order, then rank high to low. */
export const sortForDisplay = (cards: BridgeCard[]): BridgeCard[] =>
  [...cards].sort((a, b) => DISPLAY_SUIT_ORDER[a.suit] - DISPLAY_SUIT_ORDER[b.suit] || b.rank - a.rank);

// ---- shared "watch the bots play" pacing (every live deal surface) -------
// The server returns the whole result of your move at once — your card
// plus every automatic card that follows before it's your turn again.
// Without pacing those all land in the same instant and you never see
// what each seat did. These reveal them one at a time.

/** One automatic card sits this long before the next appears. */
export const DEAL_REVEAL_MS = 2500;
/** A completed 4-card trick is held fully visible this long before it sweeps to the winner. */
export const DEAL_SETTLE_MS = 1700;
/** The sweep-to-winner animation. */
export const DEAL_COLLECT_MS = 600;

type DealSeq = {
  tricks?: { cards: { seat: BridgeSeat; card: BridgeCard }[]; winner?: BridgeSeat }[];
  currentTrick?: { seat: BridgeSeat; card: BridgeCard }[];
};
type PacedPlay = { seat: BridgeSeat; card: BridgeCard };

export interface PacedReveal {
  tricks: { cards: { seat: BridgeSeat; card: BridgeCard }[]; winner?: BridgeSeat }[];
  currentTrick: PacedPlay[];
  collecting: "S" | "W" | null;
  activeSeat: BridgeSeat | null;
}

const flattenSeq = (s: DealSeq): PacedPlay[] => [
  ...(s.tricks ?? []).flatMap((t) => t.cards),
  ...(s.currentTrick ?? []),
];

/**
 * Drives the "bots are playing" beat for a live deal. Call `runMove` with
 * the pre-move snapshot, a thunk that performs the move and returns the
 * new state, and a `commit` that stores it. Your own card shows at once;
 * each automatic card that follows is revealed `DEAL_REVEAL_MS` later,
 * with a completed trick held and swept. While `reveal` is non-null it —
 * not the raw state — should drive the arena, turn pointer and trick
 * counts (hands still come from the state; your hand only changes when
 * you act). A driven full-deal playout (> 8 new cards) is committed
 * straight away rather than sat through.
 */
export function usePacedDeal() {
  const [reveal, setReveal] = useState<PacedReveal | null>(null);
  const [busy, setBusy] = useState(false);
  const cancelled = useRef(false);
  useEffect(() => {
    cancelled.current = false;
    return () => { cancelled.current = true; };
  }, []);

  const runMove = useCallback(
    async <S extends DealSeq>(
      before: DealSeq,
      move: () => Promise<S>,
      commit: (next: S) => void,
      onError?: (error: unknown) => void,
    ): Promise<void> => {
      setBusy(true);
      try {
        const beforeTricks = before.tricks ?? [];
        const beforeCurrent = before.currentTrick ?? [];
        const next = await move();
        const nextTricks = next.tricks ?? [];
        const newPlays = flattenSeq(next).slice(flattenSeq({ tricks: beforeTricks, currentTrick: beforeCurrent }).length);

        const land = () => { if (!cancelled.current) { commit(next); setReveal(null); } };
        // Nothing automatic followed (you just led), or the server drove
        // the whole rest of the deal (a one-decision drill) — just land.
        if (newPlays.length <= 1 || newPlays.length > 8) { land(); return; }

        // Walk the new cards trick by trick: your own card shows at once,
        // every automatic card after it waits DEAL_REVEAL_MS, and a
        // completed trick is held then swept before the next one starts.
        let done = [...beforeTricks];
        let cur: PacedPlay[] = [...beforeCurrent];
        for (let i = 0; i < newPlays.length; i++) {
          if (i > 0) {
            await delay(DEAL_REVEAL_MS);
            if (cancelled.current) return;
          }
          cur = [...cur, newPlays[i]];
          setReveal({ tricks: done, currentTrick: cur, collecting: null, activeSeat: newPlays[i + 1]?.seat ?? null });

          if (cur.length === 4) {
            await delay(DEAL_SETTLE_MS);
            if (cancelled.current) return;
            const settled = nextTricks[done.length];
            const winner = settled?.winner ?? null;
            setReveal({ tricks: done, currentTrick: cur, collecting: winner ? pairOf(winner) : null, activeSeat: null });
            await delay(DEAL_COLLECT_MS);
            if (cancelled.current) return;
            done = settled ? [...done, settled] : done;
            cur = [];
            setReveal({ tricks: done, currentTrick: cur, collecting: null, activeSeat: newPlays[i + 1]?.seat ?? null });
          }
        }
        land();
      } catch (error) {
        if (!cancelled.current) onError?.(error);
      } finally {
        if (!cancelled.current) setBusy(false);
      }
    },
    [],
  );

  return { reveal, busy, setBusy, runMove };
}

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

// Clockwise seat order, and the perspective rotation the table uses: every
// screen puts *its* viewer at the bottom and wraps the other three around
// the same way a real table does. `visualPos` maps a real seat to where it
// sits on screen given who's at the bottom. bottom "S" reproduces the
// original fixed layout exactly (N top, W left, E right).
export const SEATS_CW: readonly BridgeSeat[] = ["N", "E", "S", "W"];
export const partnerOf = (s: BridgeSeat): BridgeSeat => SEATS_CW[(SEATS_CW.indexOf(s) + 2) % 4];
export type TablePos = "top" | "right" | "bottom" | "left";
export const visualPos = (seat: BridgeSeat, bottom: BridgeSeat): TablePos => {
  const d = (SEATS_CW.indexOf(seat) - SEATS_CW.indexOf(bottom) + 4) % 4;
  return (["bottom", "left", "top", "right"] as const)[d];
};

function callLabel(call: AuctionCall) {
  if (call.type === "pass") return "Pass";
  if (call.type === "double") return "Double";
  if (call.type === "redouble") return "Redouble";
  const strain = { C: "♣", D: "♦", H: "♥", S: "♠", NT: "NT" }[call.strain];
  return `${call.level}${strain}`;
}

export function PlacementDimensions({ state }: { state: PlacementState }) {
  if (!state.dimensions) return null;
  const accepted = state.dimensions.bidding.preferred + state.dimensions.bidding.acceptable;
  return <section className="placement-evidence">
    <div className="spread placement-evidence-head">
      <div><span className="lab">Your evidence</span><h2>Review the detail when you need it</h2></div>
      <div className="placement-evidence-counts" aria-label={`${accepted} accepted bidding choices, ${state.dimensions.bidding.review} to review, ${state.dimensions.cardPlay.declarerTricksWon} declarer tricks`}>
        <span>{accepted} accepted</span><span>{state.dimensions.bidding.review} review</span><span>{state.dimensions.cardPlay.declarerTricksWon} tricks</span>
      </div>
    </div>
    {!!state.biddingReview?.length && <div className="placement-evidence-list">
      {state.biddingReview.map((decision, index) => <details key={decision.itemVersionId}>
        <summary><span>{index + 1}. {decision.title}</span><span className={`badge ${decision.result === "review" ? "badge-a" : "badge-g"}`}>{decision.result === "review" ? "Review" : decision.result === "preferred" ? "Preferred" : "Accepted"}</span></summary>
        <div className="placement-evidence-body">
          <p className="small muted">{decision.prompt}</p>
          <p><b>Your call:</b> {callLabel(decision.selectedCall)} · <b>Suggested call:</b> {callLabel(decision.preferredCall)}</p>
          <p className="small">{decision.feedback}</p>
        </div>
      </details>)}
      <details>
        <summary><span>Card play · building extra tricks</span><span className={`badge ${state.dimensions.cardPlay.decisionPointStatus === "correct" ? "badge-g" : "badge-a"}`}>{state.dimensions.cardPlay.decisionPointStatus === "correct" ? "Demonstrated" : "Review"}</span></summary>
        <div className="placement-evidence-body"><p>You made <b>{state.dimensions.cardPlay.declarerTricksWon} declarer tricks</b>.</p><p className="small muted">Open the full deal replay below to examine each card-play decision.</p></div>
      </details>
      <details className="placement-method"><summary>How the bidding review works</summary><div className="placement-evidence-body"><p className="small muted">Calls are interpreted using the beginner pilot agreement. Your instructor can teach and annotate a different partnership agreement.</p></div></details>
    </div>}
  </section>;
}

export type ArenaTrickCard = { seat: BridgeSeat; card: BridgeCard };
type Tricks = NonNullable<PlacementState["tricks"]>;

/**
 * What `seat`'s hand looked like right *before* the trick at `uptoTrickIndex`
 * began — i.e. every card from its original 13-card hand minus whatever it
 * played in every earlier trick. Pure client-side bookkeeping (no server
 * import needed): a completed assessment's `PlacementState.hands` already
 * includes all four original 13-card hands (see learnerQuiz/service.ts's
 * toPublicState), so the replay can reconstruct "what was available at this
 * point" for itself. The caller (ReplayTrick) further trims off whichever
 * of *this* trick's cards have revealed so far, so a hand row only ever
 * shows what's genuinely still in hand at that instant — same as live play.
 */
export function remainingHandAt(originalHand: BridgeCard[], tricks: Tricks, uptoTrickIndex: number, seat: BridgeSeat): BridgeCard[] {
  const played = new Set<string>();
  for (let i = 0; i < uptoTrickIndex; i++) {
    const play = tricks[i]?.cards.find((c) => c.seat === seat);
    if (play) played.add(cardKey(play.card));
  }
  return originalHand.filter((c) => !played.has(cardKey(c)));
}

/**
 * One card in a hand during live play. A playable card plays when clicked.
 * A card that can't be played right now is marked aria-disabled rather than
 * truly disabled, because browsers swallow every click on a disabled button.
 * That way a click on it still reaches the app-wide CardZoom, which shows
 * the card enlarged instead of playing it.
 */
export function CardButton({ card, enabled, onClick, suitStart }: { card: BridgeCard; enabled: boolean; onClick: () => void; suitStart?: boolean }) {
  return (
    <button type="button" className="playing-card" data-suit-start={suitStart ? "" : undefined} aria-disabled={!enabled} onClick={enabled ? onClick : undefined} aria-label={`${SUIT_SYMBOL[card.suit]} ${RANK[card.rank] || card.rank}`}>
      <img src={cardImageSrc(card)} alt="" draggable={false} />
    </button>
  );
}

/** One of the four positions in the arena — just the card once it's played, sliding in from that seat's own side (or, in the replay, simply present). `winner` outlines the slot that took the trick. `pos` is where this seat sits on screen for the current viewer (drives geometry + slide direction); `seat` still drives the card-frame colour. */
export function ArenaSlot({ seat, pos, play, winner, label=SEAT_LABEL[seat] }: { seat: BridgeSeat; pos: TablePos; play?: ArenaTrickCard; winner?: boolean; label?:string }) {
  return (
    <div className={`arena-slot pos-${pos} seat-${SEAT_CLASS[seat]}${winner ? " winner" : ""}`}>
      {play && (
        <span className="trick-card" key={cardKey(play.card)}>
          <img src={cardImageSrc(play.card)} alt={`${SUIT_SYMBOL[play.card.suit]} ${RANK[play.card.rank] || play.card.rank}, played by ${label}`} draggable={false} />
        </span>
      )}
    </div>
  );
}

/** The compass marker and stand-in "player" for one seat — a bordered circle in that seat's colour, showing the seat letter today and a real player's initials once this is played against actual people rather than North/dummy and two bots. Pulses while it's genuinely that seat's turn to act. */
export function SeatAvatar({ seat, active }: { seat: BridgeSeat; active: boolean }) {
  return <span className={`seat-avatar ${SEAT_CLASS[seat]}${active ? " on-turn" : ""}`}>{seat}</span>;
}

export function SeatLegend({labels=SEAT_LABEL}:{labels?:Record<BridgeSeat,string>}={}) {
  return (
    <div className="seat-legend">
      <span className="sn"><i />{labels.N}</span>
      <span className="se"><i />{labels.E}</span>
      <span className="ss"><i />{labels.S}</span>
      <span className="sw"><i />{labels.W}</span>
    </div>
  );
}

/** Small "tricks won" badge for one partnership — a couple of fanned card-backs plus a running count, the same visual language as the side rail's facedown-stack. `side` is "mine" for the viewer's partnership (drawn in the viewer's seat colour) or "theirs" for the opponents; `label` is the "N/S" / "E/W" text. */
export function TrickPile({ side, label, count }: { side: "mine" | "theirs"; label: string; count: number }) {
  return (
    <div className={`trick-pile ${side}`}>
      <div className="trick-pile-cards" aria-hidden="true">
        <span className="facedown-sm" />
        {count > 0 && <span className="facedown-sm" />}
      </div>
      <span className="trick-pile-count">{label} {count}</span>
    </div>
  );
}

/** A hidden seat's hand — a plain row of card-backs, count shrinking as they play. Used for a seat whose cards the viewer isn't entitled to see (partner in defence, opponents when a full hand isn't dealt open). */
function FaceDownHand({ count }: { count: number }) {
  return (
    <div className="card-hand is-facedown" aria-hidden="true">
      {Array.from({ length: Math.max(0, count) }).map((_, i) => <span className="facedown-card" key={i} />)}
    </div>
  );
}

/** One hand's row of cards. Interactive (clickable CardButtons, following `busy`/`legalCardKeys`) when `onPlay` is given — live play; otherwise a plain, read-only display of exactly what's passed in `cards` (the caller is responsible for having already removed anything played — see ReplayTrick). */
function HandRow({ seat, cards, onPlay, legalCardKeys, busy, activeSeat, view = "fanned" }: {
  seat: BridgeSeat; cards: BridgeCard[];
  onPlay?: (seat: BridgeSeat, card: BridgeCard) => void; legalCardKeys?: Set<string>; busy?: boolean; activeSeat?: BridgeSeat | null;
  view?: CardView;
}) {
  const sorted = sortForDisplay(cards);
  return (
    <div className={`card-hand${view === "stacked" ? " is-stacked" : ""}`}>
      {sorted.map((card, i) => {
        const key = cardKey(card);
        const suitStart = i > 0 && card.suit !== sorted[i - 1].suit;
        if (onPlay) {
          return <CardButton key={key} card={card} suitStart={suitStart} enabled={!busy && activeSeat === seat && !!legalCardKeys?.has(key)} onClick={() => onPlay(seat, card)} />;
        }
        return (
          <span key={key} data-suit-start={suitStart ? "" : undefined} className="playing-card static">
            <img src={cardImageSrc(card)} alt={`${SUIT_SYMBOL[card.suit]} ${RANK[card.rank] || card.rank}`} draggable={false} />
          </span>
        );
      })}
    </div>
  );
}

export function StaticHand({cards,label}:{cards:BridgeCard[];label:string}){
  const [view] = useCardView();
  return <div><span className="small muted">{label}</span><HandRow seat="W" cards={cards} view={view}/></div>;
}

function SeatHeadingRow({ seat, pos, active, label }: { seat: BridgeSeat; pos: "top" | "bottom"; active: boolean; label:string }) {
  return (
    <div className={`seat-heading pos-${pos}`}>
      <SeatAvatar seat={seat} active={active} />
      <span className="seat-label">{label}</span>
    </div>
  );
}

function SideRail({ seat, side, active, remaining, label }: { seat: BridgeSeat; side: "left" | "right"; active: boolean; remaining: number;label:string }) {
  return (
    <div className={`side-rail side-${side}`}>
      <div className="side-id">
        <SeatAvatar seat={seat} active={active} />
        <span className="side-label">{label}</span>
      </div>
      <div className="facedown-stack">{Array.from({ length: Math.max(0, remaining) }).map((_, i) => <span className="facedown" key={i} />)}</div>
    </div>
  );
}

/**
 * The dummy, laid out the way every bridge client shows it: four suit
 * columns (S H C D), high card on top of each, cards overlapping downward.
 * Used at the top position when you're declarer (you play from it — pass
 * `onPlay`) and at a side position when you're defending (`side` set,
 * read-only). Independent of the Fan/Stack toggle — dummy is always columns.
 */
function DummyHand({ seat, cards, side, label, active, onPlay, legalCardKeys, busy, activeSeat }: {
  seat: BridgeSeat; cards: BridgeCard[];
  side?: "left" | "right"; label?: string; active?: boolean;
  onPlay?: (seat: BridgeSeat, card: BridgeCard) => void;
  legalCardKeys?: Set<string>; busy?: boolean; activeSeat?: BridgeSeat | null;
}) {
  const columns = (["S", "H", "C", "D"] as BridgeCard["suit"][]).map((suit) => ({
    suit,
    cards: cards.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank),
  }));
  const grid = (
    <div className="dummy-hand">
      {columns.map(({ suit, cards: col }) => (
        <div className={`dummy-col${suit === "H" || suit === "D" ? " red-suit" : ""}`} key={suit}>
          {col.length === 0
            ? <span className="dummy-void" aria-label={`void in ${SUIT_SYMBOL[suit]}`}>{SUIT_SYMBOL[suit]}</span>
            : col.map((card) => {
                const key = cardKey(card);
                return onPlay
                  ? <CardButton key={key} card={card} enabled={!busy && activeSeat === seat && !!legalCardKeys?.has(key)} onClick={() => onPlay(seat, card)} />
                  : <span key={key} className="playing-card static"><img src={cardImageSrc(card)} alt={`${SUIT_SYMBOL[suit]} ${RANK[card.rank] || card.rank}`} draggable={false} /></span>;
              })}
        </div>
      ))}
    </div>
  );
  if (!side) return grid;
  return (
    <div className={`side-hand side-${side} side-hand-dummy`}>
      <div className="side-id">
        <SeatAvatar seat={seat} active={!!active} />
        <span className="side-label">{label}</span>
      </div>
      {grid}
    </div>
  );
}

/** Everything `DealTable` needs to render one moment of a deal — live or historical. The caller computes this once per render; `DealTable` itself is a pure template with no game logic of its own. */
export interface DealTableView {
  /** Whichever seats the viewer is entitled to see, keyed by real seat. A seat
   *  present here shows an open hand at its screen position; a seat absent shows
   *  face-down (its `remaining` count of card-backs). Declarer-side screens pass
   *  `{ N, S }` exactly as before. */
  hands: Partial<Record<BridgeSeat, BridgeCard[]>>;
  currentTrick: ArenaTrickCard[];
  /** Card-backs left for each face-down seat, keyed by real seat. `{ E, W }` for
   *  the declarer-side screens; any subset otherwise. */
  remaining: Partial<Record<BridgeSeat, number>>;
  activeSeat: BridgeSeat | null;
  /** Which seat sits at the bottom (the viewer). Defaults to `"S"`, which
   *  reproduces the original fixed layout (N top, W left, E right). */
  bottomSeat?: BridgeSeat;
  /** Live-only: which pair's pile a just-completed trick is sweeping toward —
   *  `pairOf(winner)`, i.e. `"S"` for the N/S pile, `"W"` for the E/W pile. */
  collecting?: "S" | "W" | null;
  /** The trick's winner, once known — draws the arena's "won by" label/glow. Live play leaves this unset (it uses the collect-sweep animation instead); the replay sets it once a trick's reveal finishes. */
  winner?: BridgeSeat | null;
  /** Shown centred in the arena while it's empty (before any card of the current/selected trick has appeared). */
  centreLabel?: string;
  /** N/S-pair and E/W-pair trick counts — seat-absolute; `DealTable` decides which
   *  pile is drawn as "yours" from `bottomSeat`. */
  nsWon: number;
  ewWon: number;
}

/**
 * The one template for "what a bridge table looks like in this app" —
 * seat headings, hand rows, face-down side rails, the trick arena, the
 * partnership trick piles. `DealStage` (deal/page.tsx) renders it live and
 * interactive (`onPlay`/`legalCardKeys`/`busy` supplied); the replay
 * (below) renders the *same* component read-only, one historical moment
 * at a time — a genuine shared template, not two views that merely look
 * alike, so a table change made here is a table change everywhere.
 */
export function DealTable({ view, onPlay, interactiveSeats, legalCardKeys, busy, seatLabels=SEAT_LABEL }: {
  view: DealTableView;
  /** Called with the real seat of the clicked card. Interactive hand rows are
   *  `interactiveSeats` if given, otherwise every open hand — screens where the
   *  viewer controls both their hand and dummy leave this unset; co-op play,
   *  where a real partner owns the other hand, passes just `[yourSeat]`. */
  onPlay?: (seat: BridgeSeat, card: BridgeCard) => void; interactiveSeats?: BridgeSeat[];
  legalCardKeys?: Set<string>; busy?: boolean;
  seatLabels?:Record<BridgeSeat,string>;
}) {
  const [cardView] = useCardView();
  const bottom = view.bottomSeat ?? "S";
  const top = partnerOf(bottom);
  const leftSeat = SEATS_CW.find((s) => visualPos(s, bottom) === "left")!;
  const rightSeat = SEATS_CW.find((s) => visualPos(s, bottom) === "right")!;
  const slotFor = (seat: BridgeSeat) => view.currentTrick.find((p) => p.seat === seat);
  const remainingOf = (seat: BridgeSeat) => view.remaining[seat] ?? 0;

  // Which trick pile is "yours": the pair that contains the seat at the bottom.
  const myPair = pairOf(bottom); // "S" for N/S, "W" for E/W
  const mineIsNS = myPair === "S";
  const collectSide = view.collecting ? (view.collecting === myPair ? "mine" : "theirs") : null;

  const seatOnPlay = (seat: BridgeSeat) => (!interactiveSeats || interactiveSeats.includes(seat) ? onPlay : undefined);
  // Your own hand (bottom) — a fanned/stacked row per the Fan/Stack toggle.
  const handSlot = (seat: BridgeSeat) => {
    const cards = view.hands[seat];
    return cards
      ? <HandRow seat={seat} cards={cards} onPlay={seatOnPlay(seat)} legalCardKeys={legalCardKeys} busy={busy} activeSeat={view.activeSeat} view={cardView} />
      : <FaceDownHand count={remainingOf(seat)} />;
  };
  // Any hand you can see that isn't your own is the dummy — always four suit columns.
  const dummySlot = (seat: BridgeSeat, side?: "left" | "right") => {
    const cards = view.hands[seat];
    if (cards) return <DummyHand seat={seat} cards={cards} side={side} label={seatLabels[seat]} active={view.activeSeat === seat} onPlay={seatOnPlay(seat)} legalCardKeys={legalCardKeys} busy={busy} activeSeat={view.activeSeat} />;
    return side
      ? <SideRail seat={seat} side={side} active={view.activeSeat === seat} remaining={remainingOf(seat)} label={seatLabels[seat]} />
      : <FaceDownHand count={remainingOf(seat)} />;
  };

  return (
    <div className={`deal-table cardview-${cardView}`}>
      <SeatHeadingRow seat={top} pos="top" active={view.activeSeat === top} label={seatLabels[top]} />
      {dummySlot(top)}
      <div className="table-mid">
        {dummySlot(leftSeat, "left")}
        <div className="arena-column">
          <div className={`trick-arena${collectSide ? ` collecting-${collectSide}` : ""}`}>
            {SEATS_CW.map((seat) => (
              <ArenaSlot key={seat} seat={seat} pos={visualPos(seat, bottom)} play={slotFor(seat)} winner={!!view.winner && view.winner === seat} label={seatLabels[seat]} />
            ))}
            {!view.currentTrick.length && view.centreLabel && <span className="trick-centre-label">{view.centreLabel}</span>}
            {!!view.currentTrick.length && view.winner && <span className="trick-centre-label">Won by {seatLabels[view.winner].split(" ")[0]}</span>}
          </div>
          <div className="trick-piles">
            <TrickPile side={mineIsNS ? "mine" : "theirs"} label="N/S" count={view.nsWon} />
            <TrickPile side={mineIsNS ? "theirs" : "mine"} label="E/W" count={view.ewWon} />
          </div>
        </div>
        {dummySlot(rightSeat, "right")}
      </div>
      {handSlot(bottom)}
      <SeatHeadingRow seat={bottom} pos="bottom" active={view.activeSeat === bottom} label={seatLabels[bottom]} />
    </div>
  );
}

/** The "how did it go" summary panel — assessment score, key-decision outcome, and the recommended next step. Shared by the just-finished result screen and the history detail page, which show the same information for a completed assessment either way. */
export function ResultSummary({ state }: { state: PlacementState }) {
  const level = LEVEL[state.resultLevel || ""] || state.resultLevel || "Starting level";
  const positiveBid = state.biddingReview?.find((decision) => decision.result !== "review");
  const strength = positiveBid
    ? `You made the preferred call for “${positiveBid.title}”.`
    : state.decisionPointStatus === "correct"
      ? "You recognised and handled the key card-play decision."
      : "You completed both bidding and card play, giving your learning plan useful evidence.";
  const reviewBid = state.biddingReview?.find((decision) => decision.result === "review");
  const firstConcept = state.recommendation?.concepts[0] || "bridge foundations";
  const secondConcept = state.recommendation?.concepts[1] || "declarer planning";
  const firstStep = reviewBid?.title || `Build confidence with ${firstConcept.toLowerCase()}`;
  const secondStep = state.decisionPointStatus === "correct" ? `Keep ${secondConcept.toLowerCase()} active` : "Plan where your extra tricks will come from";
  return (
    <>
      <section className="placement-result-hero">
        <span className="lab">Your placement result</span>
        <h2>{level}</h2>
        <p>You have a clear starting point. Build the next few habits before your next full assessment.</p>
        <div className="placement-strength"><span aria-hidden="true">✓</span><div><b>Your strength</b><p className="small muted">{strength}</p></div></div>
      </section>
      <section className="placement-next-steps">
        <span className="lab">Your next two steps</span>
        <div className="placement-next-step"><span>1</span><div><b>{firstStep}</b><p className="small muted">{state.dimensions?.bidding.interpretation || `Start with ${firstConcept.toLowerCase()} and practise one decision at a time.`}</p></div><Link href="/foundations" className="btn btn-p btn-sm">Start foundations →</Link></div>
        <div className="placement-next-step"><span>2</span><div><b>{secondStep}</b><p className="small muted">{state.decisionPointStatus === "correct" ? "A short guided hand will reinforce what you demonstrated." : "Use a guided hand to practise developing winners before cashing them."}</p></div><Link href="/daily" className="btn btn-q btn-sm">Try a guided hand</Link></div>
      </section>
    </>
  );
}

// How long one card sits before the next one in the trick appears, when
// stepping through a trick in the replay — matches the "watch it happen"
// spirit of DealStage's own live-play reveal (deal/page.tsx), just
// faster, since this is history being stepped through, not a live game
// being waited on.
const REPLAY_REVEAL_MS = 550;

/**
 * Replays the completed deal trick by trick — all four seats clearly
 * labelled around the arena (same compass the live table uses), the
 * actual winner, and (for whichever N/S decision in that trick wasn't
 * double-dummy optimal) a callout naming the better card(s) and why. Each
 * trick's four cards appear one at a time in real play order — leader
 * first — rather than all at once, so "who started this trick and what
 * did each seat actually do" reads the same way watching it live would.
 * A numbered strip lets you jump straight to any trick; tricks containing
 * a mistake are marked on the strip itself, so you can find them without
 * stepping through all thirteen. Replaces the old flat vertical list,
 * which showed the same trick number twice whenever both North's and
 * South's plays in one trick were being reported (a trick always has
 * exactly one of each).
 */
export function ReplayAnalysis({ tricks, analysis, contract, hands, assessmentId }: {
  tricks: Tricks; analysis: DealAnalysis; contract?: string;
  /** Every seat's full original 13-card hand — a completed PlacementState always has all four (see toPublicState). Needed to reconstruct "what was actually in hand" at any point in the replay. */
  hands: Record<BridgeSeat, BridgeCard[]>;
  /** When set, a suboptimal trick offers "Rewind & Retry from here" — the Decision Lab's interactive branch. */
  assessmentId?: string;
}) {
  const [trickIndex, setTrickIndex] = useState(0);
  const [retryFrom, setRetryFrom] = useState<number | null>(null);
  const total = tricks.length;
  const trickNumber = trickIndex + 1;
  const trick = tricks[trickIndex];

  const mistakeTrickNumbers = useMemo(() => new Set(analysis.plays.filter((p) => !p.wasOptimal).map((p) => p.trickNumber)), [analysis.plays]);
  const playsThisTrick = useMemo(() => analysis.plays.filter((p) => p.trickNumber === trickNumber), [analysis.plays, trickNumber]);
  const originalDeclarerTricks = useMemo(() => tricks.filter((t) => t.winner === "N" || t.winner === "S").length, [tricks]);
  const { ns, ew } = useMemo(() => {
    let ns = 0, ew = 0;
    for (let i = 0; i <= trickIndex; i++) {
      const w = tricks[i].winner;
      if (!w) continue;
      if (pairOf(w) === "S") ns++; else ew++;
    }
    return { ns, ew };
  }, [tricks, trickIndex]);

  return (
    <div className="replay">
      {contract && <div className="replay-contract"><span className="badge badge-k">{contract}</span></div>}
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
      <SeatLegend />
      {/* key={trickIndex} forces a full remount on trick change, which is what
          actually resets ReplayTrick's own reveal animation back to zero —
          the idiomatic React way to do this, rather than an effect calling
          setState synchronously to reset state on every prop change. */}
      <ReplayTrick key={trickIndex} trick={trick} trickIndex={trickIndex} tricks={tricks} hands={hands} nsWon={ns} ewWon={ew} />
      {playsThisTrick.length === 0 && <p className="small dim" style={{ textAlign: "center" }}>Neither North nor South was on play this trick, the defense led and won it outright.</p>}
      {playsThisTrick.map((play) => <TrickMistake key={play.seat} play={play} />)}
      {assessmentId && mistakeTrickNumbers.has(trickNumber) && retryFrom !== trickNumber && (
        <div className="btn-row" style={{ marginTop: "var(--s3)" }}>
          <button type="button" className="btn btn-p btn-sm" onClick={() => setRetryFrom(trickNumber)}>
            ↻ Rewind &amp; Retry from trick {trickNumber}
          </button>
        </div>
      )}
      {assessmentId && retryFrom === trickNumber && (
        <RewindRetry
          assessmentId={assessmentId}
          fromTrick={trickNumber}
          original={{ totalTricksLost: analysis.totalTricksLost, declarerTricksWon: originalDeclarerTricks }}
          onExit={() => setRetryFrom(null)}
        />
      )}
    </div>
  );
}

/**
 * The Decision Lab's headline interaction. Rewinds the completed deal to the
 * start of `fromTrick` and lets the learner play the rest of the hand their
 * own way — the deterministic defenders fighting the new line — then scores
 * the branch against double-dummy and shows it next to what actually
 * happened. Stateless: every move re-posts the full, growing list (see
 * /api/learner-quiz/retry), so this holds only the move list locally.
 */
function RewindRetry({ assessmentId, fromTrick, original, onExit }: {
  assessmentId: string;
  fromTrick: number;
  original: { totalTricksLost: number; declarerTricksWon: number };
  onExit: () => void;
}) {
  const [moves, setMoves] = useState<RetryMove[]>([]);
  const [branch, setBranch] = useState<PlacementRetryState | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Button-driven moves. Flips busy first (the caller wants the "…thinking"
  // state); every state write happens after the await.
  const restart = useCallback((next: RetryMove[]) => {
    setBusy(true);
    (async () => {
      try {
        const res = await api.retryFromTrick(assessmentId, fromTrick, next);
        setBranch(res);
        setMoves(next);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "The retry could not be scored.");
      } finally {
        setBusy(false);
      }
    })();
  }, [assessmentId, fromTrick]);

  // Initial rewind — same shape as ReplayTrick's reveal effect: an async IIFE
  // guarded by a mounted flag, no synchronous setState.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.retryFromTrick(assessmentId, fromTrick, []);
        if (active) { setBranch(res); setError(null); }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "The retry could not be scored.");
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; };
  }, [assessmentId, fromTrick]);

  const wrap = (body: ReactNode) => (
    <div className="panel retry-lab" style={{ marginTop: "var(--s3)" }}>
      <div className="panel-b">
        <span className="lab">Rewind &amp; Retry · from trick {fromTrick}</span>
        {body}
      </div>
    </div>
  );

  if (error) return wrap(
    <>
      <p className="feedback" style={{ marginTop: "var(--s2)" }}>{error}</p>
      <div className="btn-row"><button className="btn btn-q btn-sm" onClick={() => restart(moves)}>Try again</button><button className="btn btn-q btn-sm" onClick={onExit}>Close</button></div>
    </>,
  );
  if (!branch) return wrap(<p className="small dim" style={{ marginTop: "var(--s2)" }}>Rewinding the deal…</p>);

  if (branch.status === "retry_complete" && branch.branch) {
    const b = branch.branch;
    const delta = original.totalTricksLost - b.totalTricksLost;
    const verdict =
      b.totalTricksLost === 0 ? "That line is double-dummy perfect, nothing left on the table."
      : delta > 0 ? `Better line, ${delta} trick${delta === 1 ? "" : "s"} closer to optimal than you played it.`
      : delta === 0 ? "Same distance from optimal, the tricks were given up elsewhere in the hand."
      : `That line gave up ${-delta} more, the original was closer.`;
    return wrap(
      <>
        <div className="retry-compare" style={{ display: "flex", gap: "var(--s4)", marginTop: "var(--s3)", flexWrap: "wrap" }}>
          <div>
            <span className="small muted">You played</span>
            <div className="result-score"><strong>{original.declarerTricksWon}</strong><span>declarer tricks</span></div>
            <span className="small dim">{original.totalTricksLost} below optimal</span>
          </div>
          <div>
            <span className="small muted">Your retry</span>
            <div className="result-score"><strong>{b.declarerTricksWon}</strong><span>declarer tricks</span></div>
            <span className="small dim">{b.totalTricksLost} below optimal</span>
          </div>
        </div>
        <p className="learning-result" style={{ marginTop: "var(--s3)" }}>{verdict}</p>
        <div className="btn-row">
          <button className="btn btn-q btn-sm" onClick={() => restart([])}>Rewind again</button>
          <button className="btn btn-q btn-sm" onClick={onExit}>Back to the replay</button>
        </div>
      </>,
    );
  }

  // In progress — the interactive branch table.
  const nsWon = branch.tricks.filter((t) => t.winner === "N" || t.winner === "S").length;
  const ewWon = branch.tricks.length - nsWon;
  const view: DealTableView = {
    hands: { N: branch.hands.N ?? [], S: branch.hands.S ?? [] },
    currentTrick: branch.currentTrick,
    remaining: branch.remaining,
    activeSeat: busy ? null : branch.turn,
    winner: null,
    centreLabel: branch.currentTrick.length ? undefined : `Trick ${branch.tricks.length + 1}`,
    nsWon, ewWon,
  };
  const legal = new Set(branch.legalCardKeys);
  const play = (seat: BridgeSeat, card: BridgeCard) => {
    if (busy) return;
    restart([...moves, { hand: seat === "N" ? "dummy" : "declarer", card }]);
  };
  return wrap(
    <>
      <div className="deal-status" style={{ marginTop: "var(--s2)" }}>
        <span className="small muted">N/S {nsWon} · E/W {ewWon} · {branch.tricks.length} of 13</span>
        <span className="small"><b>{busy ? "Defenders are playing…" : branch.turn === "N" ? "Your turn from dummy" : branch.turn === "S" ? "Your turn from South" : "Defenders are playing…"}</b></span>
      </div>
      <p className="small dim" style={{ marginTop: "var(--s1)" }}>Play the rest of the hand your way, the defenders will respond.</p>
      <DealTable view={view} onPlay={play} legalCardKeys={legal} busy={busy} />
      <div className="btn-row" style={{ marginTop: "var(--s2)" }}>
        <button className="btn btn-q btn-sm" onClick={() => restart([])} disabled={busy || moves.length === 0}>Start over</button>
        <button className="btn btn-q btn-sm" onClick={onExit}>Cancel</button>
      </div>
    </>,
  );
}

/**
 * One historical trick rendered through the same DealTable template live
 * play uses: North/South's hand rows show every card that was actually in
 * hand right before this trick (via remainingHandAt), with the card this
 * trick took highlighted rather than removed, and East/West's face-down
 * counts match the same moment. The trick's own four cards still reveal
 * one at a time in real play order — remounted (via the caller's `key`)
 * whenever a different trick is selected, so the reveal always starts
 * fresh.
 */
function ReplayTrick({ trick, trickIndex, tricks, hands, nsWon, ewWon }: {
  trick: Tricks[number]; trickIndex: number; tricks: Tricks; hands: Record<BridgeSeat, BridgeCard[]>; nsWon: number; ewWon: number;
}) {
  const [revealCount, setRevealCount] = useState(0);
  useEffect(() => {
    let current = true;
    (async () => {
      for (let i = 1; i <= trick.cards.length; i++) {
        await delay(REPLAY_REVEAL_MS);
        if (!current) return;
        setRevealCount(i);
      }
    })();
    return () => { current = false; };
  }, [trick]);

  const revealed = trick.cards.slice(0, revealCount);
  const revealDone = revealCount === trick.cards.length;
  const nextToPlay = revealDone ? null : trick.cards[revealCount]?.seat ?? null;
  // As each card of this trick reveals, it comes off that seat's hand
  // (and off East/West's face-down count) right away, in step with the
  // arena — same "gone the instant it's played" behaviour live play
  // already has, not held in the hand under a highlight.
  const revealedThisSeat = (seat: BridgeSeat) => revealed.some((c) => c.seat === seat);
  const beforeTrick = {
    N: remainingHandAt(hands.N, tricks, trickIndex, "N"),
    S: remainingHandAt(hands.S, tricks, trickIndex, "S"),
    E: remainingHandAt(hands.E, tricks, trickIndex, "E").length,
    W: remainingHandAt(hands.W, tricks, trickIndex, "W").length,
  };

  const view: DealTableView = {
    hands: {
      N: revealedThisSeat("N") ? beforeTrick.N.filter((c) => cardKey(c) !== cardKey(trick.cards.find((p) => p.seat === "N")!.card)) : beforeTrick.N,
      S: revealedThisSeat("S") ? beforeTrick.S.filter((c) => cardKey(c) !== cardKey(trick.cards.find((p) => p.seat === "S")!.card)) : beforeTrick.S,
    },
    currentTrick: revealed,
    remaining: {
      E: beforeTrick.E - (revealedThisSeat("E") ? 1 : 0),
      W: beforeTrick.W - (revealedThisSeat("W") ? 1 : 0),
    },
    activeSeat: nextToPlay,
    winner: revealDone ? trick.winner ?? null : null,
    centreLabel: `Trick ${trickIndex + 1}`,
    nsWon, ewWon,
  };

  return <DealTable view={view} />;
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
         , best was{" "}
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

// Reflects the two real phases analyzeDeal()/getDealAnalysis() actually
// run through server-side (see analysis.ts) — the double-dummy solve
// first, then the LLM commentary call once every position's already
// solved (see llmCommentary.ts). There's no server push to know exactly
// when the boundary happens, so this is a best-guess timer against the
// ~13-14s a real analysis (with ANTHROPIC_API_KEY set) has measured at —
// close enough to feel like real progress rather than an opaque spinner,
// without ever claiming the bar itself is exact. Caps below 100% so it
// never sits at "done" while still actually waiting.
const LOADING_STAGES = [
  { at: 0, text: "Solving every position in the deal…" },
  { at: 4000, text: "Working out what your opponents could see at each point…" },
  { at: 9000, text: "Writing detailed commentary…" },
] as const;
const ESTIMATED_MS = 15000;
const PROGRESS_TICK_MS = 150;

function LoadingProgress() {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - started), PROGRESS_TICK_MS);
    return () => clearInterval(id);
  }, []);
  const pct = Math.min(92, (elapsed / ESTIMATED_MS) * 100);
  const stage = [...LOADING_STAGES].reverse().find((s) => elapsed >= s.at) ?? LOADING_STAGES[0];
  return (
    <div className="analysis-progress" style={{ marginTop: "var(--s2)" }}>
      <div className="progress-bar"><div className="progress-bar-fill" style={{ width: `${pct}%` }} /></div>
      <p className="small dim" style={{ marginTop: "var(--s2)" }}>{stage.text}</p>
    </div>
  );
}

/** Real double-dummy analysis, computed on demand (not eagerly — see api.dealAnalysis's own comment on why this is a real, multi-second solve unlike the rest of this API). `load` is passed in so the deal page and the history page can point it at different endpoints (the current attempt vs. one specific past one). `contract`, e.g. "3NT by South", is shown above the replay once loaded. `hands` must be all four seats' full original hands (a completed PlacementState always has them). */
export function AnalysisPanel({ tricks, load, contract, hands, assessmentId }: { tricks: Tricks; load: () => Promise<DealAnalysis>; contract?: string; hands: Record<BridgeSeat, BridgeCard[]>; assessmentId?: string }) {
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
        <span className="lab">Walk through this deal</span>
        {status === "idle" && (
          <>
            <p className="small muted" style={{ marginTop: "var(--s2)" }}>Step through the hand trick by trick and see the double-dummy-best play at every point you were on lead.</p>
            <button className="btn btn-p" style={{ marginTop: "var(--s3)" }} onClick={run}>Walk through this deal</button>
          </>
        )}
        {status === "loading" && <LoadingProgress />}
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
            <ReplayAnalysis tricks={tricks} analysis={analysis} contract={contract} hands={hands} assessmentId={assessmentId} />
          </>
        )}
      </div>
    </div>
  );
}

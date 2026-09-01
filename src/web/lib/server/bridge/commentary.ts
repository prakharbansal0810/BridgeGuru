import "server-only";
// Rule-based "why was this wrong" prose for a suboptimal TrickPlayAnalysis
// (analysis.ts). Deliberately not LLM-generated for now — see this app's
// own history on that call — so every sentence here is built only from
// facts actually computable from the deal's real, completed trick log:
// who won the trick that was actually played, whether the recommended
// card would have won it instead, and what the defense did with tricks
// immediately afterward. No hypothetical re-solving of alternate lines,
// no invented reasoning — if a fact can't be verified from the real log,
// the commentary says less rather than guessing.
import { trickWinner, initPlayState, applyPlay } from "./playEngine";
import type { Card, Deal, Seat, Suit, Trick, TrickCard } from "./types";
import type { TrickPlayAnalysis } from "./analysis";

const SUIT_SYMBOL: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_NAME: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const pairOf = (seat: Seat): "N/S" | "E/W" => (seat === "N" || seat === "S" ? "N/S" : "E/W");

function rankName(rank: number): string { return RANK_NAME[rank] ?? String(rank); }
function cardName(card: Card): string { return `${SUIT_SYMBOL[card.suit]}${rankName(card.rank)}`; }
function cardsName(cards: Card[]): string { return cards.map(cardName).join(" or "); }

/** The single highest-ranked card among a tie for best — used only to demonstrate a concrete "this would have won" story; the sentence still names every tied card. */
function highestOf(cards: Card[]): Card {
  return cards.reduce((best, c) => (c.rank > best.rank ? c : best));
}

/**
 * A short, forward-looking run: starting right after `fromTrickNumber`,
 * how many *consecutive* tricks did `pair` immediately go on to win by
 * leading the same `suit` again — a real, verifiable "and here's what it
 * cost" fact read straight off the actual trick log, not a projection.
 */
export function cashRunAfter(tricks: Trick[], fromTrickNumber: number, pair: "N/S" | "E/W", suit: Suit): number {
  let count = 0;
  for (let i = fromTrickNumber; i < tricks.length; i++) {
    const trick = tricks[i];
    const ledSuit = trick.cards[0]?.card.suit;
    if (ledSuit !== suit || !trick.winner || pairOf(trick.winner) !== pair) break;
    count++;
  }
  return count;
}

/** Replays `deal` through `tricks` up to and including the card at (trickNumber, seat), returning what every hand had left immediately after that card was played. Pure bookkeeping — the same engine analysis.ts itself replays with, just stopped at one specific point instead of run to the end. */
function handsAfter(deal: Deal, tricks: Trick[], trickNumber: number, seat: Seat, card: Card): Record<Seat, Card[]> {
  const state = initPlayState(deal);
  for (let i = 0; i < trickNumber - 1; i++) {
    for (const play of tricks[i].cards) applyPlay(state, deal, play.seat, play.card);
  }
  const trick = tricks[trickNumber - 1];
  for (const play of trick.cards) {
    applyPlay(state, deal, play.seat, play.card);
    if (play.seat === seat && play.card.suit === card.suit && play.card.rank === card.rank) break;
  }
  return state.remainingHands;
}

function suitLength(hands: Record<Seat, Card[]>, seats: readonly Seat[], suit: Suit): number {
  return seats.reduce((n, s) => n + hands[s].filter((c) => c.suit === suit).length, 0);
}

const NS: readonly Seat[] = ["N", "S"];
const EW: readonly Seat[] = ["E", "W"];

/**
 * Grounded, specific prose explaining one suboptimal N/S play — never
 * generic boilerplate. Picks among a few well-understood declarer-play
 * patterns based on concrete, computable facts; falls back to a still-
 * concrete (trick count + named cards) statement when no specific pattern
 * matches. `play.wasOptimal` must be false — callers only call this for
 * mistakes (see analysis.ts).
 */
export function explainMistake(deal: Deal, tricks: Trick[], play: TrickPlayAnalysis): string {
  const trick = tricks[play.trickNumber - 1];
  const isLeader = trick.cards[0].seat === play.seat;
  const bestCard = highestOf(play.betterCards);
  const sameSuitAsBest = bestCard.suit === play.cardPlayed.suit;
  const lostBy = play.tricksLost;
  const trickWord = lostBy === 1 ? "trick" : "tricks";

  if (sameSuitAsBest) {
    // "Won" here means play.seat's own *side* took the trick — not
    // necessarily this exact card, since North and South each play one
    // card into the same trick and either can hold the winner. Only a
    // trick that actually went to the opponents is a "lost it" story.
    const wonByOwnSide = !!trick.winner && pairOf(trick.winner) === pairOf(play.seat);
    if (!wonByOwnSide) {
      const hypoCards: TrickCard[] = trick.cards.map((tc) => (tc.seat === play.seat ? { seat: tc.seat, card: bestCard } : tc));
      const trump = deal.contract.strain === "NT" ? null : deal.contract.strain;
      const hypoWinner = trickWinner(hypoCards, trump);
      if (hypoWinner === play.seat) {
        const winnerSeat = trick.winner as Seat;
        const winningCard = trick.cards.find((tc) => tc.seat === winnerSeat)!.card;
        const oppPair = pairOf(play.seat) === "N/S" ? "E/W" : "N/S";
        const oppName = oppPair === "E/W" ? "East/West" : "North/South";
        const run = cashRunAfter(tricks, play.trickNumber, oppPair, winningCard.suit);
        const runText = run > 0 ? ` ${oppName} then cashed ${run} more ${SUIT_SYMBOL[winningCard.suit]} winner${run === 1 ? "" : "s"} right after.` : "";
        return `Your ${cardName(play.cardPlayed)} lost this trick to ${SEAT_NAME[winnerSeat]}'s ${cardName(winningCard)} — ${cardsName(play.betterCards)} would have won it instead, for ${lostBy} more ${trickWord}.${runText}`;
      }
    }
    return `You played ${cardName(play.cardPlayed)} here; ${cardsName(play.betterCards)} was the double-dummy line instead — same suit, and it doesn't change who wins this exact trick, but it costs ${lostBy} ${trickWord} over the rest of the hand (an entry or a later winner in ${SUIT_SYMBOL[play.cardPlayed.suit]} that this rank gives up).`;
  }

  if (!isLeader) {
    // Different suit than recommended while not leading means this seat
    // was void in the led suit — a genuine discard, not a rank choice.
    const mySeats = pairOf(play.seat) === "N/S" ? NS : EW;
    const oppSeats = pairOf(play.seat) === "N/S" ? EW : NS;
    const oppName = pairOf(play.seat) === "N/S" ? "East/West" : "North/South";
    const handsNow = handsAfter(deal, tricks, play.trickNumber, play.seat, play.cardPlayed);
    const mineLen = suitLength(handsNow, mySeats, play.cardPlayed.suit);
    const oppLen = suitLength(handsNow, oppSeats, play.cardPlayed.suit);
    if (oppLen > mineLen) {
      return `Discarding ${cardName(play.cardPlayed)} left your side with ${mineLen} card${mineLen === 1 ? "" : "s"} in ${SUIT_SYMBOL[play.cardPlayed.suit]} against ${oppName}'s ${oppLen} — that suit is now open for them to run once they get in. Discarding from ${SUIT_SYMBOL[bestCard.suit]} instead (${cardsName(play.betterCards)}) keeps it, for ${lostBy} more ${trickWord}.`;
    }
    return `Discarding ${cardName(play.cardPlayed)} here costs ${lostBy} ${trickWord} — the double-dummy line discards ${cardsName(play.betterCards)} instead, keeping ${SUIT_SYMBOL[play.cardPlayed.suit]} for a winner or an entry it still needed later.`;
  }

  // Leading a different suit than the double-dummy line.
  return `Leading ${cardName(play.cardPlayed)} (from ${SUIT_SYMBOL[play.cardPlayed.suit]}) here costs ${lostBy} ${trickWord} — the double-dummy line leads ${cardsName(play.betterCards)} from ${SUIT_SYMBOL[bestCard.suit]} instead.`;
}

import type { Card, Deal, Seat, Suit } from "./types";
import { SUITS } from "./types";
import { legalMoves, type PlayState } from "./playEngine";

// A small deterministic declarer/dummy player for the solo defence trainer.
// It is not an expert — it draws its long suits, cashes obvious top
// winners, wins cheaply and otherwise plays low — but it is coherent and
// byte-stable, and the learner's own defence is graded against the
// double-dummy optimum at the end regardless of how declarer played. No
// RNG; safe to call once per declaring-side card.

const partnerOf = (s: Seat): Seat => (s === "N" ? "S" : s === "S" ? "N" : s === "E" ? "W" : "E");
const inSuit = (cards: Card[], s: Suit): Card[] => cards.filter((c) => c.suit === s);
const low = (cs: Card[]): Card => cs.slice().sort((a, b) => a.rank - b.rank)[0];

export function chooseDeclarerCard(deal: Deal, state: PlayState): Card {
  const seat = state.turn;
  const hand = state.remainingHands[seat];
  const legal = legalMoves(hand, state.currentTrick);
  if (legal.length === 1) return legal[0];

  const trump = deal.contract.strain === "NT" ? null : deal.contract.strain;
  const partner = partnerOf(seat);
  const partnerCards = state.remainingHands[partner];
  const trick = state.currentTrick;
  const ledSuit = trick[0]?.card.suit ?? null;

  // ---- following to a trick already in progress ----
  if (trick.length > 0 && ledSuit) {
    const followers = inSuit(legal, ledSuit);
    if (followers.length > 0) {
      const bestSoFar = [...trick]
        .filter((p) => p.card.suit === ledSuit || p.card.suit === trump)
        .sort(
          (a, b) =>
            (b.card.suit === trump ? 100 : 0) + b.card.rank - ((a.card.suit === trump ? 100 : 0) + a.card.rank),
        )[0];
      if (bestSoFar && bestSoFar.seat === partner) return low(followers); // partner is winning — save cards
      const winners = followers.filter((c) => !bestSoFar || c.rank > bestSoFar.card.rank);
      if (winners.length > 0) {
        if (trick.length === 3) return low(winners); // last to play: win as cheaply as possible
        if (trick.length === 2 && bestSoFar && bestSoFar.card.rank >= 11) return low(winners); // cover an honour
      }
      return low(followers); // otherwise low
    }
    const discards = legal.filter((c) => c.suit !== trump);
    return low(discards.length > 0 ? discards : legal);
  }

  // ---- on lead ----
  const combinedLength = (s: Suit): number => inSuit(hand, s).length + inSuit(partnerCards, s).length;
  const leadSuits = SUITS.filter((s) => inSuit(legal, s).length > 0).sort((a, b) => combinedLength(b) - combinedLength(a));

  for (const s of leadSuits) {
    const mine = inSuit(legal, s).sort((a, b) => b.rank - a.rank);
    const ourRanks = [...inSuit(hand, s), ...inSuit(partnerCards, s)].map((c) => c.rank);
    if (mine[0] && mine[0].rank >= 13 && mine[0].rank === Math.max(...ourRanks)) return mine[0]; // cash the top winner
  }
  return low(inSuit(legal, leadSuits[0])); // else lead low from the longest suit
}

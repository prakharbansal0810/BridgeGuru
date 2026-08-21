import type { Card, Deal, Seat, Suit, Trick, TrickCard } from "./types";
import { cardKey, nextSeat } from "./types";

export interface PlayState { remainingHands: Record<Seat, Card[]>; tricks: Trick[]; currentTrick: TrickCard[]; turn: Seat }
export class IllegalPlayError extends Error {}

export function initPlayState(deal: Deal): PlayState {
  return { remainingHands: structuredClone(deal.hands), tricks: [], currentTrick: [], turn: deal.openingLeader };
}
export function legalMoves(hand: Card[], currentTrick: TrickCard[]): Card[] {
  if (!currentTrick.length) return hand;
  const led = currentTrick[0].card.suit;
  const following = hand.filter((card) => card.suit === led);
  return following.length ? following : hand;
}
export function trickWinner(cards: TrickCard[], trump: Suit | null): Seat {
  if (cards.length !== 4) throw new Error("A complete trick must contain four cards");
  const led = cards[0].card.suit;
  const eligible = trump && cards.some((item) => item.card.suit === trump)
    ? cards.filter((item) => item.card.suit === trump)
    : cards.filter((item) => item.card.suit === led);
  return eligible.reduce((best, item) => item.card.rank > best.card.rank ? item : best).seat;
}
export function applyPlay(state: PlayState, deal: Deal, seat: Seat, card: Card): void {
  if (state.turn !== seat) throw new IllegalPlayError("It is not that seat's turn");
  const hand = state.remainingHands[seat];
  if (!hand.some((held) => cardKey(held) === cardKey(card))) throw new IllegalPlayError("That card is not available");
  if (!legalMoves(hand, state.currentTrick).some((legal) => cardKey(legal) === cardKey(card))) throw new IllegalPlayError("You must follow the suit led");
  state.remainingHands[seat] = hand.filter((held) => cardKey(held) !== cardKey(card));
  state.currentTrick.push({ seat, card });
  if (state.currentTrick.length === 4) {
    const winner = trickWinner(state.currentTrick, deal.contract.strain === "NT" ? null : deal.contract.strain);
    state.tricks.push({ leader: state.currentTrick[0].seat, cards: state.currentTrick, winner });
    state.currentTrick = [];
    state.turn = winner;
  } else state.turn = nextSeat(seat);
}
export function isHandComplete(state: PlayState): boolean { return state.tricks.length === 13; }

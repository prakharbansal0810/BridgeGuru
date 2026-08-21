import type { Card, Deal, Seat } from "./types";
import type { PlayState } from "./playEngine";
import { legalMoves, trickWinner } from "./playEngine";

export function chooseDefenseCard(seat: "E" | "W", deal: Deal, state: PlayState): Card {
  const legal = legalMoves(state.remainingHands[seat], state.currentTrick);
  if (!state.currentTrick.length) {
    const safe = legal.filter((card) => card.suit !== deal.decisionPoint.suit);
    return (safe.length ? safe : legal).slice().sort((a, b) => a.rank - b.rank)[0];
  }
  if (state.currentTrick.length === 3) {
    const winners = legal.filter((card) => {
      const cards = [...state.currentTrick, { seat: seat as Seat, card }];
      return trickWinner(cards, null) === seat;
    });
    if (winners.length) return winners.sort((a, b) => a.rank - b.rank)[0];
  }
  return legal.slice().sort((a, b) => a.rank - b.rank)[0];
}

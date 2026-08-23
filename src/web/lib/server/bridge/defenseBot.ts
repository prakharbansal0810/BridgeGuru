import type { Card, Deal, Seat } from "./types";
import type { PlayState } from "./playEngine";
import { legalMoves, trickWinner } from "./playEngine";

export function chooseAutomatedCard(seat: "E" | "W", deal: Deal, state: PlayState): Card {
  const legal = legalMoves(state.remainingHands[seat], state.currentTrick);
  if (!state.currentTrick.length) {
    if (deal.decisionPoint.type === "follow_suit") {
      const teachingLead = legal.filter((card) => card.suit === deal.decisionPoint.suit);
      if (teachingLead.length) return teachingLead.slice().sort((a,b)=>a.rank-b.rank)[0];
    }
    const shouldAvoid = deal.decisionPoint.type === "finesse" || deal.decisionPoint.type === "establish_suit";
    const safe = shouldAvoid ? legal.filter((card) => card.suit !== deal.decisionPoint.suit) : legal;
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

/** Backwards-compatible name retained for placement and existing callers. */
export const chooseDefenseCard=chooseAutomatedCard;

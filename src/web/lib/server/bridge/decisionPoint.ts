import type { Deal, Trick } from "./types";

export type DecisionStatus = "pending" | "correct" | "incorrect" | "not_reached";
export function evaluateDecisionPoint(deal: Deal, tricks: Trick[], complete = false): DecisionStatus {
  const suit = deal.decisionPoint.suit;
  for (const trick of tricks) {
    const firstDeclarerSide = trick.cards.find((play) => (play.seat === "N" || play.seat === "S") && play.card.suit === suit);
    if (!firstDeclarerSide) continue;
    if (firstDeclarerSide.seat === "S") return "incorrect";
    const south = trick.cards.find((play) => play.seat === "S");
    if (south) return south.card.suit === suit && south.card.rank === 12 ? "correct" : "incorrect";
  }
  return complete ? "not_reached" : "pending";
}

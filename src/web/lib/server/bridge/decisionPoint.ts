import type { Deal, Trick } from "./types";

export type DecisionStatus = "pending" | "correct" | "incorrect" | "not_reached";

/** Grades the first authored teaching decision described by the deal's versioned discriminator. */
export function evaluateDecisionPoint(deal: Deal, tricks: Trick[], complete = false): DecisionStatus {
  const point = deal.decisionPoint;
  if (point.type === "follow_suit") {
    for (const trick of tricks) {
      const ledCard = trick.cards[0];
      if (!ledCard || ledCard.card.suit !== point.suit) continue;
      const response = trick.cards.find((play) => play.seat === point.seat);
      return response?.card.suit === point.suit ? "correct" : "incorrect";
    }
    return complete ? "not_reached" : "pending";
  }
  if (point.type === "establish_suit") {
    for (const trick of tricks) {
      if (trick.leader !== "N" && trick.leader !== "S") continue;
      return trick.cards[0]?.card.suit === point.suit ? "correct" : "incorrect";
    }
    return complete ? "not_reached" : "pending";
  }
  if (point.type === "defensive_signal") {
    for (const trick of tricks) {
      if (trick.leader !== point.leader) continue;
      const ledCard = trick.cards[0];
      const signal = trick.cards.find((play) => play.seat === point.signalSeat);
      return ledCard?.card.suit === point.suit && signal?.card.suit === point.suit && signal.card.rank === point.preferredRank ? "correct" : "incorrect";
    }
    return complete ? "not_reached" : "pending";
  }
  if (point.type === "opening_lead") {
    const first = tricks[0];
    if (!first) return complete ? "not_reached" : "pending";
    const lead = first.cards[0];
    return lead?.seat === point.seat && lead.card.suit === point.suit && lead.card.rank === point.rank ? "correct" : "incorrect";
  }
  const suit = point.suit;
  for (const trick of tricks) {
    const ledCard = trick.cards[0];
    if (!ledCard || ledCard.card.suit !== suit) continue;
    if (trick.leader === "S") return "incorrect";
    if (trick.leader === "N") {
      const south = trick.cards.find((play) => play.seat === "S");
      return south && south.card.suit === suit && south.card.rank === 12 ? "correct" : "incorrect";
    }
    // A defender led the suit — declarer's side never chose this moment;
    // keep scanning rather than grading an involuntary forced follow.
  }
  return complete ? "not_reached" : "pending";
}

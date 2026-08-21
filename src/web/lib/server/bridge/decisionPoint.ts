import type { Deal, Trick } from "./types";

export type DecisionStatus = "pending" | "correct" | "incorrect" | "not_reached";

/**
 * Classifies the controlled finesse decision by who LED each trick, not by
 * whichever N/S card happens to appear first in play order. A defender can
 * end up forced to lead the decision suit late in the hand (having run out
 * of every other suit) — see defenseBot.ts's own "avoid leading it unless
 * forced" rule, which only covers the common case, not every deal. If that
 * happens, South/North merely following suit involuntarily must not be
 * mistaken for declarer's side voluntarily touching the position: only a
 * trick genuinely LED by South (cashing the suit outright) or by North
 * (leading toward the tenace — the intended finesse attempt) is a real
 * decision point.
 */
export function evaluateDecisionPoint(deal: Deal, tricks: Trick[], complete = false): DecisionStatus {
  const suit = deal.decisionPoint.suit;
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

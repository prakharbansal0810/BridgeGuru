import "server-only";
// A small, deliberately conservative taxonomy of *why* a card-play mistake
// happened, built only from facts computable off the completed trick log and
// the double-dummy analysis (analysis.ts) — never a guess. Each suboptimal
// play is tagged with zero, one or two theme slugs; a play we cannot
// confidently categorise gets none (the improvement profile buckets those as
// "other"). This is the seed of the proprietary error corpus the improvement
// engine aggregates across every deal a learner plays.

import type { Deal, Seat, Trick } from "./types";
import { cardKey } from "./types";
import type { TrickPlayAnalysis } from "./analysis";

export interface MistakeTheme {
  /** Short human label for the profile UI. */
  label: string;
  /** One line of coaching shown next to the theme. */
  coaching: string;
  /** Which skill pillar it belongs to. */
  pillar: "declarer" | "defence";
}

export const MISTAKE_THEMES: Record<string, MistakeTheme> = {
  "finesse-wrong-card": {
    label: "Finesse — wrong card or direction",
    coaching: "Lead toward the hand with the tenace and play the card you are finessing, not the top honour.",
    pillar: "declarer",
  },
  "didnt-establish-long-suit": {
    label: "Didn't develop the long suit",
    coaching: "Count winners first; start the suit that turns losers into tricks before the defenders can attack.",
    pillar: "declarer",
  },
  "opened-a-new-suit": {
    label: "Broke a new suit unnecessarily",
    coaching: "Leading a fresh suit often hands over a trick — cash or develop what you already own first.",
    pillar: "declarer",
  },
  "didnt-cash-a-winner": {
    label: "Left a winner uncashed",
    coaching: "When a top card is the double-dummy play, take your tricks in the right order rather than ducking.",
    pillar: "declarer",
  },
  "wrong-card-within-the-suit": {
    label: "Right suit, wrong rank",
    coaching: "The suit was correct, but the rank you chose costs an entry or a later trick — mind unblocking and rank economy.",
    pillar: "declarer",
  },
  "weak-discard": {
    label: "Costly discard",
    coaching: "A discard is a decision: keep length with dummy's threat suit and let go of cards you can spare.",
    pillar: "defence",
  },
  "second-hand-too-high": {
    label: "Second hand too high",
    coaching: "Second hand low, as a rule — spending an honour early usually just promotes declarer's spots.",
    pillar: "defence",
  },
  "third-hand-too-low": {
    label: "Third hand too low",
    coaching: "Third hand high — contribute your honour to drive out declarer's, unless dummy's card already settles it.",
    pillar: "defence",
  },
};

export function isKnownTheme(slug: string): boolean {
  return Object.prototype.hasOwnProperty.call(MISTAKE_THEMES, slug);
}

function positionInTrick(trick: Trick, play: TrickPlayAnalysis): 1 | 2 | 3 | 4 {
  const idx = trick.cards.findIndex(
    (c) => c.seat === play.seat && cardKey(c.card) === cardKey(play.cardPlayed),
  );
  return (idx < 0 ? 1 : idx + 1) as 1 | 2 | 3 | 4;
}

/**
 * Classify one suboptimal play. `play.wasOptimal` must be false. Returns the
 * theme slugs that apply with confidence — often one, sometimes none.
 */
export function classifyMistake(deal: Deal, tricks: Trick[], play: TrickPlayAnalysis): string[] {
  if (play.wasOptimal || play.betterCards.length === 0) return [];
  const trick = tricks[play.trickNumber - 1];
  if (!trick || trick.cards.length === 0) return [];

  const position = positionInTrick(trick, play);
  const isLeader = position === 1;
  const ledSuit = trick.cards[0].card.suit;
  const played = play.cardPlayed;
  const bestSuits = new Set(play.betterCards.map((c) => c.suit));
  const bestSameSuitOnly = bestSuits.size === 1 && bestSuits.has(played.suit);
  const bestOtherSuitOnly = bestSuits.size === 1 && !bestSuits.has(played.suit);
  const playedHonour = played.rank >= 11;
  const bestAllLow = play.betterCards.every((c) => c.rank <= 9);
  const bestHasHonour = play.betterCards.some((c) => c.rank >= 11);
  const dp = deal.decisionPoint;
  const decisionSuit = dp.type === "finesse" || dp.type === "establish_suit" ? dp.suit : null;
  const suitLedBefore = (suit: typeof played.suit): boolean =>
    tricks.slice(0, play.trickNumber - 1).some((t) => t.cards[0]?.card.suit === suit);

  const themes = new Set<string>();

  // 1. A wrong card in the deal's own finesse suit.
  if (dp.type === "finesse" && played.suit === decisionSuit && bestSameSuitOnly) {
    themes.add("finesse-wrong-card");
  }

  // 2. On lead early, playing away from the suit that must be established.
  if (
    dp.type === "establish_suit" &&
    isLeader &&
    play.trickNumber <= 4 &&
    played.suit !== decisionSuit &&
    play.betterCards.some((c) => c.suit === decisionSuit)
  ) {
    themes.add("didnt-establish-long-suit");
  }

  // 3. On lead, opening a brand-new suit when the double-dummy line stays elsewhere.
  if (isLeader && bestOtherSuitOnly && !suitLedBefore(played.suit) && !themes.has("didnt-establish-long-suit")) {
    themes.add("opened-a-new-suit");
  }

  // 4. On lead in the right suit, but ducking instead of taking a top card.
  if (isLeader && bestSameSuitOnly && play.betterCards.some((c) => c.rank >= 13) && played.rank <= 12) {
    themes.add("didnt-cash-a-winner");
  }

  // 5. Right suit, wrong rank — an entry / unblock / rank-economy slip.
  if (bestSameSuitOnly && !themes.has("finesse-wrong-card") && !themes.has("didnt-cash-a-winner")) {
    themes.add("wrong-card-within-the-suit");
  }

  // 6. A discard (void in the led suit) where a different card should have gone.
  if (!isLeader && played.suit !== ledSuit && bestOtherSuitOnly) {
    themes.add("weak-discard");
  }

  // 7. Second hand spending an honour where low was the play.
  if (position === 2 && played.suit === ledSuit && playedHonour && bestAllLow) {
    themes.add("second-hand-too-high");
  }

  // 8. Third hand playing low where an honour was needed.
  if (position === 3 && played.suit === ledSuit && !playedHonour && bestHasHonour) {
    themes.add("third-hand-too-low");
  }

  return [...themes];
}

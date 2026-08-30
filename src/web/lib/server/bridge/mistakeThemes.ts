import "server-only";
// The card-play weakness taxonomy: ~25 named reasons a play goes wrong, the
// vocabulary the improvement engine, the instructor cockpit and the learner
// profile all speak.
//
// Two tiers:
//   - detection: "auto"       — `classifyMistake` below can tag it with
//                               confidence from the completed trick log + the
//                               double-dummy analysis (analysis.ts). Never a
//                               guess: a play we cannot categorise gets no tag
//                               and the profile buckets it as "other".
//   - detection: "instructor" — a real, named weakness, but one that needs a
//                               human read (auction context, what the player
//                               could see, whole-hand counting). Surfaced for
//                               manual tagging in the cockpit and in
//                               "analyse any hand"; `classifyMistake` never
//                               emits it.
//
// The whole table is pilot content and is flagged for instructor sign-off
// before launch (docs/product/release-audit.md — standing content-review gate).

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
  /** Whether `classifyMistake` can tag it, or it waits for an instructor. */
  detection: "auto" | "instructor";
}

export const MISTAKE_THEMES: Record<string, MistakeTheme> = {
  // ---- declarer -----------------------------------------------------------
  "finesse-wrong-card": {
    label: "Finesse — wrong card or direction",
    coaching: "Lead toward the hand with the tenace and play the card you are finessing, not the top honour.",
    pillar: "declarer",
    detection: "auto",
  },
  "wrong-card-within-the-suit": {
    label: "Right suit, wrong rank",
    coaching: "The suit was correct, but the rank you chose costs an entry or a later trick — mind unblocking and rank economy.",
    pillar: "declarer",
    detection: "auto",
  },
  "didnt-establish-long-suit": {
    label: "Didn't develop the long suit",
    coaching: "Count winners first; start the suit that turns losers into tricks before the defenders can attack.",
    pillar: "declarer",
    detection: "auto",
  },
  "opened-a-new-suit": {
    label: "Broke a new suit unnecessarily",
    coaching: "Leading a fresh suit often hands over a trick — cash or develop what you already own first.",
    pillar: "declarer",
    detection: "auto",
  },
  "didnt-cash-a-winner": {
    label: "Left a winner uncashed",
    coaching: "When a top card is the double-dummy play, take your tricks in the right order rather than ducking.",
    pillar: "declarer",
    detection: "auto",
  },
  "drew-trumps-too-soon": {
    label: "Drew trumps too soon",
    coaching: "Sometimes you need dummy's trumps to ruff losers or must set up a suit first — don't pull trumps on autopilot.",
    pillar: "declarer",
    detection: "auto",
  },
  "didnt-draw-trumps": {
    label: "Left the trumps out too long",
    coaching: "When you have no ruffing or timing reason to wait, draw trumps before a defender ruffs one of your winners.",
    pillar: "declarer",
    detection: "auto",
  },
  "missed-a-ruff-in-dummy": {
    label: "Missed a ruff in the short hand",
    coaching: "Ruff your side-suit losers in the hand with fewer trumps before drawing them — that is where the extra tricks are.",
    pillar: "declarer",
    detection: "instructor",
  },
  "won-in-the-wrong-hand": {
    label: "Won the trick in the wrong hand",
    coaching: "Plan your entries: winning here with a card you needed as a later entry strands winners in the other hand.",
    pillar: "declarer",
    detection: "instructor",
  },
  "blocked-the-suit": {
    label: "Blocked the suit",
    coaching: "Unblock the high cards from the short hand first, or you will not be able to run the length.",
    pillar: "declarer",
    detection: "instructor",
  },
  "declarer-didnt-hold-up": {
    label: "Didn't hold up",
    coaching: "Ducking an early round of the danger suit cuts the defenders' communication — win too soon and the long hand gets in.",
    pillar: "declarer",
    detection: "instructor",
  },
  "finessed-into-the-danger-hand": {
    label: "Let the danger hand in",
    coaching: "Take your losing option against the opponent who cannot hurt you; keep the danger hand off lead.",
    pillar: "declarer",
    detection: "instructor",
  },
  "didnt-set-up-a-discard": {
    label: "Didn't set up a discard",
    coaching: "Establish the slow winner you can pitch a loser on before you have to give up the lead.",
    pillar: "declarer",
    detection: "instructor",
  },
  "didnt-count-the-hand": {
    label: "Didn't count the hand",
    coaching: "Count the defenders' shape and points from the bidding and early play, then let the count pick the line.",
    pillar: "declarer",
    detection: "instructor",
  },
  // ---- defence ----------------------------------------------------------
  "weak-discard": {
    label: "Costly discard",
    coaching: "A discard is a decision: keep length with dummy's threat suit and let go of cards you can spare.",
    pillar: "defence",
    detection: "auto",
  },
  "second-hand-too-high": {
    label: "Second hand too high",
    coaching: "Second hand low, as a rule — spending an honour early usually just promotes declarer's spots.",
    pillar: "defence",
    detection: "auto",
  },
  "third-hand-too-low": {
    label: "Third hand too low",
    coaching: "Third hand high — contribute your honour to drive out declarer's, unless dummy's card already settles it.",
    pillar: "defence",
    detection: "auto",
  },
  "didnt-cover-an-honour": {
    label: "Didn't cover an honour",
    coaching: "Cover an honour with an honour when it can promote a trick for your side — especially the last of touching honours.",
    pillar: "defence",
    detection: "auto",
  },
  "didnt-return-partners-suit": {
    label: "Didn't return partner's suit",
    coaching: "When you get in, playing partner's suit back is usually right — you are running the suit you agreed to attack.",
    pillar: "defence",
    detection: "auto",
  },
  "broke-a-new-suit-on-defence": {
    label: "Broke a new suit on defence",
    coaching: "Opening a fresh suit as a defender often gives declarer a trick — continue the established attack unless you can see why not.",
    pillar: "defence",
    detection: "auto",
  },
  "wrong-or-missing-signal": {
    label: "Wrong or missing signal",
    coaching: "Your card is a message: attitude, then count, then suit preference — give partner the one the position calls for.",
    pillar: "defence",
    detection: "auto",
  },
  "covered-when-you-shouldnt": {
    label: "Covered when you shouldn't have",
    coaching: "Don't cover when there is nothing to promote, or when covering the first of touching honours just helps declarer.",
    pillar: "defence",
    detection: "instructor",
  },
  "didnt-hold-up-on-defence": {
    label: "Took your ace too early",
    coaching: "Holding up your winner can cut declarer off from a long suit or strand dummy — don't grab it on the first round by reflex.",
    pillar: "defence",
    detection: "instructor",
  },
  "didnt-cash-setting-tricks": {
    label: "Didn't cash the setting tricks",
    coaching: "When you have enough tricks to beat it, take them — give declarer no chance to discard losers or run a suit.",
    pillar: "defence",
    detection: "instructor",
  },
  "led-into-declarers-tenace": {
    label: "Led into declarer's tenace",
    coaching: "Leading a suit up to declarer's A-Q type holding gives a trick — lead through strength, not into it.",
    pillar: "defence",
    detection: "instructor",
  },
};

export const MISTAKE_THEME_SLUGS: readonly string[] = Object.keys(MISTAKE_THEMES);

export function isKnownTheme(slug: string): boolean {
  return Object.prototype.hasOwnProperty.call(MISTAKE_THEMES, slug);
}

/** Slugs `classifyMistake` is allowed to emit. */
export const AUTO_THEME_SLUGS: readonly string[] = MISTAKE_THEME_SLUGS.filter(
  (s) => MISTAKE_THEMES[s].detection === "auto",
);

function positionInTrick(trick: Trick, play: TrickPlayAnalysis): 1 | 2 | 3 | 4 {
  const idx = trick.cards.findIndex(
    (c) => c.seat === play.seat && cardKey(c.card) === cardKey(play.cardPlayed),
  );
  return (idx < 0 ? 1 : idx + 1) as 1 | 2 | 3 | 4;
}

const PARTNER: Record<Seat, Seat> = { N: "S", S: "N", E: "W", W: "E" };

/**
 * Classify one suboptimal play. `play.wasOptimal` must be false. Returns the
 * auto-detectable theme slugs that apply with confidence — often one, sometimes
 * none, never more than two.
 */
export function classifyMistake(deal: Deal, tricks: Trick[], play: TrickPlayAnalysis): string[] {
  if (play.wasOptimal || play.betterCards.length === 0) return [];
  const trick = tricks[play.trickNumber - 1];
  if (!trick || trick.cards.length === 0) return [];

  const position = positionInTrick(trick, play);
  const isLeader = position === 1;
  const ledCard = trick.cards[0].card;
  const ledSuit = ledCard.suit;
  const played = play.cardPlayed;
  const bestSuits = new Set(play.betterCards.map((c) => c.suit));
  const bestSameSuitOnly = bestSuits.size === 1 && bestSuits.has(played.suit);
  const bestOtherSuitOnly = bestSuits.size === 1 && !bestSuits.has(played.suit);
  const playedHonour = played.rank >= 11;
  const bestAllLow = play.betterCards.every((c) => c.rank <= 9);
  const bestHasHonour = play.betterCards.some((c) => c.rank >= 11);

  const dp = deal.decisionPoint;
  const decisionSuit = dp.type === "finesse" || dp.type === "establish_suit" ? dp.suit : null;
  const trump = deal.contract.strain;
  const declarerSeat = deal.contract.declarer;
  const dummySeat = deal.dummy;
  const isDefender = play.seat !== declarerSeat && play.seat !== dummySeat;
  const priorTricks = tricks.slice(0, play.trickNumber - 1);
  const suitLedBefore = (suit: typeof played.suit): boolean =>
    priorTricks.some((t) => t.cards[0]?.card.suit === suit);
  const partnerLedSuits = new Set(
    priorTricks
      .map((t) => t.cards[0])
      .filter((c) => c && c.seat === PARTNER[play.seat])
      .map((c) => c!.card.suit),
  );
  const laterDefensiveRuff = tricks.slice(play.trickNumber).some((t) => {
    const led = t.cards[0]?.card.suit;
    if (!led || led === trump || trump === "NT") return false;
    return t.cards.some(
      (cc) => cc.card.suit === trump && cc.seat !== declarerSeat && cc.seat !== dummySeat,
    );
  });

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
    themes.add(isDefender ? "broke-a-new-suit-on-defence" : "opened-a-new-suit");
  }

  // 3b. A defender on lead who had partner's suit to return and played elsewhere.
  if (
    isLeader &&
    isDefender &&
    partnerLedSuits.size > 0 &&
    !partnerLedSuits.has(played.suit) &&
    play.betterCards.some((c) => partnerLedSuits.has(c.suit))
  ) {
    themes.add("didnt-return-partners-suit");
  }

  // 4. On lead in the right suit, but ducking instead of taking a top card.
  if (isLeader && bestSameSuitOnly && play.betterCards.some((c) => c.rank >= 13) && played.rank <= 12) {
    themes.add("didnt-cash-a-winner");
  }

  // 5. Declarer on lead pulling trumps when every better card is in a side suit.
  if (
    isLeader &&
    !isDefender &&
    trump !== "NT" &&
    played.suit === trump &&
    play.trickNumber <= 6 &&
    play.betterCards.length > 0 &&
    play.betterCards.every((c) => c.suit !== trump)
  ) {
    themes.add("drew-trumps-too-soon");
  }

  // 6. Declarer on lead NOT drawing trumps, and a defender ruffs later.
  if (
    isLeader &&
    !isDefender &&
    trump !== "NT" &&
    played.suit !== trump &&
    play.betterCards.every((c) => c.suit === trump) &&
    laterDefensiveRuff
  ) {
    themes.add("didnt-draw-trumps");
  }

  // 7. Right suit, wrong rank — an entry / unblock / rank-economy slip.
  if (
    bestSameSuitOnly &&
    !themes.has("finesse-wrong-card") &&
    !themes.has("didnt-cash-a-winner") &&
    !themes.has("drew-trumps-too-soon") &&
    themes.size < 2
  ) {
    themes.add("wrong-card-within-the-suit");
  }

  // 8. A discard (void in the led suit) where a different card should have gone.
  if (!isLeader && played.suit !== ledSuit && bestOtherSuitOnly) {
    themes.add("weak-discard");
  }

  // 9. Second hand spending an honour where low was the play.
  if (position === 2 && played.suit === ledSuit && playedHonour && bestAllLow) {
    themes.add("second-hand-too-high");
  }

  // 10. Second hand failing to cover an honour lead with an honour that promotes.
  if (
    position === 2 &&
    isDefender &&
    played.suit === ledSuit &&
    ledCard.rank >= 11 &&
    !playedHonour &&
    play.betterCards.some((c) => c.suit === ledSuit && c.rank > ledCard.rank)
  ) {
    themes.add("didnt-cover-an-honour");
  }

  // 11. Third hand playing low where an honour was needed.
  if (position === 3 && played.suit === ledSuit && !playedHonour && bestHasHonour) {
    themes.add("third-hand-too-low");
  }

  // 12. A defensive signal the deal names, given wrong.
  if (
    dp.type === "defensive_signal" &&
    isDefender &&
    play.seat === dp.signalSeat &&
    played.rank !== dp.preferredRank &&
    play.betterCards.some((c) => c.rank === dp.preferredRank)
  ) {
    themes.add("wrong-or-missing-signal");
  }

  return [...themes].slice(0, 2);
}

import type { Card, Deal, Seat, Suit } from "./types";
import type { PlayState } from "./playEngine";
import { legalMoves } from "./playEngine";
import { SEATS } from "./types";

// A teaching-grade automated player. It replaces the old "always play the
// lowest legal card" stub with a defender that follows the rules of thumb a
// beginner is taught — second hand low, third hand high, lead through
// strength, read partner's attitude — and, crucially, returns a one-line
// rationale for every card so the Decision Lab replay can narrate what the
// opponents were doing and why.
//
// Two things it deliberately still does:
//  - it never *voluntarily* leads the deal's teaching-decision suit
//    (finesse / establish_suit), so the learner stays the one who chooses
//    that moment (decisionPoint.ts depends on this);
//  - it is deterministic — no RNG — so a replayed deal is byte-identical.

export type DefenseTier = "club" | "sectional" | "regional";
export const DEFAULT_DEFENSE_TIER: DefenseTier = "sectional";

export interface DefensivePlay {
  card: Card;
  /** Plain-language reason, e.g. "second hand low — no honour to spend here". */
  rationale: string;
}

const SUIT_SYMBOL: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_NAME: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const rankName = (r: number): string => RANK_NAME[r] ?? String(r);
const cardStr = (c: Card): string => `${SUIT_SYMBOL[c.suit]}${rankName(c.rank)}`;

const partnerOf = (seat: Seat): Seat => SEATS[(SEATS.indexOf(seat) + 2) % 4];
const isHonour = (c: Card): boolean => c.rank >= 11;
const byRankAsc = (a: Card, b: Card): number => a.rank - b.rank;

const lowest = (cards: Card[]): Card => cards.slice().sort(byRankAsc)[0];
const highest = (cards: Card[]): Card => cards.slice().sort(byRankAsc)[cards.length - 1];
const inSuit = (cards: Card[], suit: Suit): Card[] => cards.filter((c) => c.suit === suit);

/**
 * Top of a 3+ card touching honour sequence in `suit` (KQJ, QJT, AKQ, JT9),
 * else null. Three consecutive descending ranks whose top card is at least
 * the ten.
 */
function sequenceTop(cards: Card[], suit: Suit): Card | null {
  const ranks = inSuit(cards, suit).map((c) => c.rank).sort((a, b) => b - a);
  for (let i = 0; i + 2 < ranks.length; i++) {
    if (ranks[i] - 1 === ranks[i + 1] && ranks[i + 1] - 1 === ranks[i + 2] && ranks[i] >= 10) {
      return { suit, rank: ranks[i] as Card["rank"] };
    }
  }
  return null;
}

/** Fourth-highest card of `suit` if the holding is 4+ long, else the lowest of a shorter holding. */
function fourthBestOrLow(cards: Card[], suit: Suit): Card {
  const held = inSuit(cards, suit).sort((a, b) => b.rank - a.rank);
  return held.length >= 4 ? held[3] : held[held.length - 1];
}

function longestSuits(cards: Card[]): Suit[] {
  const lengths = (["S", "H", "D", "C"] as Suit[]).map((s) => ({ s, n: inSuit(cards, s).length }));
  const max = Math.max(...lengths.map((l) => l.n));
  return lengths.filter((l) => l.n === max && l.n > 0).map((l) => l.s);
}

function suitStrength(cards: Card[], suit: Suit): number {
  return inSuit(cards, suit).reduce((n, c) => n + Math.max(0, c.rank - 10), 0);
}

interface Ctx {
  seat: Seat;
  partner: Seat;
  hand: Card[];
  legal: Card[];
  trump: Suit | null;
  dummySeat: Seat;
  dummyVisible: Card[]; // dummy's cards still in hand (empty if we ARE dummy)
  position: 1 | 2 | 3 | 4; // where we sit in the current trick
  ledSuit: Suit | null;
  currentTrick: PlayState["currentTrick"];
  partnerCardThisTrick: Card | null;
  partnerWinningNow: boolean;
  tricksPlayed: number;
  onDeclaringSide: boolean;
  decisionSuit: Suit | null; // the suit the learner must not be pre-empted on
}

function buildCtx(seat: "E" | "W", deal: Deal, state: PlayState): Ctx {
  const partner = partnerOf(seat);
  const hand = state.remainingHands[seat];
  const legal = legalMoves(hand, state.currentTrick);
  const trump = deal.contract.strain === "NT" ? null : deal.contract.strain;
  const dummySeat = deal.dummy;
  const dummyVisible = seat === dummySeat ? [] : state.remainingHands[dummySeat];
  const position = (state.currentTrick.length + 1) as 1 | 2 | 3 | 4;
  const ledSuit = state.currentTrick[0]?.card.suit ?? null;
  const currentTrick = state.currentTrick;
  const partnerCardThisTrick = currentTrick.find((p) => p.seat === partner)?.card ?? null;

  let partnerWinningNow = false;
  if (currentTrick.length && ledSuit) {
    const ranked = currentTrick
      .filter((p) => p.card.suit === ledSuit || p.card.suit === trump)
      .sort((a, b) => {
        const at = a.card.suit === trump ? 100 : 0;
        const bt = b.card.suit === trump ? 100 : 0;
        return bt + b.card.rank - (at + a.card.rank);
      });
    partnerWinningNow = ranked[0]?.seat === partner;
  }

  const declarer = deal.contract.declarer;
  const onDeclaringSide = seat === declarer || seat === partnerOf(declarer);
  const dp = deal.decisionPoint;
  const decisionSuit = dp.type === "finesse" || dp.type === "establish_suit" ? dp.suit : null;

  return {
    seat, partner, hand, legal, trump, dummySeat, dummyVisible, position, ledSuit,
    currentTrick, partnerCardThisTrick,
    partnerWinningNow,
    tricksPlayed: state.tricks.length,
    onDeclaringSide, decisionSuit,
  };
}

/** What did partner tell us the first time they played a spot card in `suit`? */
function partnerAttitude(seat: Seat, state: PlayState, suit: Suit): "encourage" | "discourage" | null {
  const partner = partnerOf(seat);
  for (const trick of state.tricks) {
    const play = trick.cards.find((p) => p.seat === partner && p.card.suit === suit);
    if (!play) continue;
    if (isHonour(play.card)) return null; // an honour is not a signal
    return play.card.rank >= 7 ? "encourage" : "discourage";
  }
  return null;
}

// ---- the declaring side (used only for guided-defence deals where E/W declare) ----

function declaringSidePlay(ctx: Ctx): DefensivePlay {
  const { legal, position, ledSuit, trump, currentTrick } = ctx;
  if (position === 1) {
    // Lead a plain top winner if we obviously have one, otherwise low from length.
    const long = longestSuits(legal.filter((c) => c.suit !== trump));
    const suit = long[0] ?? legal[0].suit;
    return { card: fourthBestOrLow(legal, suit), rationale: `led ${cardStr(fourthBestOrLow(legal, suit))} from the declaring hand` };
  }
  if (position >= 3 && ledSuit) {
    const bestSoFar = currentTrick
      .filter((p) => p.card.suit === ledSuit || p.card.suit === trump)
      .sort((a, b) => (b.card.suit === trump ? 100 : 0) + b.card.rank - ((a.card.suit === trump ? 100 : 0) + a.card.rank))[0];
    const winners = legal.filter((c) => {
      if (c.suit === ledSuit) return !bestSoFar || bestSoFar.card.suit === trump ? c.suit === trump : c.rank > bestSoFar.card.rank;
      return trump && c.suit === trump && bestSoFar?.card.suit !== trump;
    });
    if (winners.length) return { card: lowest(winners), rationale: `won cheaply with ${cardStr(lowest(winners))}` };
  }
  return { card: lowest(legal), rationale: `followed low with ${cardStr(lowest(legal))}` };
}

// ---- second / third / fourth hand defence ----

function followingPlay(ctx: Ctx, tier: DefenseTier): DefensivePlay {
  const { legal, position, ledSuit, partnerWinningNow, partnerCardThisTrick, currentTrick, trump } = ctx;
  const followers = ledSuit ? inSuit(legal, ledSuit) : [];

  // Void in the led suit: discard (or ruff, but the current content is all NT).
  if (ledSuit && followers.length === 0) {
    if (trump) {
      const trumps = inSuit(legal, trump);
      if (trumps.length && !partnerWinningNow) return { card: lowest(trumps), rationale: `ruffed with ${cardStr(lowest(trumps))}` };
    }
    // attitude discard: throw the lowest card of our weakest long suit
    const discardable = legal.filter((c) => c.suit !== trump);
    const pool = discardable.length ? discardable : legal;
    const weakestLong = longestSuits(pool).sort((a, b) => suitStrength(pool, a) - suitStrength(pool, b))[0];
    const card = lowest(inSuit(pool, weakestLong ?? pool[0].suit));
    return { card, rationale: `discarded the ${cardStr(card)} — a low card discouraging ${SUIT_SYMBOL[card.suit]}` };
  }
  if (!ledSuit || followers.length === 0) {
    const card = lowest(legal);
    return { card, rationale: `played the ${cardStr(card)}` };
  }
  if (followers.length === 1) return { card: followers[0], rationale: `followed with the forced ${cardStr(followers[0])}` };

  const bestSoFar = currentTrick
    .filter((p) => p.card.suit === ledSuit)
    .sort((a, b) => b.card.rank - a.card.rank)[0]?.card ?? null;

  // FOURTH HAND: cheapest card that wins; otherwise a discouraging low card.
  if (position === 4) {
    if (partnerWinningNow) return { card: lowest(followers), rationale: `let partner's trick run, keeping the ${cardStr(lowest(followers))}` };
    const winners = followers.filter((c) => !bestSoFar || c.rank > bestSoFar.rank);
    if (winners.length) return { card: lowest(winners), rationale: `won the trick as cheaply as possible with the ${cardStr(lowest(winners))}` };
    return { card: lowest(followers), rationale: `could not beat the trick, so kept high cards and played the ${cardStr(lowest(followers))}` };
  }

  // THIRD HAND (partner led, one opponent has played): third hand high.
  if (position === 3) {
    if (partnerWinningNow && (!bestSoFar || bestSoFar.rank < 10)) {
      return { card: lowest(followers), rationale: `partner's card was already winning, so kept strength with the ${cardStr(lowest(followers))}` };
    }
    const winners = followers.filter((c) => !bestSoFar || c.rank > bestSoFar.rank);
    if (winners.length) {
      // play the LOWER of touching equals (cheapest card that still does the job)
      const target = winners.sort(byRankAsc)[0];
      const equalsRun = followers
        .filter((c) => c.rank <= target.rank)
        .sort(byRankAsc)
        .reduce<Card[]>((run, c) => (run.length === 0 || c.rank === run[run.length - 1].rank + 1 ? [...run, c] : run), [])
        .filter((c) => (!bestSoFar || c.rank > bestSoFar.rank));
      const card = equalsRun.length ? equalsRun[0] : target;
      return { card, rationale: `went up third hand high with the ${cardStr(card)} to drive out an honour` };
    }
    return { card: highest(followers), rationale: `third hand high with the ${cardStr(highest(followers))}, though it may not hold` };
  }

  // SECOND HAND: low, unless covering an honour with the touching card promotes something.
  const led = currentTrick[0].card;
  if (tier !== "club" && isHonour(led)) {
    const cover = followers.find((c) => c.rank === led.rank + 1);
    const dummyAfterMe = ctx.dummyVisible;
    const partnerCouldGain = ctx.dummySeat !== ctx.partner && dummyAfterMe.filter((c) => c.suit === ledSuit && c.rank > led.rank && c.rank !== (cover?.rank ?? -1)).length === 0;
    if (cover && partnerCouldGain) {
      return { card: cover, rationale: `covered the ${cardStr(led)} with the ${cardStr(cover)} to promote a card for partner` };
    }
  }
  const card = lowest(followers);
  return { card, rationale: partnerCardThisTrick ? `followed low with the ${cardStr(card)}` : `second hand low — kept the ${cardStr(highest(followers))} for later` };
}

// ---- leading ----

function leadingPlay(ctx: Ctx, state: PlayState, tier: DefenseTier): DefensivePlay {
  const { legal, seat, decisionSuit, dummyVisible, tricksPlayed, trump } = ctx;
  const openingLead = tricksPlayed === 0;

  // 1) Continue partner's suit if they encouraged it and we still hold it.
  if (!openingLead) {
    const partnerSuit = state.tricks[0]?.leader === ctx.partner ? state.tricks[0].cards[0].card.suit : null;
    if (partnerSuit && inSuit(legal, partnerSuit).length) {
      const attitude = partnerAttitude(seat, state, partnerSuit);
      if (attitude === "encourage" || (attitude === null && suitStrength(ctx.hand, partnerSuit) >= 3)) {
        const held = inSuit(legal, partnerSuit).sort((a, b) => b.rank - a.rank);
        const card = held.length >= 3 && isHonour(held[0]) ? held[0] : held[held.length - 1];
        return { card, rationale: `returned partner's ${SUIT_SYMBOL[partnerSuit]} — they signalled encouragement` };
      }
    }
  }

  const candidateSuits = (["S", "H", "D", "C"] as Suit[])
    .filter((s) => inSuit(legal, s).length > 0)
    .filter((s) => s !== trump || inSuit(legal, s).length === legal.length);

  // 2) Never voluntarily open the learner's teaching-decision suit.
  const attackable = candidateSuits.filter((s) => s !== decisionSuit);
  const pool = attackable.length ? attackable : candidateSuits;

  // 3) Lead THROUGH declared strength: if the dummy sits after us with a
  //    tenace / honour holding, attacking that suit is standard.
  if (tier !== "club" && ctx.dummySeat !== ctx.partner && dummyVisible.length) {
    const throughSuit = pool
      .filter((s) => suitStrength(dummyVisible, s) >= 3 && inSuit(dummyVisible, s).length >= 2)
      .sort((a, b) => suitStrength(dummyVisible, b) - suitStrength(dummyVisible, a))[0];
    if (throughSuit) {
      const card = fourthBestOrLow(legal, throughSuit);
      return { card, rationale: `led ${cardStr(card)} through dummy's ${SUIT_SYMBOL[throughSuit]} strength toward declarer` };
    }
  }

  // 4) Top of a solid sequence.
  for (const s of pool) {
    const top = sequenceTop(legal, s);
    if (top) return { card: top, rationale: `led the ${cardStr(top)} — top of a touching sequence` };
  }

  // 5) Fourth-best from our longest, strongest suit.
  const longest = longestSuits(legal.filter((c) => pool.includes(c.suit)));
  const bestLong = longest.sort((a, b) => suitStrength(legal, b) - suitStrength(legal, a))[0] ?? pool[0];
  const card = fourthBestOrLow(legal, bestLong);
  return {
    card,
    rationale: openingLead
      ? `opening lead: ${cardStr(card)}, fourth-best from our longest suit`
      : `led ${cardStr(card)} from length`,
  };
}

/**
 * Choose a card for an automated seat, with a one-line rationale. `seat` is
 * always E or W (the seats the learner never controls). Handles both
 * defending (the common case) and declaring (guided-defence practice deals
 * where E/W are the declaring side).
 */
export function chooseDefensivePlay(
  seat: "E" | "W",
  deal: Deal,
  state: PlayState,
  tier: DefenseTier = DEFAULT_DEFENSE_TIER,
): DefensivePlay {
  const ctx = buildCtx(seat, deal, state);
  if (ctx.legal.length === 1) return { card: ctx.legal[0], rationale: `played the only legal card, ${cardStr(ctx.legal[0])}` };
  if (ctx.onDeclaringSide) return declaringSidePlay(ctx);
  if (ctx.position === 1) return leadingPlay(ctx, state, tier);
  return followingPlay(ctx, tier);
}

/** Card-only entry point kept for existing callers. */
export function chooseAutomatedCard(seat: "E" | "W", deal: Deal, state: PlayState, tier?: DefenseTier): Card {
  return chooseDefensivePlay(seat, deal, state, tier).card;
}

/** Backwards-compatible name retained for placement and existing callers. */
export const chooseDefenseCard = chooseAutomatedCard;

import "server-only";
// The deal-generation engine.
//
// A *skeleton* is a declarative spec for a class of teaching deals: per-seat,
// per-suit length ranges and required honour cards, plus per-hand HCP / shape
// filters. `generateDeal(skeleton, seed)` produces a legal 52-card Deal that
// satisfies the skeleton, deterministically for a given seed — so a learner can
// drill one weakness dozens of times and never see the same hand, every one
// on-target.
//
// Slice 2 — the double-dummy *verifier* + a heuristic *difficulty ladder*:
//   - `verifyDeal(deal)` runs the WASM solver from the opening lead and reports
//     par (declarer vs defender double-dummy tricks), whether the contract makes,
//     and how much the opening lead swings the result.
//   - `rateDifficulty(deal, verification)` turns deal + par features into a 1–5
//     band with human-readable factors (for instructor review and the UI).
//   - `generateRatedDeal(skeleton, seed, opts)` scans consecutive seeds for the
//     first deal that lands in a requested difficulty band and is double-dummy
//     "interesting" (defeatable or exactly making), so /improve can ask for a
//     level-3 hold-up drill and get a fresh hand that genuinely is one.
//
// The decision-point-specific check ("did THIS card cost a trick?") lives in the
// replay path (analysis.ts / mistakeThemes.ts), which sees the learner's actual
// plays; this file only grades whole deals.

import type { Card, Contract, Deal, DecisionPoint, Rank, Seat, Suit, TrickCard } from "./types";
import { SEATS, SUITS } from "./types";
import { solveBoard } from "./doubleDummy";
import { applyPlay, initPlayState, isHandComplete, type PlayState } from "./playEngine";

const HCP: Record<number, number> = { 14: 4, 13: 3, 12: 2, 11: 1 };
const cardsHcp = (cards: Card[]): number => cards.reduce((n, c) => n + (HCP[c.rank] ?? 0), 0);

function isBalanced(cards: Card[]): boolean {
  const lengths = SUITS.map((s) => cards.filter((c) => c.suit === s).length);
  if (lengths.some((l) => l < 2)) return false; // no void or singleton
  return lengths.filter((l) => l === 2).length <= 1; // at most one doubleton (4333/4432/5332)
}

interface SuitConstraint {
  min?: number;
  max?: number;
  /** Ranks this seat must hold in the suit (2..14; 14 = A). */
  has?: Rank[];
}
interface HandConstraint {
  hcpMin?: number;
  hcpMax?: number;
  balanced?: boolean;
  suits?: Partial<Record<Suit, SuitConstraint>>;
}

export interface Skeleton {
  versionId: string;
  /** Human label for the class of deal. */
  title: string;
  /** The mistake-theme slug this deal trains (see mistakeThemes.ts). */
  themeSlug: string;
  contract: Contract;
  dummy: Seat;
  openingLeader: Seat;
  /** Whose decision this deal is built to train. */
  learnerSeat: Seat;
  /** The teaching decision — for the slice-2 double-dummy verifier. */
  decision: { kind: "hold_up" | "finesse_direction" | "third_hand_high" | "cash_out" | "duck" | "establish"; suit?: Suit };
  hands: Partial<Record<Seat, HandConstraint>>;
}

// ---- seeded RNG (same mixer dealBuilder.ts uses) --------------------------------

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(values: T[], rand: () => number): T[] {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
const randInt = (rand: () => number, lo: number, hi: number): number => lo + Math.floor(rand() * (hi - lo + 1));

// ---- length matrix ------------------------------------------------------------

type Lengths = Record<Seat, Record<Suit, number>>;

/** Lower bound on a seat's length in a suit: the explicit min, but never fewer than the honours it must hold. */
function suitLo(hand: HandConstraint | undefined, suit: Suit): number {
  const c = hand?.suits?.[suit];
  return Math.max(c?.min ?? 0, c?.has?.length ?? 0);
}
function suitHi(hand: HandConstraint | undefined, suit: Suit): number {
  return hand?.suits?.[suit]?.max ?? 13;
}

/** Pick one suit's split across the four seats: each seat in [lo, hi], summing to 13. */
function pickSuitSplit(
  skeleton: Skeleton,
  suit: Suit,
  used: Record<Seat, number>,
  rand: () => number,
): Record<Seat, number> | null {
  const picked: Record<Seat, number> = { N: 0, E: 0, S: 0, W: 0 };
  for (let i = 0; i < SEATS.length; i++) {
    const seat = SEATS[i];
    const isLast = i === SEATS.length - 1;
    const lo = suitLo(skeleton.hands[seat], suit);
    const remainingLoOfOthers = SEATS.slice(i + 1).reduce((n, s) => n + suitLo(skeleton.hands[s], suit), 0);
    const budget = 13 - SEATS.slice(0, i).reduce((n, s) => n + picked[s], 0);
    const hi = Math.min(
      suitHi(skeleton.hands[seat], suit),
      13 - used[seat], // can't overfill the hand
      budget - remainingLoOfOthers, // must leave room for the others' minimums
    );
    if (lo > hi) return null;
    picked[seat] = isLast ? budget : randInt(rand, lo, hi);
    if (isLast && (picked[seat] < lo || picked[seat] > hi)) return null;
  }
  return SEATS.reduce((n, s) => n + picked[s], 0) === 13 ? picked : null;
}

/** Pick a full N/E/S/W × suit length matrix consistent with the skeleton, or null.
 *  First three suits are sampled; the fourth is forced to balance every hand to 13. */
function pickLengths(skeleton: Skeleton, rand: () => number): Lengths | null {
  for (let attempt = 0; attempt < 60; attempt++) {
    const lengths = Object.fromEntries(SEATS.map((s) => [s, { S: 0, H: 0, D: 0, C: 0 } as Record<Suit, number>])) as Lengths;
    const used: Record<Seat, number> = { N: 0, E: 0, S: 0, W: 0 };
    let ok = true;

    for (let si = 0; si < SUITS.length - 1 && ok; si++) {
      const suit = SUITS[si];
      const split = pickSuitSplit(skeleton, suit, used, rand);
      if (!split) { ok = false; break; }
      for (const seat of SEATS) { lengths[seat][suit] = split[seat]; used[seat] += split[seat]; }
    }
    if (!ok) continue;

    const lastSuit = SUITS[SUITS.length - 1];
    for (const seat of SEATS) {
      const forced = 13 - used[seat];
      if (forced < suitLo(skeleton.hands[seat], lastSuit) || forced > suitHi(skeleton.hands[seat], lastSuit)) { ok = false; break; }
      lengths[seat][lastSuit] = forced;
    }
    if (!ok) continue;
    if (SEATS.reduce((n, s) => n + lengths[s][lastSuit], 0) !== 13) continue;

    return lengths;
  }
  return null;
}

// ---- card assignment --------------------------------------------------------

const ALL_RANKS: Rank[] = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];

/** Weighted-random pick of an index into `weights` (all >= 0, not all zero). */
function weightedPick(weights: number[], rand: () => number): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r <= 0) return i; }
  return weights.length - 1;
}

/**
 * Fill each seat's decided length in each suit. Required honours go to their
 * seats first; the remaining ranks are dealt highest-first, steering each
 * honour toward the seat that most needs HCP (below its hcpMin) and away from
 * one that has no room left (at its hcpMax) — so `handsPass` accepts a far
 * higher fraction of layouts.
 */
function assignCards(skeleton: Skeleton, lengths: Lengths, rand: () => number): Record<Seat, Card[]> {
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  const hcpNow: Record<Seat, number> = { N: 0, E: 0, S: 0, W: 0 };
  const slotsLeft: Record<Seat, Record<Suit, number>> = Object.fromEntries(
    SEATS.map((s) => [s, { ...lengths[s] }]),
  ) as Record<Seat, Record<Suit, number>>;

  const place = (seat: Seat, suit: Suit, rank: Rank) => {
    hands[seat].push({ suit, rank });
    hcpNow[seat] += HCP[rank] ?? 0;
    slotsLeft[seat][suit] -= 1;
  };

  for (const suit of SUITS) {
    const claimed = new Set<Rank>();
    for (const seat of SEATS) {
      for (const rank of skeleton.hands[seat]?.suits?.[suit]?.has ?? []) { place(seat, suit, rank); claimed.add(rank); }
    }
    const remaining = shuffle(ALL_RANKS.filter((r) => !claimed.has(r)), rand).sort((a, b) => b - a);
    for (const rank of remaining) {
      const candidates = SEATS.filter((s) => slotsLeft[s][suit] > 0);
      if (candidates.length === 0) continue; // shouldn't happen; guarded by pickLengths
      const isHonour = rank >= 11;
      const weights = candidates.map((seat) => {
        if (!isHonour) return 1;
        const hMin = skeleton.hands[seat]?.hcpMin ?? 0;
        const hMax = skeleton.hands[seat]?.hcpMax ?? 40;
        const deficit = Math.max(0, hMin - hcpNow[seat]);
        const room = hMax - hcpNow[seat];
        if (room < (HCP[rank] ?? 0)) return 0.02; // essentially blocked
        return 1 + deficit * 3;
      });
      const pick = candidates[weightedPick(weights.some((w) => w > 0) ? weights : candidates.map(() => 1), rand)];
      place(pick, suit, rank);
    }
  }
  for (const seat of SEATS) hands[seat].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || b.rank - a.rank);
  return hands;
}

function handsPass(skeleton: Skeleton, hands: Record<Seat, Card[]>): boolean {
  for (const seat of SEATS) {
    const c = skeleton.hands[seat];
    if (!c) continue;
    const cards = hands[seat];
    const hcp = cardsHcp(cards);
    if (c.hcpMin !== undefined && hcp < c.hcpMin) return false;
    if (c.hcpMax !== undefined && hcp > c.hcpMax) return false;
    if (c.balanced && !isBalanced(cards)) return false;
  }
  return true;
}

/** A placeholder DecisionPoint of the required Deal shape — the deal-gen path grades via the verifier, not this. */
/** Map a skeleton's teaching decision to the DecisionPoint the play grader understands. */
function placeholderDecision(skeleton: Skeleton): DecisionPoint {
  const suit = skeleton.decision.suit ?? "S";
  switch (skeleton.decision.kind) {
    case "establish":
    case "cash_out":
      return { type: "establish_suit", suit };
    default:
      return { type: "finesse", suit };
  }
}

// ---- public API -----------------------------------------------------------------

const MAX_TRIES = 400;

/** Generate a legal Deal satisfying `skeleton`, deterministic for `seed`. Throws if it cannot after MAX_TRIES. */
export function generateDeal(skeleton: Skeleton, seed: number): Deal {
  const rand = seededRandom(seed);
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const lengths = pickLengths(skeleton, rand);
    if (!lengths) continue;
    const hands = assignCards(skeleton, lengths, rand);
    if (SEATS.some((s) => hands[s].length !== 13)) continue;
    if (new Set(SEATS.flatMap((s) => hands[s]).map((c) => `${c.suit}${c.rank}`)).size !== 52) continue;
    if (!handsPass(skeleton, hands)) continue;
    return {
      hands,
      contract: skeleton.contract,
      dummy: skeleton.dummy,
      openingLeader: skeleton.openingLeader,
      decisionPoint: placeholderDecision(skeleton),
    };
  }
  throw new Error(`dealGen: could not satisfy skeleton ${skeleton.versionId} after ${MAX_TRIES} tries`);
}

// ---- slice 2: double-dummy verifier ------------------------------------------

export interface DealVerification {
  /** Double-dummy tricks the declaring side takes — opening leader on lead, both sides perfect. */
  declarerParTricks: number;
  /** 13 − declarerParTricks. */
  defenderParTricks: number;
  /** Tricks the contract needs: 6 + level. */
  contractTarget: number;
  /** declarerParTricks − contractTarget. ≥ 0 makes double-dummy; < 0 is defeated. */
  parMargin: number;
  /**
   * How much the opening lead matters: (defender tricks on the best lead) −
   * (defender tricks on the worst lead). 0 = the lead is irrelevant; ≥ 1 = a
   * real opening-lead problem the defender can get wrong.
   */
  leadSensitivity: number;
  /** The opening card(s) that hold declarer to the fewest tricks. */
  bestLeads: Card[];
}

/** Run the double-dummy solver from the opening lead and summarise par + lead sensitivity. */
export async function verifyDeal(deal: Deal): Promise<DealVerification> {
  const candidates = await solveBoard(deal.hands, deal.contract.strain, deal.openingLeader, []);
  if (candidates.length === 0) throw new Error("verifyDeal: solver returned no candidate leads");

  // `tricksRemaining` here = tricks the OPENING LEADER'S SIDE (the defenders) take
  // for the whole deal if the leader leads that card, both sides perfect after.
  const defTricks = candidates.map((c) => c.tricksRemaining);
  const bestDefence = Math.max(...defTricks);
  const worstDefence = Math.min(...defTricks);

  const defenderParTricks = bestDefence;
  const declarerParTricks = 13 - bestDefence;
  const contractTarget = 6 + deal.contract.level;
  return {
    declarerParTricks,
    defenderParTricks,
    contractTarget,
    parMargin: declarerParTricks - contractTarget,
    leadSensitivity: bestDefence - worstDefence,
    bestLeads: candidates.filter((c) => c.tricksRemaining === bestDefence).map((c) => c.card),
  };
}

// ---- slice 2: heuristic difficulty ladder -----------------------------------

export type DifficultyBand = "gentle" | "easy" | "medium" | "hard" | "brutal";
const BANDS: DifficultyBand[] = ["gentle", "easy", "medium", "hard", "brutal"];

export interface DifficultyRating {
  /** 1 (gentle) … 5 (brutal). */
  score: 1 | 2 | 3 | 4 | 5;
  band: DifficultyBand;
  /** Human-readable contributions, in the order applied — for instructor review and the drill UI. */
  factors: string[];
}

const partnerOf: Record<Seat, Seat> = { N: "S", S: "N", E: "W", W: "E" };

/** Turn a deal + its double-dummy verification into a 1–5 difficulty band with reasons. */
export function rateDifficulty(deal: Deal, v: DealVerification): DifficultyRating {
  const factors: string[] = [];
  let raw: number;

  // Base: how ambitious the contract is. 3NT / 4-of-a-major / 5-of-a-minor are
  // games; 4♣/4♦ and anything at the 1–3 level (bar 3NT) is a part-score.
  const { level, strain } = deal.contract;
  const isMinor = strain === "C" || strain === "D";
  if (level === 7) { raw = 4; factors.push("grand slam"); }
  else if (level === 6) { raw = 3; factors.push("small slam"); }
  else if (level <= 2 || (level <= 4 && isMinor)) { raw = 1; factors.push("part-score"); }
  else { raw = 2; factors.push("game contract"); }

  // No-trumps: fewer lifelines for a learner (entries and timing matter more).
  if (deal.contract.strain === "NT") { raw += 0.3; factors.push("no-trump"); }

  // Values held by the declaring side — thin contracts leave no margin for error.
  const declSide = [deal.contract.declarer, partnerOf[deal.contract.declarer]] as const;
  const declHcp = declSide.reduce((n, s) => n + cardsHcp(deal.hands[s]), 0);
  if (v.contractTarget >= 12 && declHcp < 30) { raw += 1; factors.push(`thin for a slam (${declHcp} HCP)`); }
  else if (v.contractTarget >= 10 && v.contractTarget <= 11) {
    if (declHcp < 24) { raw += 1; factors.push(`thin values (${declHcp} HCP)`); }
    else if (declHcp >= 28) { raw -= 0.5; factors.push(`ample values (${declHcp} HCP)`); }
  }

  // Par margin — where the tension is.
  if (v.parMargin < 0) { raw += 0.5; factors.push(`defeatable double-dummy (${v.parMargin})`); }
  else if (v.parMargin === 0) { raw += 1; factors.push("exactly making — every trick counts"); }
  else if (v.parMargin >= 2) { raw -= 1; factors.push(`slack (${v.parMargin} tricks to spare)`); }

  // Opening-lead sensitivity — a genuine defensive problem, or not.
  if (v.leadSensitivity >= 2) { raw += 1; factors.push(`opening lead is critical (${v.leadSensitivity}-trick swing)`); }
  else if (v.leadSensitivity === 1) { raw += 0.5; factors.push("opening lead matters (1 trick)"); }
  else { raw -= 0.5; factors.push("opening lead does not matter"); }

  // Long side suit for the declaring side (outside trumps) — an establishment play.
  const trump = deal.contract.strain;
  const longSideSuit = SUITS.some((suit) => {
    if (suit === trump) return false;
    return declSide.reduce((n, s) => n + deal.hands[s].filter((c) => c.suit === suit).length, 0) >= 8;
  });
  if (longSideSuit) { raw += 0.5; factors.push("side suit to establish"); }

  // Trump misfit (7-card fit or worse) is harder to handle than an 8+ fit.
  if (trump !== "NT") {
    const fit = declSide.reduce((n, s) => n + deal.hands[s].filter((c) => c.suit === trump).length, 0);
    if (fit <= 7) { raw += 0.5; factors.push(`${fit}-card trump fit`); }
  }

  const score = Math.min(5, Math.max(1, Math.round(raw))) as 1 | 2 | 3 | 4 | 5;
  return { score, band: BANDS[score - 1], factors };
}

// ---- slice 2: rated generation ---------------------------------------------

export interface RatedDeal {
  deal: Deal;
  /** The concrete seed that produced this deal (may differ from the seed asked for). */
  seed: number;
  verification: DealVerification;
  difficulty: DifficultyRating;
  /** True if the returned deal is inside the requested band; false if it is the closest fallback. */
  onTarget: boolean;
}

export interface RatedDealOptions {
  /** Desired difficulty score range (1–5, inclusive). Omit to accept the first playable deal. */
  targetScore?: { min: number; max: number };
  /** Also reject laydown deals with an irrelevant opening lead (nothing to get wrong). Default true. */
  requireTension?: boolean;
  /** How many consecutive seeds to scan before returning the closest match. Default 48. */
  maxSeeds?: number;
}

/**
 * A "playable teaching deal": the contract is live (not hopeless, not stone
 * cold with tricks to burn) and the opening lead isn't a freak multi-trick
 * swing. Skeletons that only pin two hands can still throw up wild layouts;
 * this gate keeps them out of a learner's drill regardless.
 */
function isPlayable(v: DealVerification): boolean {
  if (v.parMargin < -2) return false; // contract has no chance
  if (v.leadSensitivity >= 4) return false; // freak — not a "find the lead" problem
  return true;
}

/**
 * Does the deal's teaching decision actually swing tricks? For a declarer-side
 * skeleton, lead the decision suit from the learner's seat and check that the
 * best card in that suit beats the worst by at least a trick — otherwise the
 * "decision" is a no-op (declarer has the contract regardless) and the drill
 * would not train anything. Defender-side skeletons are not gated here (the
 * defensive decision is harder to model without the auction).
 */
async function decisionSuitSwings(skeleton: Skeleton, deal: Deal): Promise<boolean> {
  const suit = skeleton.decision.suit;
  if (!suit) return true;
  const seat = skeleton.learnerSeat;
  const declaringSide = seat === deal.contract.declarer || seat === deal.dummy;
  if (!declaringSide) return true;
  const cands = await solveBoard(deal.hands, deal.contract.strain, seat, []);
  const inSuit = cands.filter((c) => c.card.suit === suit).map((c) => c.tricksRemaining);
  if (inSuit.length < 2) return true; // nothing to choose between — leave it to rateDifficulty
  return Math.max(...inSuit) - Math.min(...inSuit) >= 1;
}

/**
 * Scan seeds from `seed` for the first deal that satisfies the skeleton, is a
 * playable teaching deal, and lands in the requested difficulty band.
 * Deterministic for a given (skeleton, seed, opts). Always returns a deal — if
 * nothing lands in band within `maxSeeds`, the closest-scoring playable one is
 * returned with `onTarget: false`.
 */
export async function generateRatedDeal(
  skeleton: Skeleton,
  seed: number,
  opts: RatedDealOptions = {},
): Promise<RatedDeal> {
  const { targetScore, requireTension = true, maxSeeds = 48 } = opts;
  const mid = targetScore ? (targetScore.min + targetScore.max) / 2 : 3;
  let best: RatedDeal | null = null;
  let lastPlayable: RatedDeal | null = null;

  for (let i = 0; i < maxSeeds; i++) {
    const s = seed + i;
    const deal = generateDeal(skeleton, s);
    const verification = await verifyDeal(deal);
    if (!isPlayable(verification)) continue;
    if (requireTension && verification.parMargin >= 2 && verification.leadSensitivity === 0) continue;
    if (requireTension && !(await decisionSuitSwings(skeleton, deal))) continue;

    const difficulty = rateDifficulty(deal, verification);
    const inBand = !targetScore || (difficulty.score >= targetScore.min && difficulty.score <= targetScore.max);
    const candidate: RatedDeal = { deal, seed: s, verification, difficulty, onTarget: inBand };
    lastPlayable = candidate;
    if (inBand) return candidate;
    if (!best || Math.abs(difficulty.score - mid) < Math.abs(best.difficulty.score - mid)) best = candidate;
  }

  if (best) return best;
  if (lastPlayable) return lastPlayable;
  // Nothing playable in range — hand back a plain generated deal, flagged.
  const deal = generateDeal(skeleton, seed);
  const verification = await verifyDeal(deal);
  return { deal, seed, verification, difficulty: rateDifficulty(deal, verification), onTarget: false };
}

// ---- starter skeleton library -------------------------------------------------

export const SKELETONS: readonly Skeleton[] = [
  {
    versionId: "skel-hold-up-3nt-v1",
    title: "Hold up the ace against 3NT",
    themeSlug: "didnt-hold-up-on-defence",
    contract: { level: 3, strain: "NT", declarer: "S" },
    dummy: "N",
    openingLeader: "W",
    learnerSeat: "W",
    decision: { kind: "hold_up", suit: "D" },
    hands: {
      // Dummy: a long diamond suit headed by K-Q-J and few outside values (few entries).
      N: { hcpMin: 5, hcpMax: 8, suits: { D: { min: 5, max: 6, has: [13, 12, 11] } } },
      // Declarer: balanced, strong, short in the dummy's diamond suit — so the
      // pair has ~22-26 and 3NT is live.
      S: { hcpMin: 16, hcpMax: 18, balanced: true, suits: { D: { min: 2, max: 3 } } },
      // West (learner): the guard — the diamond ace with two or three small.
      W: { suits: { D: { min: 3, max: 4, has: [14] } } },
      // East: short in diamonds so the hold-up count works.
      E: { suits: { D: { min: 1, max: 3 } } },
    },
  },
  {
    versionId: "skel-finesse-direction-3nt-v1",
    title: "Lead toward the tenace",
    themeSlug: "finesse-wrong-card",
    contract: { level: 3, strain: "NT", declarer: "S" },
    dummy: "N",
    openingLeader: "W",
    learnerSeat: "S",
    decision: { kind: "finesse_direction", suit: "H" },
    hands: {
      // Declarer: balanced A-Q-J tenace, no long side suit to fall back on, so
      // the ninth trick really does hinge on the heart guess.
      S: {
        hcpMin: 13,
        hcpMax: 16,
        balanced: true,
        suits: { H: { min: 4, max: 4, has: [14, 12, 11] }, S: { max: 4 }, D: { max: 4 }, C: { max: 4 } },
      },
      // Dummy: three small hearts to lead toward, balanced, modest values —
      // the pair has ~24-26 and no source of tricks outside the finesse.
      N: {
        hcpMin: 9,
        hcpMax: 11,
        balanced: true,
        suits: { H: { min: 3, max: 3 }, S: { max: 4 }, D: { max: 5 }, C: { max: 4 } },
      },
      // The king sits over the tenace with East, who has enough for the guess
      // to be the whole contract.
      E: { hcpMin: 5, hcpMax: 10, suits: { H: { min: 2, max: 4, has: [13] } } },
      W: { suits: { H: { min: 2, max: 4 } } },
    },
  },
  {
    versionId: "skel-finesse-direction-spades-3nt-v1",
    title: "Guess the spade queen",
    themeSlug: "finesse-wrong-card",
    contract: { level: 3, strain: "NT", declarer: "S" },
    dummy: "N",
    openingLeader: "W",
    learnerSeat: "S",
    decision: { kind: "finesse_direction", suit: "S" },
    hands: {
      // Declarer: A-J-x-x opposite the king — a two-way position where the card
      // you play decides the contract.
      S: {
        hcpMin: 12,
        hcpMax: 16,
        balanced: true,
        suits: { S: { min: 4, max: 4, has: [14, 11] }, H: { max: 4 }, D: { max: 4 }, C: { max: 4 } },
      },
      N: {
        hcpMin: 9,
        hcpMax: 12,
        balanced: true,
        suits: { S: { min: 3, max: 3, has: [13] }, H: { max: 4 }, D: { max: 4 }, C: { max: 4 } },
      },
      // West holds the queen behind the ace-jack; the finesse into West works.
      W: { hcpMin: 4, hcpMax: 9, suits: { S: { min: 2, max: 4, has: [12] } } },
      E: { suits: { S: { min: 2, max: 4 } } },
    },
  },
  {
    versionId: "skel-finesse-direction-clubs-3nt-v1",
    title: "Read the club position",
    themeSlug: "finesse-wrong-card",
    contract: { level: 3, strain: "NT", declarer: "S" },
    dummy: "N",
    openingLeader: "W",
    learnerSeat: "S",
    decision: { kind: "finesse_direction", suit: "C" },
    hands: {
      S: { hcpMin: 12, hcpMax: 17, suits: { C: { min: 4, max: 5, has: [14, 11] }, S: { max: 5 }, H: { max: 5 }, D: { max: 5 } } },
      N: { hcpMin: 8, hcpMax: 12, suits: { C: { min: 2, max: 3, has: [13] } } },
      E: { suits: { C: { min: 2, max: 4, has: [12] } } },
      W: { suits: { C: { min: 2, max: 4 } } },
    },
  },
  {
    versionId: "skel-finesse-direction-diamonds-3nt-v1",
    title: "Which way for the diamond queen",
    themeSlug: "finesse-wrong-card",
    contract: { level: 3, strain: "NT", declarer: "S" },
    dummy: "N",
    openingLeader: "W",
    learnerSeat: "S",
    decision: { kind: "finesse_direction", suit: "D" },
    hands: {
      S: { hcpMin: 12, hcpMax: 17, suits: { D: { min: 4, max: 5, has: [14, 11] }, S: { max: 5 }, H: { max: 5 }, C: { max: 5 } } },
      N: { hcpMin: 8, hcpMax: 12, suits: { D: { min: 2, max: 3, has: [13] } } },
      W: { suits: { D: { min: 2, max: 4, has: [12] } } },
      E: { suits: { D: { min: 2, max: 4 } } },
    },
  },
];
// Only "finesse_direction" skeletons feed the guided one-decision drill: a
// finesse is a pure card choice with an immediate double-dummy consequence.
// "establish" / "cash_out" / "hold_up" are tempo decisions the solver does not
// distinguish until very late, so they are left for the instructor-authored set.

export function skeletonByVersion(versionId: string): Skeleton | undefined {
  return SKELETONS.find((s) => s.versionId === versionId);
}

/** Skeletons that train a given mistake-theme slug (see mistakeThemes.ts). */
export function skeletonsForTheme(themeSlug: string): Skeleton[] {
  return SKELETONS.filter((s) => s.themeSlug === themeSlug);
}

/** A short "what you are practising" phrase for a skeleton's teaching decision. */
export function decisionPhrase(skeleton: Skeleton): string {
  const suit = skeleton.decision.suit;
  const suitName = suit ? { S: "spades", H: "hearts", D: "diamonds", C: "clubs" }[suit] : "the key suit";
  switch (skeleton.decision.kind) {
    case "hold_up": return `whether to win or hold up in ${suitName}`;
    case "finesse_direction": return `which way to take the ${suitName} finesse`;
    case "third_hand_high": return `how high to play third hand in ${suitName}`;
    case "cash_out": return `whether to cash your ${suitName} winners now`;
    case "duck": return `whether to duck ${suitName}`;
    case "establish": return `whether to start ${suitName} now to set up your long tricks`;
  }
}

// ---- guided decision drill -------------------------------------------------

/** The double-dummy best card for whoever is on play at `state`. */
export async function ddBestCard(deal: Deal, state: PlayState): Promise<Card> {
  const leader = state.currentTrick.length ? state.currentTrick[0].seat : state.turn;
  const cands = await solveBoard(state.remainingHands, deal.contract.strain, leader, state.currentTrick);
  const best = Math.max(...cands.map((c) => c.tricksRemaining));
  return (cands.find((c) => c.tricksRemaining === best) ?? cands[0]).card;
}

export interface GuidedDrillSetup {
  /** Cards played by every seat (double-dummy) before the learner's decision. */
  playLog: TrickCard[];
  /** The seat that makes the graded decision (the skeleton's learnerSeat). */
  decisionSeat: Seat;
  decisionSuit: Suit;
  /** Complete tricks already on the table at the decision. */
  tricksSoFar: number;
  /** How many tricks the best legal card beats the worst by, from the decision position. */
  decisionSwing: number;
}

/**
 * Play the deal double-dummy for every seat until the learner's seat is on the
 * double-dummy line to play a card in the decision suit *and* the choice of
 * card there actually swings a trick — that position is the graded decision.
 * Returns null if the decision never materialises on this deal (caller should
 * try another seed).
 */
export async function driveToDecision(deal: Deal, skeleton: Skeleton): Promise<GuidedDrillSetup | null> {
  const decisionSeat = skeleton.learnerSeat;
  const decisionSuit = skeleton.decision.suit;
  if (!decisionSuit) return null;

  const state = initPlayState(deal);
  for (let step = 0; step < 52 && !isHandComplete(state); step++) {
    if (state.turn !== decisionSeat) {
      applyPlay(state, deal, state.turn, await ddBestCard(deal, state));
      continue;
    }
    const leader = state.currentTrick.length ? state.currentTrick[0].seat : state.turn;
    const cands = await solveBoard(state.remainingHands, deal.contract.strain, leader, state.currentTrick);
    const best = Math.max(...cands.map((c) => c.tricksRemaining));
    const bestCard = (cands.find((c) => c.tricksRemaining === best) ?? cands[0]).card;

    const inSuit = cands.filter((c) => c.card.suit === decisionSuit).map((c) => c.tricksRemaining);
    const outSuit = cands.filter((c) => c.card.suit !== decisionSuit).map((c) => c.tricksRemaining);
    const withinFamily = skeleton.decision.kind === "finesse_direction" || skeleton.decision.kind === "third_hand_high";
    // A real decision here means either: the best line plays the decision suit
    // now and picking the wrong card *in* that suit costs a trick (finesse), or
    // playing the decision suit is a trick better than anything else (establish
    // / cash-out / hold-up).
    const swing = withinFamily
      ? (inSuit.length >= 2 ? Math.max(...inSuit) - Math.min(...inSuit) : 0)
      : (inSuit.length && outSuit.length ? Math.max(...inSuit) - Math.max(...outSuit) : 0);
    const onLine = bestCard.suit === decisionSuit && inSuit.length > 0;
    if (onLine && swing >= 1) {
      return {
        playLog: [...state.tricks.flatMap((t) => t.cards), ...state.currentTrick],
        decisionSeat,
        decisionSuit,
        tricksSoFar: state.tricks.length,
        decisionSwing: swing,
      };
    }
    applyPlay(state, deal, decisionSeat, bestCard); // routine — keep driving
  }
  return null;
}

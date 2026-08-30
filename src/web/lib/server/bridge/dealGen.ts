import "server-only";
// The deal-generation engine (slice 1: the constrained dealer).
//
// A *skeleton* is a declarative spec for a class of teaching deals: per-seat,
// per-suit length ranges and required honour cards, plus per-hand HCP / shape
// filters. `generateDeal(skeleton, seed)` produces a legal 52-card Deal that
// satisfies the skeleton, deterministically for a given seed — so a learner can
// drill one weakness dozens of times and never see the same hand, every one
// on-target.
//
// Slice 2 will add the double-dummy *verifier* (does the teaching decision
// actually exist and cost tricks? how hard is it?) on top of this; the
// `decision` / `themeSlug` fields below are carried now so that layer has what
// it needs. NOT yet wired into /improve.

import type { Card, Contract, Deal, DecisionPoint, Rank, Seat, Suit } from "./types";
import { SEATS, SUITS } from "./types";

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
  decision: { kind: "hold_up" | "finesse_direction" | "third_hand_high" | "cash_out" | "duck"; suit?: Suit };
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
function placeholderDecision(skeleton: Skeleton): DecisionPoint {
  const suit = skeleton.decision.suit ?? "S";
  return { type: "finesse", suit };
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

// ---- starter skeleton library -------------------------------------------------

export const SKELETONS: readonly Skeleton[] = [
  {
    versionId: "skel-hold-up-3nt-v1",
    title: "Hold up the ace against 3NT",
    themeSlug: "opened-a-new-suit",
    contract: { level: 3, strain: "NT", declarer: "S" },
    dummy: "N",
    openingLeader: "W",
    learnerSeat: "W",
    decision: { kind: "hold_up", suit: "D" },
    hands: {
      // Dummy: a long diamond suit headed by K-Q-J and no outside ace (few entries).
      N: { hcpMax: 8, suits: { D: { min: 5, max: 6, has: [13, 12, 11] } } },
      // Declarer: balanced, strong, short in the dummy's diamond suit.
      S: { hcpMin: 15, hcpMax: 19, balanced: true, suits: { D: { min: 2, max: 3 } } },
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
      // Declarer holds the A-Q tenace; dummy has small ones to lead from.
      S: { hcpMin: 12, hcpMax: 18, suits: { H: { min: 3, max: 4, has: [14, 12] } } },
      N: { suits: { H: { min: 2, max: 3 } } },
      // The king sits over the tenace with East (the finesse works).
      E: { suits: { H: { min: 2, max: 4, has: [13] } } },
      W: { suits: { H: { min: 2, max: 4 } } },
    },
  },
];

export function skeletonByVersion(versionId: string): Skeleton | undefined {
  return SKELETONS.find((s) => s.versionId === versionId);
}

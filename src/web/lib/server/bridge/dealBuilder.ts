import type { Card, Deal, Rank, Seat } from "./types";
import { cardKey, makeDeck, SUITS } from "./types";

function shuffle<T>(values: T[], random: () => number): T[] {
  for (let i = values.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [values[i], values[j]] = [values[j], values[i]]; }
  return values;
}

function buildFinesseDeal(suit: typeof SUITS[number], random: () => number): Deal {
  const lows = shuffle<Rank>([2, 3, 4, 5, 6], random);
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  hands.S.push({ suit, rank: 14 }, { suit, rank: 12 }, { suit, rank: lows[0] });
  hands.N.push({ suit, rank: lows[1] }, { suit, rank: lows[2] });
  const used = new Set([...hands.S, ...hands.N].map(cardKey));
  const suitRemainder = shuffle(makeDeck().filter((card) => card.suit === suit && !used.has(cardKey(card))), random);
  hands.E.push(...suitRemainder.slice(0, 4)); hands.W.push(...suitRemainder.slice(4));
  const rest = shuffle(makeDeck().filter((card) => card.suit !== suit), random);
  const needs: Record<Seat, number> = { S: 10, N: 11, E: 9, W: 9 };
  let cursor = 0;
  for (const seat of ["S", "N", "E", "W"] as Seat[]) { hands[seat].push(...rest.slice(cursor, cursor + needs[seat])); cursor += needs[seat]; }
  for (const seat of Object.keys(hands) as Seat[]) hands[seat].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || b.rank - a.rank);
  return { hands, contract: { level: 3, strain: "NT", declarer: "S" }, dummy: "N", openingLeader: "W", decisionPoint: { type: "finesse", suit } };
}

export function buildPlacementDeal(): Deal {
  return buildFinesseDeal(SUITS[Math.floor(Math.random() * SUITS.length)], Math.random);
}

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let mixed = value;
    mixed = Math.imul(mixed ^ mixed >>> 15, mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61);
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
  };
}

/** Immutable authored practice deal behind the version id `finesse-basic-v1`. */
export function buildFinessePracticeDeal(): Deal {
  return buildFinesseDeal("S", seededRandom(0xB12D6E));
}

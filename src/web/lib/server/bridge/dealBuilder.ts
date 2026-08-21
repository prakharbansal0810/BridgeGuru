import type { Card, Deal, Rank, Seat } from "./types";
import { cardKey, makeDeck, SUITS } from "./types";

function shuffle<T>(values: T[]): T[] {
  for (let i = values.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [values[i], values[j]] = [values[j], values[i]]; }
  return values;
}
export function buildPlacementDeal(): Deal {
  const suit = SUITS[Math.floor(Math.random() * SUITS.length)];
  const lows = shuffle<Rank>([2, 3, 4, 5, 6]);
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  hands.S.push({ suit, rank: 14 }, { suit, rank: 12 }, { suit, rank: lows[0] });
  hands.N.push({ suit, rank: lows[1] }, { suit, rank: lows[2] });
  const used = new Set([...hands.S, ...hands.N].map(cardKey));
  const suitRemainder = shuffle(makeDeck().filter((card) => card.suit === suit && !used.has(cardKey(card))));
  hands.E.push(...suitRemainder.slice(0, 4)); hands.W.push(...suitRemainder.slice(4));
  const rest = shuffle(makeDeck().filter((card) => card.suit !== suit));
  const needs: Record<Seat, number> = { S: 10, N: 11, E: 9, W: 9 };
  let cursor = 0;
  for (const seat of ["S", "N", "E", "W"] as Seat[]) { hands[seat].push(...rest.slice(cursor, cursor + needs[seat])); cursor += needs[seat]; }
  for (const seat of Object.keys(hands) as Seat[]) hands[seat].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || b.rank - a.rank);
  return { hands, contract: { level: 3, strain: "NT", declarer: "S" }, dummy: "N", openingLeader: "W", decisionPoint: { type: "finesse", suit } };
}

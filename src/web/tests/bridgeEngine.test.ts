import { describe, expect, it } from "vitest";
import { buildPlacementDeal } from "@/lib/server/bridge/dealBuilder";
import { legalMoves, trickWinner } from "@/lib/server/bridge/playEngine";
import { cardKey } from "@/lib/server/bridge/types";

describe("Bridge play engine", () => {
  it("requires following suit when possible", () => {
    const hand = [{ suit: "S" as const, rank: 14 as const }, { suit: "H" as const, rank: 2 as const }];
    expect(legalMoves(hand, [{ seat: "W", card: { suit: "H", rank: 10 } }]).map(cardKey)).toEqual(["H2"]);
  });
  it("resolves notrump and trump tricks", () => {
    const cards = [{ seat: "N" as const, card: { suit: "H" as const, rank: 10 as const } }, { seat: "E" as const, card: { suit: "H" as const, rank: 14 as const } }, { seat: "S" as const, card: { suit: "S" as const, rank: 2 as const } }, { seat: "W" as const, card: { suit: "H" as const, rank: 13 as const } }];
    expect(trickWinner(cards, null)).toBe("E"); expect(trickWinner(cards, "S")).toBe("S");
  });
  it("constructs unique deals with a controlled finesse", () => {
    for (let i = 0; i < 100; i++) {
      const deal = buildPlacementDeal(); const cards = Object.values(deal.hands).flat();
      expect(cards).toHaveLength(52); expect(new Set(cards.map(cardKey)).size).toBe(52);
      for (const hand of Object.values(deal.hands)) expect(hand).toHaveLength(13);
      const suit = deal.decisionPoint.suit;
      expect(deal.hands.S.some((card) => card.suit === suit && card.rank === 14)).toBe(true);
      expect(deal.hands.S.some((card) => card.suit === suit && card.rank === 12)).toBe(true);
      expect(deal.hands.E.filter((card) => card.suit === suit)).toHaveLength(4);
      expect(deal.hands.W.filter((card) => card.suit === suit)).toHaveLength(4);
    }
  });
});

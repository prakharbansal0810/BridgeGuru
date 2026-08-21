import { describe, expect, it } from "vitest";
import { buildPlacementDeal } from "@/lib/server/bridge/dealBuilder";
import { evaluateDecisionPoint } from "@/lib/server/bridge/decisionPoint";
import { legalMoves, trickWinner } from "@/lib/server/bridge/playEngine";
import type { Trick } from "@/lib/server/bridge/types";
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

describe("evaluateDecisionPoint", () => {
  const deal = { decisionPoint: { type: "finesse" as const, suit: "H" as const } } as Parameters<typeof evaluateDecisionPoint>[0];

  it("grades correct: North leads low toward the tenace and South plays the Queen", () => {
    const tricks: Trick[] = [
      { leader: "N", winner: "S", cards: [
        { seat: "N", card: { suit: "H", rank: 4 } },
        { seat: "E", card: { suit: "H", rank: 7 } },
        { seat: "S", card: { suit: "H", rank: 12 } },
        { seat: "W", card: { suit: "H", rank: 3 } },
      ] },
    ];
    expect(evaluateDecisionPoint(deal, tricks)).toBe("correct");
  });

  it("grades incorrect: North leads low but South plays the Ace instead of the Queen", () => {
    const tricks: Trick[] = [
      { leader: "N", winner: "S", cards: [
        { seat: "N", card: { suit: "H", rank: 4 } },
        { seat: "E", card: { suit: "H", rank: 7 } },
        { seat: "S", card: { suit: "H", rank: 14 } },
        { seat: "W", card: { suit: "H", rank: 3 } },
      ] },
    ];
    expect(evaluateDecisionPoint(deal, tricks)).toBe("incorrect");
  });

  it("grades incorrect: South cashes the suit outright instead of waiting for North to lead it", () => {
    const tricks: Trick[] = [
      { leader: "S", winner: "S", cards: [
        { seat: "S", card: { suit: "H", rank: 14 } },
        { seat: "W", card: { suit: "H", rank: 3 } },
        { seat: "N", card: { suit: "H", rank: 4 } },
        { seat: "E", card: { suit: "H", rank: 7 } },
      ] },
    ];
    expect(evaluateDecisionPoint(deal, tricks)).toBe("incorrect");
  });

  it("does not grade a trick a defender was forced to lead in the decision suit (regression: previously misread as declarer's own choice)", () => {
    // West, out of every other suit late in the hand, is forced to lead
    // hearts; South must follow suit involuntarily. This must not count as
    // South "cashing" the position — declarer's side never chose this
    // moment, so the scan should continue rather than grade it.
    const tricks: Trick[] = [
      { leader: "W", winner: "N", cards: [
        { seat: "W", card: { suit: "H", rank: 3 } },
        { seat: "N", card: { suit: "H", rank: 4 } },
        { seat: "E", card: { suit: "H", rank: 7 } },
        { seat: "S", card: { suit: "H", rank: 14 } }, // forced follow, not a deliberate cash
      ] },
    ];
    expect(evaluateDecisionPoint(deal, tricks)).toBe("pending");
    expect(evaluateDecisionPoint(deal, tricks, true)).toBe("not_reached");
  });

  it("keeps scanning past a defender-led trick to find the real decision later", () => {
    const forced: Trick = { leader: "W", winner: "N", cards: [
      { seat: "W", card: { suit: "H", rank: 3 } },
      { seat: "N", card: { suit: "H", rank: 2 } },
      { seat: "E", card: { suit: "H", rank: 7 } },
      { seat: "S", card: { suit: "H", rank: 14 } },
    ] };
    // South's actual holdings are only ever Ace/Queen/one low card in the
    // real deal shape, but this fixture is testing scan order, not deal
    // construction — a second Ace here is illegal bridge, just a
    // convenient stand-in to prove the correct-line branch still fires
    // after a skipped defender-led trick.
    const real: Trick = { leader: "N", winner: "S", cards: [
      { seat: "N", card: { suit: "H", rank: 4 } },
      { seat: "E", card: { suit: "H", rank: 8 } },
      { seat: "S", card: { suit: "H", rank: 12 } },
      { seat: "W", card: { suit: "H", rank: 5 } },
    ] };
    expect(evaluateDecisionPoint(deal, [forced, real])).toBe("correct");
  });

  it("grades not_reached once the hand is complete and the suit was never led by declarer's side", () => {
    const tricks: Trick[] = [
      { leader: "N", winner: "N", cards: [
        { seat: "N", card: { suit: "S", rank: 4 } },
        { seat: "E", card: { suit: "S", rank: 7 } },
        { seat: "S", card: { suit: "S", rank: 12 } },
        { seat: "W", card: { suit: "S", rank: 3 } },
      ] },
    ];
    expect(evaluateDecisionPoint(deal, tricks, false)).toBe("pending");
    expect(evaluateDecisionPoint(deal, tricks, true)).toBe("not_reached");
  });
});

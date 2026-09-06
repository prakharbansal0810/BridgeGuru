import { describe, expect, it } from "vitest";
import { buildPlacementDeal, buildMakeablePlacementDeal } from "@/lib/server/bridge/dealBuilder";
import { solveBoard } from "@/lib/server/bridge/doubleDummy";
import { selectPlacementBiddingItems, biddingItemByVersion } from "@/lib/server/bidding/items";
import { cardKey, SEATS, SUITS, type Seat, type Suit } from "@/lib/server/bridge/types";

const suitCount = (hand: { suit: Suit }[], suit: Suit) => hand.filter((c) => c.suit === suit).length;

describe("placement deal variety", () => {
  it("developing/advanced (and the default) still build the controlled finesse deal", () => {
    for (const difficulty of ["developing", "advanced", undefined] as const) {
      const deal = difficulty ? buildPlacementDeal(difficulty) : buildPlacementDeal();
      expect(deal.decisionPoint.type).toBe("finesse");
      const suit = deal.decisionPoint.suit;
      expect(deal.hands.S.some((c) => c.suit === suit && c.rank === 14)).toBe(true);
      expect(deal.hands.S.some((c) => c.suit === suit && c.rank === 12)).toBe(true);
    }
  });

  it("foundation builds a fresh, valid count-and-establish deal every time", () => {
    for (let i = 0; i < 100; i++) {
      const deal = buildPlacementDeal("foundation");
      const cards = SEATS.flatMap((seat) => deal.hands[seat]);
      expect(cards).toHaveLength(52);
      expect(new Set(cards.map(cardKey)).size).toBe(52);
      for (const seat of SEATS) expect(deal.hands[seat]).toHaveLength(13);

      expect(deal.decisionPoint.type).toBe("establish_suit");
      const decisionSuit = deal.decisionPoint.suit;
      // South owns the A-K of the suit to establish; the missing honours are split to the defenders.
      expect(deal.hands.S.some((c) => c.suit === decisionSuit && c.rank === 14)).toBe(true);
      expect(deal.hands.S.some((c) => c.suit === decisionSuit && c.rank === 13)).toBe(true);
      expect(deal.hands.E.some((c) => c.suit === decisionSuit && c.rank === 12)).toBe(true);
      expect(deal.hands.W.some((c) => c.suit === decisionSuit && c.rank === 11)).toBe(true);

      // West's longest suit is the entry suit, and South holds its singleton ace,
      // so the automated opening lead runs into South's winner and puts South on lead.
      const entrySuit = SUITS.slice().sort((a, b) => suitCount(deal.hands.W, b) - suitCount(deal.hands.W, a))[0];
      expect(suitCount(deal.hands.W, entrySuit)).toBe(6);
      expect(entrySuit).not.toBe(decisionSuit);
      expect(deal.hands.S.filter((c) => c.suit === entrySuit)).toEqual([{ suit: entrySuit, rank: 14 }]);

      // No defender can run a long ace-headed side suit before declarer gets in.
      for (const seat of ["E", "W"] as Seat[]) {
        for (const suit of SUITS) {
          const held = deal.hands[seat].filter((c) => c.suit === suit);
          expect(held.length >= 5 && held.some((c) => c.rank === 14)).toBe(false);
        }
      }
    }
  });

  it("buildMakeablePlacementDeal returns a deal the contract can actually make", async () => {
    for (const difficulty of ["foundation", "developing", "advanced"] as const) {
      const allowedShortfall = difficulty === "foundation" ? 0 : 1;
      for (let i = 0; i < 4; i++) {
        const deal = await buildMakeablePlacementDeal(difficulty);
        const cands = await solveBoard(deal.hands, deal.contract.strain, deal.openingLeader, []);
        const declarerTricks = 13 - Math.max(...cands.map((c) => c.tricksRemaining));
        const target = 6 + deal.contract.level;
        expect(declarerTricks).toBeGreaterThanOrEqual(target - allowedShortfall);
      }
    }
  }, 60_000);
});

describe("placement bidding rotation", () => {
  it("always returns four distinct reviewed items", () => {
    for (const difficulty of ["foundation", "developing", "advanced"] as const) {
      for (const seed of [1, 42, 99999, 2 ** 31]) {
        const items = selectPlacementBiddingItems(difficulty, seed);
        expect(items).toHaveLength(4);
        expect(new Set(items).size).toBe(4);
        expect(items.every((v) => !!biddingItemByVersion(v))).toBe(true);
      }
    }
  });

  it("is deterministic for a seed but varies across seeds", () => {
    expect(selectPlacementBiddingItems("developing", 7)).toEqual(selectPlacementBiddingItems("developing", 7));
    const samples = new Set([11, 22, 33, 44, 55].map((s) => selectPlacementBiddingItems("developing", s).join(",")));
    expect(samples.size).toBeGreaterThan(1);
  });

  it("weights more stretch items as difficulty rises", () => {
    const stretch = new Set([
      "notrump-game-v1", "major-game-raise-v1", "prefer-major-fit-v1", "balanced-rebid-game-v1",
      "stayman-inquiry-v1", "jacoby-transfer-hearts-v1", "simple-overcall-v1", "takeout-double-shape-v1",
    ]);
    const count = (d: "foundation" | "developing" | "advanced") =>
      selectPlacementBiddingItems(d, 12345).filter((v) => stretch.has(v)).length;
    expect(count("foundation")).toBe(1);
    expect(count("developing")).toBe(2);
    expect(count("advanced")).toBe(3);
  });
});

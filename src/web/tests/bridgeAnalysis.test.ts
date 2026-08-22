import { describe, expect, it } from "vitest";
import { analyzeDeal } from "@/lib/server/bridge/analysis";
import type { Card, Deal, Seat, Trick } from "@/lib/server/bridge/types";

// Same part-score deal already verified correct at both the C++ and the
// doubleDummy.ts wrapper layer (see dds/vendor-source/dds_web_wasm_test.cpp
// and tests/bridgeDoubleDummy.test.ts): South holds A6432 of clubs against
// West's opening lead, and the double-dummy-correct play is to duck with
// any low club (7 tricks for declarer's side) rather than win immediately
// with the ace (6 tricks). This test exercises analyzeDeal's own replay
// bookkeeping (initPlayState/applyPlay, remaining-hand trimming, leader
// tracking) on top of that already-proven position, not the bridge theory
// itself again.
function hand(pbnGroup: string): Card[] {
  const suits = ["S", "H", "D", "C"] as const;
  const groups = pbnGroup.split(".");
  const cards: Card[] = [];
  for (let i = 0; i < 4; i++) {
    for (const ch of groups[i]) {
      const rank = ch === "A" ? 14 : ch === "K" ? 13 : ch === "Q" ? 12 : ch === "J" ? 11 : ch === "T" ? 10 : Number(ch);
      cards.push({ suit: suits[i], rank: rank as Card["rank"] });
    }
  }
  return cards;
}

const deal: Deal = {
  hands: {
    N: hand("AQ85.AK976.5.J87"),
    E: hand("JT.QJ5432.Q9.KQ9"),
    S: hand("972..JT863.A6432"),
    W: hand("K643.T8.AK742.T5"),
  },
  contract: { level: 3, strain: "NT", declarer: "S" },
  dummy: "N",
  openingLeader: "W",
  decisionPoint: { type: "finesse", suit: "S" }, // unused by analysis.ts, filled to satisfy the type
};

function trickWithSouthCard(southCard: Card): Trick[] {
  const cards: { seat: Seat; card: Card }[] = [
    { seat: "W", card: { suit: "C", rank: 5 } },
    { seat: "N", card: { suit: "C", rank: 7 } },
    { seat: "E", card: { suit: "C", rank: 9 } },
    { seat: "S", card: southCard },
  ];
  return [{ leader: "W", cards, winner: southCard.rank === 14 ? "S" : "W" }];
}

describe("analyzeDeal", () => {
  it("flags South's actual ace as suboptimal, one trick lost, low clubs offered as the fix", async () => {
    const result = await analyzeDeal(deal, trickWithSouthCard({ suit: "C", rank: 14 }));

    // North's dummy play (club 7) and South's declarer play (the ace) are
    // the only two N/S decisions this single trick contains.
    expect(result.plays).toHaveLength(2);

    const south = result.plays.find((p) => p.seat === "S")!;
    expect(south.handRole).toBe("declarer");
    expect(south.cardPlayed).toEqual({ suit: "C", rank: 14 });
    expect(south.wasOptimal).toBe(false);
    expect(south.tricksLost).toBe(1);
    expect(south.actualTricksRemaining).toBe(6);
    expect(south.bestTricksRemaining).toBe(7);
    expect(south.betterCards).toHaveLength(4); // the four low clubs, all tied for best
    expect(south.betterCards.every((c) => c.suit === "C" && c.rank !== 14)).toBe(true);

    expect(result.totalTricksLost).toBe(1);
  });

  it("marks South's actual low club as optimal, zero tricks lost", async () => {
    const result = await analyzeDeal(deal, trickWithSouthCard({ suit: "C", rank: 4 }));

    const south = result.plays.find((p) => p.seat === "S")!;
    expect(south.wasOptimal).toBe(true);
    expect(south.tricksLost).toBe(0);
    expect(south.actualTricksRemaining).toBe(7);
    expect(south.bestTricksRemaining).toBe(7);
    expect(south.betterCards).toHaveLength(0);

    expect(result.totalTricksLost).toBe(0);
  });

  it("throws a clear error if the play log doesn't match the deal (defensive check, not expected in real use)", async () => {
    const badTrick: Trick[] = [
      {
        leader: "W",
        cards: [
          { seat: "W", card: { suit: "C", rank: 5 } },
          { seat: "N", card: { suit: "C", rank: 7 } },
          { seat: "E", card: { suit: "C", rank: 9 } },
          { seat: "S", card: { suit: "D", rank: 8 } }, // South doesn't hold ♦8, and it doesn't follow suit either
        ],
        winner: "W",
      },
    ];
    await expect(analyzeDeal(deal, badTrick)).rejects.toThrow();
  });
});

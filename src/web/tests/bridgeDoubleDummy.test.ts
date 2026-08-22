import { describe, expect, it } from "vitest";
import { handsToPbn, solveBoard } from "@/lib/server/bridge/doubleDummy";
import type { Card, Seat } from "@/lib/server/bridge/types";

// Same part-score deal (and the same verified-correct mid-trick answer)
// as vendor-source/dds_web_wasm_test.cpp's SolveBoardMidTrickFindsTheDuck
// — cross-checking the TypeScript wrapper's PBN-building and DDS/seat/suit
// numbering against the exact position already verified at the C++ layer,
// not re-deriving bridge theory here.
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

describe("doubleDummy.handsToPbn", () => {
  it("round-trips a full 13-card deal to the expected PBN string", () => {
    const hands: Record<Seat, Card[]> = {
      N: hand("AQ85.AK976.5.J87"),
      E: hand("JT.QJ5432.Q9.KQ9"),
      S: hand("972..JT863.A6432"),
      W: hand("K643.T8.AK742.T5"),
    };
    expect(handsToPbn(hands)).toBe("N:AQ85.AK976.5.J87 JT.QJ5432.Q9.KQ9 972..JT863.A6432 K643.T8.AK742.T5");
  });
});

describe("doubleDummy.solveBoard", () => {
  it("finds the duck (not the ace) as optimal, matching the C++-layer-verified position", async () => {
    // West led the club 5, North followed club 7, East followed club 9 —
    // South (holding A6432 of clubs, nothing else in play yet) is on lead.
    const hands: Record<Seat, Card[]> = {
      N: hand("AQ85.AK976.5.J8"),
      E: hand("JT.QJ5432.Q9.KQ"),
      S: hand("972..JT863.A6432"),
      W: hand("K643.T8.AK742.T"),
    };
    const trickSoFar = [
      { seat: "W" as Seat, card: { suit: "C" as const, rank: 5 as const } },
      { seat: "N" as Seat, card: { suit: "C" as const, rank: 7 as const } },
      { seat: "E" as Seat, card: { suit: "C" as const, rank: 9 as const } },
    ];

    const candidates = await solveBoard(hands, "NT", "W", trickSoFar);

    expect(candidates).toHaveLength(5); // South's whole club holding: A 6 4 3 2
    expect(candidates.every((c) => c.card.suit === "C")).toBe(true);

    const ace = candidates.find((c) => c.card.rank === 14);
    const low = candidates.filter((c) => c.card.rank !== 14);
    expect(ace).toBeDefined();
    expect(low.length).toBe(4);
    expect(low.every((c) => c.tricksRemaining === low[0].tricksRemaining)).toBe(true);
    expect(low[0].tricksRemaining).toBeGreaterThan(ace!.tricksRemaining);
  });
});

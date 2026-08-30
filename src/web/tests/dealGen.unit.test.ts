import { describe, expect, it } from "vitest";
import { generateDeal, SKELETONS, skeletonByVersion } from "@/lib/server/bridge/dealGen";
import { SEATS, SUITS } from "@/lib/server/bridge/types";

const HCP: Record<number, number> = { 14: 4, 13: 3, 12: 2, 11: 1 };
const hcp = (cards: { rank: number }[]) => cards.reduce((n, c) => n + (HCP[c.rank] ?? 0), 0);

describe("dealGen — constrained dealer", () => {
  it("produces a legal 52-card deal for every skeleton, deterministically per seed", () => {
    for (const skeleton of SKELETONS) {
      const a = generateDeal(skeleton, 12345);
      const b = generateDeal(skeleton, 12345);
      expect(a).toEqual(b); // deterministic

      const all = SEATS.flatMap((s) => a.hands[s]);
      expect(all.length).toBe(52);
      expect(new Set(all.map((c) => `${c.suit}${c.rank}`)).size).toBe(52);
      for (const seat of SEATS) expect(a.hands[seat].length).toBe(13);
      for (const suit of SUITS) expect(all.filter((c) => c.suit === suit).length).toBe(13);
      expect(a.contract).toEqual(skeleton.contract);
      expect(a.dummy).toBe(skeleton.dummy);
    }
  });

  it("honours the skeleton's hard constraints across many seeds", () => {
    const skeleton = skeletonByVersion("skel-hold-up-3nt-v1")!;
    for (let seed = 1; seed <= 25; seed++) {
      const deal = generateDeal(skeleton, seed * 7919);
      // West holds the diamond ace with 3-4 diamonds
      const wd = deal.hands.W.filter((c) => c.suit === "D");
      expect(wd.length).toBeGreaterThanOrEqual(3);
      expect(wd.length).toBeLessThanOrEqual(4);
      expect(wd.some((c) => c.rank === 14)).toBe(true);
      // Dummy has a 5-6 card diamond suit headed by K-Q-J
      const nd = deal.hands.N.filter((c) => c.suit === "D").map((c) => c.rank);
      expect(nd.length).toBeGreaterThanOrEqual(5);
      expect(nd).toEqual(expect.arrayContaining([13, 12, 11]));
      // Declarer: 15-19 balanced
      expect(hcp(deal.hands.S)).toBeGreaterThanOrEqual(15);
      expect(hcp(deal.hands.S)).toBeLessThanOrEqual(19);
    }
  });

  it("places the finesse tenace with declarer and the king over it with East", () => {
    const skeleton = skeletonByVersion("skel-finesse-direction-3nt-v1")!;
    for (let seed = 1; seed <= 15; seed++) {
      const deal = generateDeal(skeleton, seed * 104729);
      const sh = deal.hands.S.filter((c) => c.suit === "H").map((c) => c.rank);
      expect(sh).toEqual(expect.arrayContaining([14, 12])); // A and Q with declarer
      const eh = deal.hands.E.filter((c) => c.suit === "H").map((c) => c.rank);
      expect(eh).toContain(13); // K with East
    }
  });
});

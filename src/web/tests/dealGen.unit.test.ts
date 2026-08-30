import { describe, expect, it } from "vitest";
import {
  decisionPhrase,
  generateDeal,
  generateRatedDeal,
  rateDifficulty,
  SKELETONS,
  skeletonByVersion,
  skeletonsForTheme,
  verifyDeal,
  type DealVerification,
} from "@/lib/server/bridge/dealGen";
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

describe("dealGen — double-dummy verifier", () => {
  it("reports coherent par for every skeleton, deterministically", async () => {
    for (const skeleton of SKELETONS) {
      const deal = generateDeal(skeleton, 424242);
      const a = await verifyDeal(deal);
      const b = await verifyDeal(deal);
      expect(a).toEqual(b);

      expect(a.declarerParTricks).toBeGreaterThanOrEqual(0);
      expect(a.declarerParTricks).toBeLessThanOrEqual(13);
      expect(a.defenderParTricks).toBe(13 - a.declarerParTricks);
      expect(a.contractTarget).toBe(6 + skeleton.contract.level);
      expect(a.parMargin).toBe(a.declarerParTricks - a.contractTarget);
      expect(a.leadSensitivity).toBeGreaterThanOrEqual(0);
      expect(a.bestLeads.length).toBeGreaterThan(0);
    }
  });
});

describe("dealGen — difficulty ladder", () => {
  const baseDeal = generateDeal(skeletonByVersion("skel-hold-up-3nt-v1")!, 1);
  const v = (over: Partial<DealVerification>): DealVerification => ({
    declarerParTricks: 9,
    defenderParTricks: 4,
    contractTarget: 9,
    parMargin: 0,
    leadSensitivity: 1,
    bestLeads: [],
    ...over,
  });

  it("is deterministic and returns a labelled 1–5 score", () => {
    const r1 = rateDifficulty(baseDeal, v({}));
    const r2 = rateDifficulty(baseDeal, v({}));
    expect(r1).toEqual(r2);
    expect(r1.score).toBeGreaterThanOrEqual(1);
    expect(r1.score).toBeLessThanOrEqual(5);
    expect(["gentle", "easy", "medium", "hard", "brutal"][r1.score - 1]).toBe(r1.band);
    expect(r1.factors.length).toBeGreaterThan(0);
  });

  it("rates a laydown with slack easier than an exact make where the lead is critical", () => {
    const slack = rateDifficulty(baseDeal, v({ declarerParTricks: 11, parMargin: 2, leadSensitivity: 0 }));
    const knife = rateDifficulty(baseDeal, v({ declarerParTricks: 9, parMargin: 0, leadSensitivity: 2 }));
    expect(knife.score).toBeGreaterThan(slack.score);
  });
});

describe("dealGen — theme wiring", () => {
  it("maps every skeleton's themeSlug back to it, and phrases its decision", () => {
    for (const skeleton of SKELETONS) {
      expect(skeletonsForTheme(skeleton.themeSlug)).toContainEqual(skeleton);
      expect(decisionPhrase(skeleton).length).toBeGreaterThan(0);
    }
    expect(skeletonsForTheme("no-such-theme")).toEqual([]);
  });
});

describe("dealGen — rated generation", () => {
  it("returns a playable, in-band deal and is deterministic per (skeleton, seed, opts)", async () => {
    const skeleton = skeletonByVersion("skel-hold-up-3nt-v1")!;
    const opts = { targetScore: { min: 2, max: 4 }, maxSeeds: 24 };
    const a = await generateRatedDeal(skeleton, 5000, opts);
    const b = await generateRatedDeal(skeleton, 5000, opts);
    expect(a).toEqual(b);

    expect(a.seed).toBeGreaterThanOrEqual(5000);
    expect(a.seed).toBeLessThan(5000 + opts.maxSeeds);
    // playable: contract has a chance, opening lead is not a freak swing
    expect(a.verification.parMargin).toBeGreaterThanOrEqual(-2);
    expect(a.verification.leadSensitivity).toBeLessThan(4);
    expect(a.onTarget).toBe(true);
    expect(a.difficulty.score).toBeGreaterThanOrEqual(2);
    expect(a.difficulty.score).toBeLessThanOrEqual(4);
  });
});

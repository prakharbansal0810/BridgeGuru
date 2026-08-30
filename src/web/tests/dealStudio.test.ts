import { describe, expect, it } from "vitest";
import { buildDealPlay, validateAnimationDeal, type AnimationDeal } from "@/lib/server/content/dealStudio";
import { cardToken, normalizeCardToken } from "@/lib/cardText";
import { makeDeck, SEATS } from "@/lib/server/bridge/types";
import { applyPlay, initPlayState, isHandComplete } from "@/lib/server/bridge/playEngine";
import { tokenToCard } from "@/lib/cardText";
import type { Rank } from "@/lib/server/bridge/types";

/** A deterministic, valid full 52-card allocation: the ordered deck dealt round-robin. */
function roundRobinHands(): Record<"N" | "E" | "S" | "W", string[]> {
  const hands: Record<string, string[]> = { N: [], E: [], S: [], W: [] };
  makeDeck().forEach((card, i) => hands[SEATS[i % 4]].push(cardToken(card.suit, card.rank)));
  return hands as Record<"N" | "E" | "S" | "W", string[]>;
}

function replays(deal: AnimationDeal): boolean {
  const engineDeal = {
    hands: Object.fromEntries(SEATS.map((s) => [s, deal.hands[s].map((t) => { const c = tokenToCard(t)!; return { suit: c.suit, rank: c.value as Rank }; })])) as never,
    contract: { level: deal.level as 3, strain: deal.strain as "NT", declarer: deal.declarer },
    dummy: (({ N: "S", S: "N", E: "W", W: "E" }) as const)[deal.declarer],
    openingLeader: deal.openingLeader,
    decisionPoint: { type: "finesse", suit: "S" } as const,
  };
  const state = initPlayState(engineDeal);
  for (const entry of deal.play) {
    const c = tokenToCard(entry.card)!;
    applyPlay(state, engineDeal, state.turn, { suit: c.suit, rank: c.value as Rank });
  }
  return isHandComplete(state);
}

describe("card notation", () => {
  it("normalises loosely typed cards and rejects non-cards", () => {
    expect(normalizeCardToken("hk")).toBe("♥K");
    expect(normalizeCardToken("10s")).toBe("♠10");
    expect(normalizeCardToken("K♦")).toBe("♦K");
    expect(normalizeCardToken(" q c ")).toBe("♣Q");
    expect(normalizeCardToken("7")).toBeNull();
    expect(normalizeCardToken("lead low")).toBeNull();
  });
});

describe("deal studio — build play-through", () => {
  it("solves a full deal and returns a legal 52-card double-dummy line", async () => {
    const hands = roundRobinHands();
    const result = await buildDealPlay({ hands, level: 3, strain: "NT", declarer: "S" });

    expect(result.play).toHaveLength(52);
    expect(result.openingLeader).toBe("W");
    expect(result.target).toBe(9);
    expect(result.ddDeclarerTricks).toBeGreaterThanOrEqual(0);
    expect(result.ddDeclarerTricks).toBeLessThanOrEqual(13);
    expect(result.verdict).toMatch(/makes|down/);
    for (const entry of result.play) {
      expect(entry.trick).toBeGreaterThanOrEqual(1);
      expect(entry.trick).toBeLessThanOrEqual(13);
      expect(tokenToCard(entry.card)).not.toBeNull();
    }

    const deal: AnimationDeal = {
      hands, level: 3, strain: "NT", declarer: "S", openingLeader: result.openingLeader,
      play: result.play, ddDeclarerTricks: result.ddDeclarerTricks, checkpoints: [],
    };
    expect(replays(deal)).toBe(true);
    expect(() => validateAnimationDeal(deal)).not.toThrow();
  }, 60_000);

  it("rejects an incomplete allocation, a duplicate, and a wrong count", async () => {
    const base = roundRobinHands();

    const short = { ...base, N: base.N.slice(0, 12) };
    await expect(buildDealPlay({ hands: short, level: 3, strain: "NT", declarer: "S" })).rejects.toThrow(/not yet dealt/);

    const dupe = { ...base, N: [...base.N.slice(0, 12), base.S[0]] };
    await expect(buildDealPlay({ hands: dupe, level: 3, strain: "NT", declarer: "S" })).rejects.toThrow(/in both/);

    const skewed = { ...base, N: [...base.N, base.W[0]], W: base.W.slice(1) };
    await expect(buildDealPlay({ hands: skewed, level: 3, strain: "NT", declarer: "S" })).rejects.toThrow(/North has 14 cards/);
  }, 60_000);
});

describe("deal studio — saved deal-scene validation", () => {
  const validDeal = (): AnimationDeal => ({
    hands: roundRobinHands(), level: 3, strain: "NT", declarer: "S", openingLeader: "W",
    play: [], ddDeclarerTricks: 0, checkpoints: [],
  });

  it("requires a built play-through", () => {
    expect(() => validateAnimationDeal(validDeal())).toThrow(/Build the play-through/);
  });

  it("rejects a play-through that no longer matches the hands", async () => {
    const hands = roundRobinHands();
    const built = await buildDealPlay({ hands, level: 3, strain: "NT", declarer: "S" });
    const tampered: AnimationDeal = {
      hands, level: 3, strain: "NT", declarer: "S", openingLeader: "W",
      // Swap the first two plays — almost certainly makes the line illegal.
      play: [built.play[1], built.play[0], ...built.play.slice(2)],
      ddDeclarerTricks: built.ddDeclarerTricks, checkpoints: [],
    };
    expect(() => validateAnimationDeal(tampered)).toThrow();
  }, 60_000);

  it("rejects an out-of-range checkpoint", async () => {
    const hands = roundRobinHands();
    const built = await buildDealPlay({ hands, level: 3, strain: "NT", declarer: "S" });
    const deal: AnimationDeal = {
      hands, level: 3, strain: "NT", declarer: "S", openingLeader: "W",
      play: built.play, ddDeclarerTricks: built.ddDeclarerTricks,
      checkpoints: [{ afterTrick: 13, question: "q", answer: "a" }],
    };
    expect(() => validateAnimationDeal(deal)).toThrow(/trick 1–12/);
  }, 60_000);
});

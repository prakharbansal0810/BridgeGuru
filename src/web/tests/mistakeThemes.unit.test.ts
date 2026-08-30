import { describe, expect, it } from "vitest";
import { classifyMistake, MISTAKE_THEMES, isKnownTheme } from "@/lib/server/bridge/mistakeThemes";
import type { TrickPlayAnalysis } from "@/lib/server/bridge/analysis";
import type { Card, Deal, DecisionPoint, Seat, Trick } from "@/lib/server/bridge/types";

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

function deal(decisionPoint: DecisionPoint): Deal {
  const empty = { N: [], E: [], S: [], W: [] } as Record<Seat, Card[]>;
  return { hands: empty, contract: { level: 3, strain: "NT", declarer: "S" }, dummy: "N", openingLeader: "W", decisionPoint };
}

/** A trick whose cards are `entries` in play order; the analysed play must appear among them. */
function trick(leader: Seat, entries: Array<{ seat: Seat; card: Card }>): Trick {
  return { leader, cards: entries };
}

function mistake(over: Partial<TrickPlayAnalysis> & { seat: Seat; cardPlayed: Card; betterCards: Card[] }): TrickPlayAnalysis {
  return {
    trickNumber: 1,
    handRole: "defender",
    actualTricksRemaining: 3,
    bestTricksRemaining: 4,
    wasOptimal: false,
    tricksLost: 1,
    ...over,
  };
}

describe("classifyMistake", () => {
  it("returns nothing for an optimal play", () => {
    const play = mistake({ seat: "S", cardPlayed: c("H", 2), betterCards: [], wasOptimal: true, tricksLost: 0 });
    expect(classifyMistake(deal({ type: "finesse", suit: "H" }), [trick("S", [{ seat: "S", card: c("H", 2) }])], play)).toEqual([]);
  });

  it("tags a wrong card in the deal's finesse suit", () => {
    const play = mistake({ seat: "S", cardPlayed: c("H", 14), betterCards: [c("H", 12)], trickNumber: 3 });
    const t: Trick[] = [
      trick("W", [{ seat: "W", card: c("D", 2) }]),
      trick("W", [{ seat: "W", card: c("D", 3) }]),
      trick("N", [{ seat: "N", card: c("H", 3) }, { seat: "E", card: c("H", 4) }, { seat: "S", card: c("H", 14) }]),
    ];
    expect(classifyMistake(deal({ type: "finesse", suit: "H" }), t, play)).toContain("finesse-wrong-card");
  });

  it("tags leading away from a suit that must be established", () => {
    const play = mistake({ seat: "S", cardPlayed: c("D", 5), betterCards: [c("C", 14)], trickNumber: 2 });
    const t: Trick[] = [
      trick("W", [{ seat: "W", card: c("H", 2) }]),
      trick("S", [{ seat: "S", card: c("D", 5) }]),
    ];
    expect(classifyMistake(deal({ type: "establish_suit", suit: "C" }), t, play)).toContain("didnt-establish-long-suit");
  });

  it("tags opening a brand-new suit on lead", () => {
    const play = mistake({ seat: "S", cardPlayed: c("S", 6), betterCards: [c("D", 4)], trickNumber: 5 });
    const t: Trick[] = [
      trick("W", [{ seat: "W", card: c("H", 2) }]),
      trick("W", [{ seat: "W", card: c("H", 3) }]),
      trick("W", [{ seat: "W", card: c("C", 2) }]),
      trick("W", [{ seat: "W", card: c("C", 3) }]),
      trick("S", [{ seat: "S", card: c("S", 6) }]),
    ];
    expect(classifyMistake(deal({ type: "finesse", suit: "H" }), t, play)).toContain("opened-a-new-suit");
  });

  it("tags second hand too high", () => {
    const play = mistake({ seat: "W", cardPlayed: c("H", 12), betterCards: [c("H", 2)] });
    const t = [trick("N", [{ seat: "N", card: c("H", 5) }, { seat: "W", card: c("H", 12) }])];
    expect(classifyMistake(deal({ type: "finesse", suit: "S" }), t, play)).toContain("second-hand-too-high");
  });

  it("tags third hand too low", () => {
    const play = mistake({ seat: "W", cardPlayed: c("H", 4), betterCards: [c("H", 13)] });
    const t = [trick("E", [
      { seat: "E", card: c("H", 5) }, { seat: "S", card: c("H", 7) }, { seat: "W", card: c("H", 4) },
    ])];
    expect(classifyMistake(deal({ type: "finesse", suit: "S" }), t, play)).toContain("third-hand-too-low");
  });

  it("tags a right-suit wrong-rank slip", () => {
    const play = mistake({ seat: "S", cardPlayed: c("H", 2), betterCards: [c("H", 5)] });
    const t = [trick("S", [{ seat: "S", card: c("H", 2) }])];
    expect(classifyMistake(deal({ type: "finesse", suit: "S" }), t, play)).toEqual(["wrong-card-within-the-suit"]);
  });

  it("every produced slug is in the published theme table", () => {
    for (const slug of Object.keys(MISTAKE_THEMES)) expect(isKnownTheme(slug)).toBe(true);
    expect(MISTAKE_THEMES["finesse-wrong-card"].pillar).toBe("declarer");
    expect(MISTAKE_THEMES["second-hand-too-high"].pillar).toBe("defence");
  });
});

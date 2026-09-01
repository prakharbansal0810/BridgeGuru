import { describe, expect, it } from "vitest";
import {
  classifyMistake,
  MISTAKE_THEMES,
  MISTAKE_THEME_SLUGS,
  AUTO_THEME_SLUGS,
  isKnownTheme,
} from "@/lib/server/bridge/mistakeThemes";
import type { TrickPlayAnalysis } from "@/lib/server/bridge/analysis";
import type { Card, Deal, DecisionPoint, Seat, Trick } from "@/lib/server/bridge/types";

const c = (suit: Card["suit"], rank: Card["rank"]): Card => ({ suit, rank });

function deal(decisionPoint: DecisionPoint, contract?: Partial<Deal["contract"]>, dummy: Seat = "N"): Deal {
  const empty = { N: [], E: [], S: [], W: [] } as Record<Seat, Card[]>;
  return {
    hands: empty,
    contract: { level: 3, strain: "NT", declarer: "S", ...contract },
    dummy,
    openingLeader: "W",
    decisionPoint,
  };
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

  it("tags a defender opening a new suit as the defence variant, not the declarer one", () => {
    const play = mistake({ seat: "W", cardPlayed: c("S", 6), betterCards: [c("D", 4)], trickNumber: 5, handRole: "defender" });
    const t: Trick[] = [
      trick("W", [{ seat: "W", card: c("H", 2) }]),
      trick("W", [{ seat: "W", card: c("H", 3) }]),
      trick("W", [{ seat: "W", card: c("C", 2) }]),
      trick("W", [{ seat: "W", card: c("C", 3) }]),
      trick("W", [{ seat: "W", card: c("S", 6) }]),
    ];
    const got = classifyMistake(deal({ type: "finesse", suit: "H" }), t, play);
    expect(got).toContain("broke-a-new-suit-on-defence");
    expect(got).not.toContain("opened-a-new-suit");
  });

  it("tags not returning partner's suit", () => {
    const play = mistake({ seat: "W", cardPlayed: c("S", 4), betterCards: [c("H", 9)], trickNumber: 3, handRole: "defender" });
    const t: Trick[] = [
      trick("E", [{ seat: "E", card: c("H", 5) }]), // partner (E) led hearts
      trick("S", [{ seat: "S", card: c("C", 2) }]),
      trick("W", [{ seat: "W", card: c("S", 4) }]), // W in, plays spades instead of a heart
    ];
    expect(classifyMistake(deal({ type: "finesse", suit: "D" }), t, play)).toContain("didnt-return-partners-suit");
  });

  it("tags drawing trumps too soon", () => {
    const play = mistake({ seat: "S", cardPlayed: c("S", 5), betterCards: [c("H", 4), c("D", 3)], trickNumber: 2, handRole: "declarer" });
    const t: Trick[] = [
      trick("W", [{ seat: "W", card: c("C", 2) }]),
      trick("S", [{ seat: "S", card: c("S", 5) }]),
    ];
    expect(classifyMistake(deal({ type: "finesse", suit: "H" }, { strain: "S" }), t, play)).toContain("drew-trumps-too-soon");
  });

  it("tags not drawing trumps when a defender ruffs later", () => {
    const play = mistake({ seat: "S", cardPlayed: c("H", 4), betterCards: [c("S", 5)], trickNumber: 2, handRole: "declarer" });
    const t: Trick[] = [
      trick("W", [{ seat: "W", card: c("C", 2) }]),
      trick("S", [{ seat: "S", card: c("H", 4) }]),
      trick("S", [
        { seat: "S", card: c("D", 14) },
        { seat: "W", card: c("S", 2) }, // W ruffs the diamond with a trump
      ]),
    ];
    expect(classifyMistake(deal({ type: "finesse", suit: "H" }, { strain: "S" }), t, play)).toContain("didnt-draw-trumps");
  });

  it("tags not covering an honour", () => {
    const play = mistake({ seat: "W", cardPlayed: c("S", 4), betterCards: [c("S", 13)], handRole: "defender" });
    const t = [trick("N", [{ seat: "N", card: c("S", 12) }, { seat: "W", card: c("S", 4) }])];
    expect(classifyMistake(deal({ type: "finesse", suit: "H" }), t, play)).toContain("didnt-cover-an-honour");
  });

  it("tags a wrong defensive signal the deal names", () => {
    // Declarer W / dummy E, so N and S are the defenders and S is the signaller.
    const play = mistake({ seat: "S", cardPlayed: c("H", 2), betterCards: [c("H", 9)], handRole: "defender" });
    const dp: DecisionPoint = { type: "defensive_signal", suit: "H", leader: "N", signalSeat: "S", preferredRank: 9 };
    const t = [trick("E", [{ seat: "E", card: c("H", 5) }, { seat: "S", card: c("H", 2) }])];
    expect(classifyMistake(deal(dp, { declarer: "W" }, "E"), t, play)).toContain("wrong-or-missing-signal");
  });

  it("never emits more than two slugs", () => {
    const play = mistake({ seat: "S", cardPlayed: c("H", 2), betterCards: [c("H", 5)] });
    const t = [trick("S", [{ seat: "S", card: c("H", 2) }])];
    expect(classifyMistake(deal({ type: "finesse", suit: "S" }), t, play).length).toBeLessThanOrEqual(2);
  });

  it("publishes ~25 themes, each well-formed, and only emits auto ones", () => {
    expect(MISTAKE_THEME_SLUGS.length).toBeGreaterThanOrEqual(24);
    expect(MISTAKE_THEME_SLUGS.length).toBeLessThanOrEqual(26);
    for (const slug of MISTAKE_THEME_SLUGS) {
      const t = MISTAKE_THEMES[slug];
      expect(isKnownTheme(slug)).toBe(true);
      expect(t.label.length).toBeGreaterThan(0);
      expect(t.coaching.length).toBeGreaterThan(0);
      expect(["declarer", "defence"]).toContain(t.pillar);
      expect(["auto", "instructor"]).toContain(t.detection);
    }
    expect(AUTO_THEME_SLUGS.length).toBeGreaterThanOrEqual(12);
    expect(AUTO_THEME_SLUGS.every((s) => MISTAKE_THEMES[s].detection === "auto")).toBe(true);
    expect(MISTAKE_THEMES["finesse-wrong-card"].pillar).toBe("declarer");
    expect(MISTAKE_THEMES["second-hand-too-high"].pillar).toBe("defence");
  });
});

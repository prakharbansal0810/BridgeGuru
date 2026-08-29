import { describe, expect, it } from "vitest";
import { chooseAutomatedCard, chooseDefensivePlay } from "@/lib/server/bridge/defenseBot";
import type { PlayState } from "@/lib/server/bridge/playEngine";
import type { Card, Deal, DecisionPoint, Rank, Seat, Suit, TrickCard } from "@/lib/server/bridge/types";

const c = (suit: Suit, rank: Rank): Card => ({ suit, rank });

function deal(decisionPoint: DecisionPoint = { type: "finesse", suit: "S" }): Deal {
  return {
    hands: { N: [], E: [], S: [], W: [] },
    contract: { level: 3, strain: "NT", declarer: "S" },
    dummy: "N",
    openingLeader: "W",
    decisionPoint,
  };
}

function state(
  turn: Seat,
  remaining: Partial<Record<Seat, Card[]>>,
  currentTrick: TrickCard[] = [],
  tricks: PlayState["tricks"] = [],
): PlayState {
  return {
    remainingHands: { N: [], E: [], S: [], W: [], ...remaining },
    tricks,
    currentTrick,
    turn,
  };
}

describe("automated defender", () => {
  it("plays second hand low with no honour to spend", () => {
    const s = state("E", { E: [c("H", 9), c("H", 6), c("H", 3), c("S", 5)], N: [c("H", 8)] }, [{ seat: "N", card: c("H", 4) }]);
    const play = chooseDefensivePlay("E", deal(), s);
    expect(play.card).toEqual(c("H", 3));
    expect(play.rationale).toMatch(/second hand low/i);
  });

  it("goes up third hand high to drive out an honour when partner is not winning", () => {
    const s = state("W", { W: [c("H", 13), c("H", 7), c("H", 3)], N: [] }, [
      { seat: "E", card: c("H", 5) },
      { seat: "N", card: c("H", 11) },
    ]);
    const play = chooseDefensivePlay("W", deal(), s);
    expect(play.card).toEqual(c("H", 13));
    expect(play.rationale).toMatch(/third hand high/i);
  });

  it("wins fourth hand as cheaply as possible", () => {
    const s = state("W", { W: [c("H", 14), c("H", 13), c("H", 3)], N: [] }, [
      { seat: "N", card: c("H", 5) },
      { seat: "E", card: c("H", 2) },
      { seat: "S", card: c("H", 12) },
    ]);
    const play = chooseDefensivePlay("W", deal(), s);
    expect(play.card).toEqual(c("H", 13)); // the K, not the A — cheapest card that still beats the Q
    expect(play.rationale).toMatch(/cheaply/i);
  });

  it("discards a low discouraging card when void in the suit led (notrump)", () => {
    const s = state("E", { E: [c("S", 3), c("S", 2), c("D", 8), c("C", 2)], N: [] }, [{ seat: "N", card: c("H", 5) }]);
    const play = chooseDefensivePlay("E", deal(), s);
    expect(play.card).toEqual(c("S", 2));
    expect(play.rationale).toMatch(/discourag/i);
  });

  it("never voluntarily opens the learner's teaching-decision suit", () => {
    const s = state("E", { E: [c("C", 13), c("C", 12), c("C", 4), c("S", 7), c("S", 5), c("S", 3), c("H", 2)], N: [] });
    const play = chooseDefensivePlay("E", deal({ type: "finesse", suit: "C" }), s);
    expect(play.card.suit).not.toBe("C");
  });

  it("leads the top of a touching honour sequence", () => {
    const s = state("E", { E: [c("H", 13), c("H", 12), c("H", 11), c("H", 2), c("D", 3)], N: [] });
    const play = chooseDefensivePlay("E", deal({ type: "finesse", suit: "S" }), s);
    expect(play.card).toEqual(c("H", 13));
    expect(play.rationale).toMatch(/sequence/i);
  });

  it("leads through visible dummy strength toward declarer", () => {
    const s = state(
      "E",
      { E: [c("D", 8), c("D", 6), c("D", 4), c("S", 5), c("S", 3), c("H", 7), c("H", 2)], N: [c("H", 14), c("H", 12), c("H", 4)] },
      [],
    );
    const play = chooseDefensivePlay("E", deal({ type: "finesse", suit: "S" }), s);
    expect(play.card.suit).toBe("H"); // attack dummy's A-Q rather than lead a passive suit
    expect(play.rationale).toMatch(/through dummy/i);
  });

  it("is deterministic and its card-only entry point agrees", () => {
    const build = () =>
      state("E", { E: [c("H", 13), c("H", 12), c("H", 11), c("H", 2), c("D", 3)], N: [] });
    const a = chooseDefensivePlay("E", deal(), build());
    const b = chooseDefensivePlay("E", deal(), build());
    expect(a.card).toEqual(b.card);
    expect(chooseAutomatedCard("E", deal(), build())).toEqual(a.card);
  });

  it("always returns a non-empty rationale", () => {
    const s = state("E", { E: [c("H", 9), c("H", 6)], N: [] }, [{ seat: "N", card: c("H", 4) }]);
    expect(chooseDefensivePlay("E", deal(), s).rationale.length).toBeGreaterThan(0);
  });
});

import { describe, expect, it } from "vitest";
import { evaluateDecisionPoint } from "@/lib/server/bridge/decisionPoint";
import type { Card, Deal, Seat, Trick } from "@/lib/server/bridge/types";

const deal: Deal = {
  hands: { N: [], E: [], S: [], W: [] }, // unused by evaluateDecisionPoint itself
  contract: { level: 3, strain: "NT", declarer: "S" },
  dummy: "N",
  openingLeader: "W",
  decisionPoint: { type: "finesse", suit: "C" },
};

function trick(leader: Seat, cards: [Seat, Card][]): Trick {
  return { leader, cards: cards.map(([seat, card]) => ({ seat, card })), winner: leader };
}

const club = (rank: number): Card => ({ suit: "C", rank: rank as Card["rank"] });
const heart = (rank: number): Card => ({ suit: "H", rank: rank as Card["rank"] });

describe("evaluateDecisionPoint", () => {
  it("is pending before the decision suit has been led by anyone, mid-deal", () => {
    const tricks = [trick("W", [["W", heart(2)], ["N", heart(3)], ["E", heart(4)], ["S", heart(5)]])];
    expect(evaluateDecisionPoint(deal, tricks, false)).toBe("pending");
  });

  it("is not_reached if the deal completes without the suit ever being led by N/S", () => {
    const tricks = [trick("W", [["W", heart(2)], ["N", heart(3)], ["E", heart(4)], ["S", heart(5)]])];
    expect(evaluateDecisionPoint(deal, tricks, true)).toBe("not_reached");
  });

  it("is correct when North leads the suit and South plays the queen", () => {
    const tricks = [trick("N", [["N", club(2)], ["E", club(3)], ["S", club(12)], ["W", club(13)]])];
    expect(evaluateDecisionPoint(deal, tricks, false)).toBe("correct");
  });

  it("is incorrect when North leads the suit and South does not play the queen", () => {
    const tricks = [trick("N", [["N", club(2)], ["E", club(3)], ["S", club(4)], ["W", club(13)]])];
    expect(evaluateDecisionPoint(deal, tricks, false)).toBe("incorrect");
  });

  it("is incorrect the moment South leads the suit outright, regardless of rank", () => {
    const tricks = [trick("S", [["S", club(14)], ["W", club(2)], ["N", club(3)], ["E", club(4)]])];
    expect(evaluateDecisionPoint(deal, tricks, false)).toBe("incorrect");
  });

  it("skips a trick a defender was forced to lead in the suit — that's not declarer's side choosing the moment", () => {
    const forcedByDefender = trick("W", [["W", club(2)], ["N", club(3)], ["E", club(4)], ["S", club(5)]]);
    const thenNorthLeadsCorrectly = trick("N", [["N", club(6)], ["E", club(7)], ["S", club(12)], ["W", club(13)]]);
    expect(evaluateDecisionPoint(deal, [forcedByDefender, thenNorthLeadsCorrectly], false)).toBe("correct");
  });

  it("grades on the first N/S lead of the suit, not a later one", () => {
    const southLeadsFirst = trick("S", [["S", club(2)], ["W", club(3)], ["N", club(4)], ["E", club(5)]]);
    const thenNorthLeadsCorrectly = trick("N", [["N", club(6)], ["E", club(7)], ["S", club(12)], ["W", club(13)]]);
    // Already "incorrect" from South's own earlier lead — North's later,
    // textbook-correct lead doesn't get a second chance to overwrite it.
    expect(evaluateDecisionPoint(deal, [southLeadsFirst, thenNorthLeadsCorrectly], false)).toBe("incorrect");
  });

  it("recognises the specified learner hand following the opening suit",()=>{
    const following={...deal,decisionPoint:{type:"follow_suit" as const,suit:"H" as const,seat:"N" as const}};
    expect(evaluateDecisionPoint(following,[trick("W",[["W",heart(2)],["N",heart(7)],["E",heart(3)],["S",heart(14)]])])).toBe("correct");
  });

  it("grades declarer's first lead against the planned source of tricks",()=>{
    const planning={...deal,decisionPoint:{type:"establish_suit" as const,suit:"H" as const}};
    expect(evaluateDecisionPoint(planning,[trick("S",[["S",heart(2)],["W",heart(3)],["N",heart(4)],["E",heart(5)]])])).toBe("correct");
    expect(evaluateDecisionPoint(planning,[trick("S",[["S",club(2)],["W",club(3)],["N",club(4)],["E",club(5)]])])).toBe("incorrect");
  });

  it("grades both the defensive lead and the agreed signal",()=>{
    const signal={...deal,decisionPoint:{type:"defensive_signal" as const,suit:"C" as const,leader:"S" as const,signalSeat:"N" as const,preferredRank:9 as const}};
    expect(evaluateDecisionPoint(signal,[trick("S",[["S",club(14)],["W",club(2)],["N",club(9)],["E",club(3)]])])).toBe("correct");
    expect(evaluateDecisionPoint(signal,[trick("S",[["S",club(14)],["W",club(2)],["N",club(4)],["E",club(3)]])])).toBe("incorrect");
  });
});

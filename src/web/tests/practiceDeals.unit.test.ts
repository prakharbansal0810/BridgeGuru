import {describe,expect,it} from "vitest";
import {applyPlay,initPlayState} from "@/lib/server/bridge/playEngine";
import {chooseDefenseCard} from "@/lib/server/bridge/defenseBot";
import {evaluateDecisionPoint} from "@/lib/server/bridge/decisionPoint";
import {cardKey,SEATS} from "@/lib/server/bridge/types";
import {buildPracticeDeal,PRACTICE_DEALS} from "@/lib/server/content/practiceDeals";

describe("versioned practice deal catalogue",()=>{
  it("ships one deterministic reviewed deal for each first-wave play concept",()=>{
    expect(PRACTICE_DEALS.map(deal=>deal.versionId)).toEqual(["follow-suit-basic-v1","declarer-plan-winners-v1","finesse-basic-v1","defensive-signal-basic-v1"]);
    expect(new Set(PRACTICE_DEALS.map(deal=>deal.conceptVersionId)).size).toBe(4);
    for(const summary of PRACTICE_DEALS){
      const first=buildPracticeDeal(summary.versionId);const second=buildPracticeDeal(summary.versionId);
      expect(first).toEqual(second);expect(first).toBeDefined();
      const cards=SEATS.flatMap(seat=>first!.hands[seat]);
      expect(cards).toHaveLength(52);expect(new Set(cards.map(cardKey)).size).toBe(52);
      for(const seat of SEATS)expect(first!.hands[seat]).toHaveLength(13);
    }
  });

  it("makes the guided defence decision reachable while North and South remain learner-controlled",()=>{
    const deal=buildPracticeDeal("defensive-signal-basic-v1")!;
    const state=initPlayState(deal);
    applyPlay(state,deal,"S",{suit:"S",rank:14});
    applyPlay(state,deal,"W",chooseDefenseCard("W",deal,state));
    applyPlay(state,deal,"N",{suit:"S",rank:9});
    applyPlay(state,deal,"E",chooseDefenseCard("E",deal,state));
    expect(state.tricks).toHaveLength(1);
    expect(evaluateDecisionPoint(deal,state.tricks)).toBe("correct");
  });
});

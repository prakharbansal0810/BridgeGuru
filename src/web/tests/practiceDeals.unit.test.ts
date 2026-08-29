import {describe,expect,it} from "vitest";
import {applyPlay,initPlayState,isHandComplete,legalMoves,type PlayState} from "@/lib/server/bridge/playEngine";
import {chooseDefenseCard} from "@/lib/server/bridge/defenseBot";
import {evaluateDecisionPoint} from "@/lib/server/bridge/decisionPoint";
import {cardKey,SEATS,type Card,type Deal,type Seat} from "@/lib/server/bridge/types";
import {buildPracticeDeal,PRACTICE_DEALS} from "@/lib/server/content/practiceDeals";

/** Plays a deal to the last trick, letting E/W auto-play and asking `choose` for every North/South card. */
function driveDeal(deal: Deal, choose: (seat: "N" | "S", state: PlayState, legal: Card[]) => Card): PlayState {
  const state = initPlayState(deal);
  let guard = 0;
  while (!isHandComplete(state) && guard++ < 60) {
    const seat = state.turn as Seat;
    if (seat === "E" || seat === "W") { applyPlay(state, deal, seat, chooseDefenseCard(seat, deal, state)); continue; }
    const legal = legalMoves(state.remainingHands[seat], state.currentTrick);
    applyPlay(state, deal, seat, choose(seat, state, legal));
  }
  return state;
}

describe("versioned practice deal catalogue",()=>{
  it("ships deterministic, well-formed reviewed deals grouped into skill ladders",()=>{
    expect(PRACTICE_DEALS.map(deal=>deal.versionId)).toEqual([
      "follow-suit-basic-v1","declarer-plan-winners-v1","finesse-basic-v1","finesse-repeat-v1",
      "defensive-signal-basic-v1","opening-lead-sequence-v1","count-winners-notrump-v1",
    ]);
    expect(new Set(PRACTICE_DEALS.map(deal=>deal.conceptVersionId)).size).toBe(6);
    // every ladder is 1-indexed and contiguous
    const byLadder=new Map<string,number[]>();
    for(const d of PRACTICE_DEALS){
      expect(d.ladder).toBeTruthy();expect(d.rung).toBeGreaterThanOrEqual(1);
      byLadder.set(d.ladder!,[...(byLadder.get(d.ladder!)??[]),d.rung!]);
    }
    for(const rungs of byLadder.values())expect(rungs.sort((a,b)=>a-b)).toEqual(rungs.map((_,i)=>i+1));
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

  it("grades the reviewed opening lead (top of the K‑Q‑J sequence)",()=>{
    const deal=buildPracticeDeal("opening-lead-sequence-v1")!;
    // South, the guided opening leader, leads the ♠K.
    const correct=driveDeal(deal,(seat,state,legal)=>{
      if(seat==="S"&&state.tricks.length===0&&!state.currentTrick.length) return {suit:"S",rank:13};
      return legal[0];
    });
    expect(isHandComplete(correct)).toBe(true);
    expect(evaluateDecisionPoint(deal,correct.tricks,true)).toBe("correct");
    // Leading the jack from the same sequence is graded wrong.
    const wrong=driveDeal(deal,(seat,state,legal)=>{
      if(seat==="S"&&state.tricks.length===0&&!state.currentTrick.length) return {suit:"S",rank:11};
      return legal[0];
    });
    expect(evaluateDecisionPoint(deal,wrong.tricks,true)).toBe("incorrect");
  });

  it("lets the learner reach and take the repeated finesse",()=>{
    const deal=buildPracticeDeal("finesse-repeat-v1")!;
    const state=driveDeal(deal,(seat,st,legal)=>{
      // In dummy on lead: lead a low heart toward the South tenace.
      if(seat==="N"&&!st.currentTrick.length){
        const lowHeart=legal.filter(c=>c.suit==="H").sort((a,b)=>a.rank-b.rank)[0];
        if(lowHeart) return lowHeart;
        // otherwise cross to dummy with the ♠2 if it is still there
        const toDummy=legal.find(c=>c.suit==="S"&&c.rank===2);
        return toDummy??legal[0];
      }
      // South on lead: cross to dummy's ♠A with the ♠2.
      if(seat==="S"&&!st.currentTrick.length){
        const cross=legal.find(c=>c.suit==="S"&&c.rank===2);
        return cross??legal[0];
      }
      // Following North's heart lead from South: play the queen (then the ten).
      if(seat==="S"&&st.currentTrick[0]?.card.suit==="H"&&st.currentTrick[0].seat==="N"){
        const q=legal.find(c=>c.suit==="H"&&c.rank===12)??legal.find(c=>c.suit==="H"&&c.rank===10);
        if(q) return q;
      }
      return legal[0];
    });
    expect(isHandComplete(state)).toBe(true);
    expect(evaluateDecisionPoint(deal,state.tricks,true)).toBe("correct");
  });

  it("grades the establish decision on the counting deal",()=>{
    const deal=buildPracticeDeal("count-winners-notrump-v1")!;
    const state=driveDeal(deal,(seat,st,legal)=>{
      // Whenever declarer's side is on lead, start the club suit.
      if(!st.currentTrick.length){
        const club=legal.filter(c=>c.suit==="C").sort((a,b)=>a.rank-b.rank)[0];
        if(club) return club;
      }
      return legal[0];
    });
    expect(isHandComplete(state)).toBe(true);
    expect(evaluateDecisionPoint(deal,state.tricks,true)).toBe("correct");
  });
});

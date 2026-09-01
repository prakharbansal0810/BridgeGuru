import "server-only";

import {
  buildBothSidesFinesseDeclareDeal,
  buildBothSidesFinesseDefendDeal,
  buildCountWinnersPracticeDeal,
  buildDeclarerPlanningPracticeDeal,
  buildDefensiveSignalPracticeDeal,
  buildFinessePracticeDeal,
  buildFollowingSuitPracticeDeal,
  buildOpeningLeadSequencePracticeDeal,
  buildRepeatedFinessePracticeDeal,
} from "../bridge/dealBuilder";
import type { Deal } from "../bridge/types";
import type { PracticeJourneySummary } from "./practiceJourneys";

export interface PracticeDealSummary {
  versionId: string;
  conceptVersionId: string;
  title: string;
  objective: string;
  contractLabel: string;
  defaultInstruction: string;
  /** Deals sharing a `ladder` are an escalating progression on one skill; `rung` is 1-based. */
  ladder?: string;
  rung?: number;
  /** Both Sides drill: the versionId of the same deal played from the other partnership's seats. */
  bothSidesOf?: string;
  journey?: PracticeJourneySummary;
}

export const PRACTICE_DEALS: readonly PracticeDealSummary[] = [
  {versionId:"follow-suit-basic-v1",conceptVersionId:"tricks-following-v1",title:"Follow the suit led",objective:"Recognise the legal cards after a heart opening lead.",contractLabel:"1NT by South",defaultInstruction:"Before playing from dummy, identify the suit led and notice which cards the rules allow you to choose.",ladder:"following-suit",rung:1},
  {versionId:"declarer-plan-winners-v1",conceptVersionId:"declarer-plan-v1",title:"Develop the diamond winners",objective:"Form a 3NT plan and start establishing the long diamond suit.",contractLabel:"3NT by South",defaultInstruction:"Count immediate winners before playing, then preserve access to the long diamonds and lead the suit you need to establish.",ladder:"declarer-planning",rung:1},
  {versionId:"finesse-basic-v1",conceptVersionId:"finesse-v1",title:"Lead toward the queen",objective:"Recognise and preserve a simple finesse in a 3NT deal.",contractLabel:"3NT by South",defaultInstruction:"Before choosing a card, identify which opponent must hold the missing king and lead toward the queen without cashing the ace first.",ladder:"finesse",rung:1},
  {versionId:"finesse-repeat-v1",conceptVersionId:"finesse-v1",title:"Repeat the finesse",objective:"Take a finesse that must be repeated, counting the entries to do it twice.",contractLabel:"3NT by South",defaultInstruction:"You hold A‑Q‑T opposite three small. Plan both leads toward your hand before you touch the suit — you need to be in dummy twice.",ladder:"finesse",rung:2},
  {versionId:"defensive-signal-basic-v1",conceptVersionId:"defence-signals-v1",title:"Lead and encourage as a partnership",objective:"Choose an opening lead and an attitude signal while controlling both defenders.",contractLabel:"3NT by East",defaultInstruction:"You control South and North as a guided defensive partnership. Lead the spade ace, study dummy, then use the reviewed high-card signal to encourage spades.",ladder:"defence-signals",rung:1},
  {versionId:"opening-lead-sequence-v1",conceptVersionId:"opening-leads-v1",title:"Lead the top of a sequence",objective:"Make the reviewed opening lead from a touching honour sequence.",contractLabel:"3NT by East",defaultInstruction:"You are on lead against 3NT holding K‑Q‑J of spades. Lead the top of the sequence — the reasons transfer to every future hand.",ladder:"opening-leads",rung:1},
  {versionId:"count-winners-notrump-v1",conceptVersionId:"count-winners-losers-v1",title:"Count seven, find nine",objective:"Count immediate winners in 3NT, then start the suit that produces the extra tricks.",contractLabel:"3NT by South",defaultInstruction:"Count your certain tricks before playing to trick one. You have seven; the club suit gives two more once the missing honours are gone — lead it first.",ladder:"counting",rung:1},
  {versionId:"both-sides-finesse-declare-v1",conceptVersionId:"finesse-v1",title:"Both sides — you declare",objective:"Play the hand as declarer and take the heart finesse.",contractLabel:"3NT by South",defaultInstruction:"You are South in 3NT. Plan the play, then lead toward your A‑Q of hearts at the right moment. You will defend this exact deal next.",ladder:"both-sides",rung:1,bothSidesOf:"both-sides-finesse-defend-v1"},
  {versionId:"both-sides-finesse-defend-v1",conceptVersionId:"opening-leads-v1",title:"Both sides — you defend",objective:"Defend the same deal from the other partnership's seats, starting with the opening lead.",contractLabel:"3NT by West",defaultInstruction:"Same 52 cards, other side of the table. You are on lead against 3NT — choose the reviewed opening lead, then defend against the finesse you just took.",ladder:"both-sides",rung:2,bothSidesOf:"both-sides-finesse-declare-v1"},
];

const BUILDERS: Record<string, () => Deal> = {
  "follow-suit-basic-v1": buildFollowingSuitPracticeDeal,
  "declarer-plan-winners-v1": buildDeclarerPlanningPracticeDeal,
  "finesse-basic-v1": buildFinessePracticeDeal,
  "finesse-repeat-v1": buildRepeatedFinessePracticeDeal,
  "defensive-signal-basic-v1": buildDefensiveSignalPracticeDeal,
  "opening-lead-sequence-v1": buildOpeningLeadSequencePracticeDeal,
  "count-winners-notrump-v1": buildCountWinnersPracticeDeal,
  "both-sides-finesse-declare-v1": buildBothSidesFinesseDeclareDeal,
  "both-sides-finesse-defend-v1": buildBothSidesFinesseDefendDeal,
};

/** The paired Both Sides deal (the same 52 cards from the other side), if any. */
export function bothSidesPartner(versionId: string): PracticeDealSummary | undefined {
  const self = practiceDealByVersion(versionId);
  return self?.bothSidesOf ? practiceDealByVersion(self.bothSidesOf) : undefined;
}

export function practiceDealByVersion(versionId: string): PracticeDealSummary | undefined {
  return PRACTICE_DEALS.find((deal) => deal.versionId === versionId);
}

export function buildPracticeDeal(versionId: string): Deal | undefined {
  return BUILDERS[versionId]?.();
}

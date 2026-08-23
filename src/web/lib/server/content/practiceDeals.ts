import "server-only";

import { buildDeclarerPlanningPracticeDeal, buildDefensiveSignalPracticeDeal, buildFinessePracticeDeal, buildFollowingSuitPracticeDeal } from "../bridge/dealBuilder";
import type { Deal } from "../bridge/types";
import type { PracticeJourneySummary } from "./practiceJourneys";

export interface PracticeDealSummary {
  versionId: string;
  conceptVersionId: string;
  title: string;
  objective: string;
  contractLabel: string;
  defaultInstruction: string;
  journey?: PracticeJourneySummary;
}

export const PRACTICE_DEALS: readonly PracticeDealSummary[] = [
  {versionId:"follow-suit-basic-v1",conceptVersionId:"tricks-following-v1",title:"Follow the suit led",objective:"Recognise the legal cards after a heart opening lead.",contractLabel:"1NT by South",defaultInstruction:"Before playing from dummy, identify the suit led and notice which cards the rules allow you to choose."},
  {versionId:"declarer-plan-winners-v1",conceptVersionId:"declarer-plan-v1",title:"Develop the diamond winners",objective:"Form a 3NT plan and start establishing the long diamond suit.",contractLabel:"3NT by South",defaultInstruction:"Count immediate winners before playing, then preserve access to the long diamonds and lead the suit you need to establish."},
  {versionId:"finesse-basic-v1",conceptVersionId:"finesse-v1",title:"Lead toward the queen",objective:"Recognise and preserve a simple finesse in a 3NT deal.",contractLabel:"3NT by South",defaultInstruction:"Before choosing a card, identify which opponent must hold the missing king and lead toward the queen without cashing the ace first."},
  {versionId:"defensive-signal-basic-v1",conceptVersionId:"defence-signals-v1",title:"Lead and encourage as a partnership",objective:"Choose an opening lead and an attitude signal while controlling both defenders.",contractLabel:"3NT by East",defaultInstruction:"You control South and North as a guided defensive partnership. Lead the spade ace, study dummy, then use the reviewed high-card signal to encourage spades."},
];

export function practiceDealByVersion(versionId: string): PracticeDealSummary | undefined {
  return PRACTICE_DEALS.find((deal) => deal.versionId === versionId);
}

export function buildPracticeDeal(versionId: string): Deal | undefined {
  const builders:Record<string,()=>Deal>={
    "follow-suit-basic-v1":buildFollowingSuitPracticeDeal,
    "declarer-plan-winners-v1":buildDeclarerPlanningPracticeDeal,
    "finesse-basic-v1":buildFinessePracticeDeal,
    "defensive-signal-basic-v1":buildDefensiveSignalPracticeDeal,
  };
  return builders[versionId]?.();
}

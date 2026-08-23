import "server-only";

import { applyCall, finalContract, isAuctionComplete, type AuctionCall, type AuctionContract, type AuctionState } from "../bridge/auction";
import type { Deal } from "../bridge/types";
import { biddingItemByVersion } from "../bidding/items";
import { buildPracticeDeal, practiceDealByVersion } from "./practiceDeals";

export interface PracticeJourneySummary {
  versionId: string;
  title: string;
  objective: string;
  biddingItemVersionId: string;
  biddingConceptVersionId: string;
  dealVersionId: string;
  dealConceptVersionId: string;
  transitionInstruction: string;
}

export const PRACTICE_JOURNEYS: readonly PracticeJourneySummary[] = [
  {
    versionId: "accept-game-and-plan-v1",
    title: "Accept game, then make the plan",
    objective: "Connect a notrump auction decision to declarer's plan in the resulting game contract.",
    biddingItemVersionId: "balanced-rebid-game-v1",
    biddingConceptVersionId: "auction-contract-v1",
    dealVersionId: "declarer-plan-winners-v1",
    dealConceptVersionId: "declarer-plan-v1",
    transitionInstruction: "Compare the contract reached by your call with the reviewed 3NT continuation, then plan the play before touching dummy.",
  },
] as const;

export function practiceJourneyByVersion(versionId: string): PracticeJourneySummary | undefined {
  return PRACTICE_JOURNEYS.find((journey) => journey.versionId === versionId);
}

export function practiceJourneyForDeal(dealVersionId: string): PracticeJourneySummary | undefined {
  return PRACTICE_JOURNEYS.find((journey) => journey.dealVersionId === dealVersionId);
}

export function completeReviewedAuction(state: AuctionState, learnerCall: AuctionCall): AuctionState {
  let completed = applyCall(state, learnerCall);
  while (!isAuctionComplete(completed)) completed = applyCall(completed, { type: "pass" });
  return completed;
}

export function contractLabel(contract: AuctionContract | Deal["contract"] | null): string {
  if (!contract) return "Passed out";
  const suffix = "redoubled" in contract && contract.redoubled ? "XX" : "doubled" in contract && contract.doubled ? "X" : "";
  return `${contract.level}${contract.strain}${suffix} by ${contract.declarer}`;
}

export function journeyContractComparison(journeyVersionId: string, learnerCall: AuctionCall) {
  const journey = practiceJourneyByVersion(journeyVersionId);
  if (!journey) throw new Error(`Unknown practice journey ${journeyVersionId}`);
  const item = biddingItemByVersion(journey.biddingItemVersionId);
  const deal = buildPracticeDeal(journey.dealVersionId);
  if (!item || !deal) throw new Error(`Incomplete practice journey ${journey.versionId}`);
  const selectedContract = finalContract(completeReviewedAuction(item.auction, learnerCall));
  return {
    selectedContract,
    selectedContractLabel: contractLabel(selectedContract),
    reviewedContract: deal.contract,
    reviewedContractLabel: contractLabel(deal.contract),
    contractsMatch: !!selectedContract
      && selectedContract.level === deal.contract.level
      && selectedContract.strain === deal.contract.strain
      && selectedContract.declarer === deal.contract.declarer,
  };
}

export function validatePracticeJourney(journey: PracticeJourneySummary): void {
  const item = biddingItemByVersion(journey.biddingItemVersionId);
  const dealSummary = practiceDealByVersion(journey.dealVersionId);
  if (!item || !dealSummary || item.conceptVersionId !== journey.biddingConceptVersionId || dealSummary.conceptVersionId !== journey.dealConceptVersionId) {
    throw new Error(`Practice journey ${journey.versionId} references unavailable reviewed content`);
  }
  const comparison = journeyContractComparison(journey.versionId, item.preferredCall);
  if (!comparison.contractsMatch) throw new Error(`Practice journey ${journey.versionId} does not connect its preferred auction to its deal contract`);
}

PRACTICE_JOURNEYS.forEach(validatePracticeJourney);

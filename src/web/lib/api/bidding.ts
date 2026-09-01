import { del, get, post } from "./client";
import type {
  AuctionCall, AuctionDrillList, AuctionDrillRunResult,
  BiddingEvaluation, BiddingPracticeResponse,
} from "./types";

export const biddingApi = {
  biddingPractice: () => get<BiddingPracticeResponse>("/bidding-practice"),
  submitBiddingCall: (itemVersionId: string, call: AuctionCall) => post<BiddingEvaluation>("/bidding-practice", { itemVersionId, call }),
  undoBiddingAttempt: (attemptId: string) => del<{ undone: boolean }>(`/bidding-practice/attempts/${attemptId}`),
  auctionDrills: () => get<AuctionDrillList>("/bidding-practice/auction"),
  runAuctionDrill: (drillVersionId: string, learnerCalls: AuctionCall[]) =>
    post<AuctionDrillRunResult>("/bidding-practice/auction", { drillVersionId, learnerCalls }),
};

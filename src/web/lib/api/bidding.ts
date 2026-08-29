import { get, post } from "./client";
import type {
  AuctionCall, AuctionDrillList, AuctionDrillRunResult,
  BiddingEvaluation, BiddingPracticeResponse,
} from "./types";

export const biddingApi = {
  biddingPractice: () => get<BiddingPracticeResponse>("/bidding-practice"),
  submitBiddingCall: (itemVersionId: string, call: AuctionCall) => post<BiddingEvaluation>("/bidding-practice", { itemVersionId, call }),
  auctionDrills: () => get<AuctionDrillList>("/bidding-practice/auction"),
  runAuctionDrill: (drillVersionId: string, learnerCalls: AuctionCall[]) =>
    post<AuctionDrillRunResult>("/bidding-practice/auction", { drillVersionId, learnerCalls }),
};

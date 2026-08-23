import { get, post } from "./client";
import type { AuctionCall, BiddingEvaluation, BiddingPracticeResponse } from "./types";

export const biddingApi = {
  biddingPractice: () => get<BiddingPracticeResponse>("/bidding-practice"),
  submitBiddingCall: (itemVersionId: string, call: AuctionCall) => post<BiddingEvaluation>("/bidding-practice", { itemVersionId, call }),
};

import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { callKey, currentBidder, isLegalCall, legalCalls, type AuctionCall } from "../bridge/auction";
import { biddingItemByVersion, PILOT_BIDDING_SYSTEM, REVIEWED_BIDDING_ITEMS } from "./items";

function publicItem(item: typeof REVIEWED_BIDDING_ITEMS[number]) {
  const { preferredCall, acceptableCalls, explanation, misconception, explanationVersionId, ...visible } = item;
  void preferredCall; void acceptableCalls; void explanation; void misconception; void explanationVersionId;
  return { ...visible, legalCallKeys: legalCalls(item.auction).map(callKey) };
}

export function getPublicBiddingItem(itemVersionId: string) {
  const item = biddingItemByVersion(itemVersionId);
  if (!item) throw new HttpError(404, "Reviewed bidding item not found");
  return publicItem(item);
}

export function listBiddingPracticeItems() {
  return { system: PILOT_BIDDING_SYSTEM, items: REVIEWED_BIDDING_ITEMS.map(publicItem) };
}

export function gradeBiddingCall(itemVersionId: string, selectedCall: AuctionCall) {
  const item = biddingItemByVersion(itemVersionId);
  if (!item) throw new HttpError(404, "Reviewed bidding item not found");
  if (currentBidder(item.auction) !== item.learnerSeat) throw new Error(`Invalid reviewed item ${item.versionId}: learner is not the current bidder`);
  if (!isLegalCall(item.auction, selectedCall)) throw new HttpError(400, "That call is not legal in this auction");

  const selectedKey = callKey(selectedCall);
  const preferredKey = callKey(item.preferredCall);
  const acceptableKeys = new Set(item.acceptableCalls.map(callKey));
  const result = selectedKey === preferredKey ? "preferred" : acceptableKeys.has(selectedKey) ? "acceptable" : "review";
  const feedback = result === "preferred"
    ? item.explanation
    : result === "acceptable"
      ? `${item.explanation} Your call is also accepted under the stated teaching alternative.`
      : `${item.explanation} Review point: ${item.misconception}`;

  return { item, result, feedback };
}

export async function evaluateBiddingCall(learnerId: string, itemVersionId: string, selectedCall: AuctionCall, context: "practice" | "placement" | "lesson" = "practice", practiceAssignmentId?:string) {
  const { item, result, feedback } = gradeBiddingCall(itemVersionId, selectedCall);

  const attempt = await prisma.biddingAttempt.create({ data: {
    learnerId, itemVersionId: item.versionId, systemVersionId: PILOT_BIDDING_SYSTEM.versionId, context,practiceAssignmentId,
    auction: item.auction as unknown as Prisma.InputJsonValue,
    hand: item.hand as unknown as Prisma.InputJsonValue,
    selectedCall: selectedCall as unknown as Prisma.InputJsonValue,
    result, explanationVersionId: item.explanationVersionId,
  }});
  return { attemptId: attempt.id, result, preferredCall: item.preferredCall, feedback, misconception: item.misconception, systemVersionId: PILOT_BIDDING_SYSTEM.versionId };
}

export async function listBiddingAttempts(learnerId: string) {
  return prisma.biddingAttempt.findMany({ where: { learnerId }, select: { id:true,itemVersionId:true,systemVersionId:true,context:true,selectedCall:true,result:true,createdAt:true }, orderBy:{createdAt:"desc"}, take:100 });
}

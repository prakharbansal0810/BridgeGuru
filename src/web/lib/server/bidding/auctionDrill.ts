import "server-only";
import { HttpError } from "../http";
import type { Seat } from "../bridge/types";
import {
  type AuctionCall, type AuctionState,
  applyCall, callKey, currentBidder, finalContract, isAuctionComplete, isLegalCall, legalCalls,
} from "../bridge/auction";
import { chooseBotCall } from "../bridge/biddingBot";
import { AUCTION_DRILLS, auctionDrillByVersion, type AuctionDrill } from "./auctionDrills";
import { PILOT_BIDDING_SYSTEM } from "./items";

type LearnerReview = { call: string; systemCall: string; result: "preferred" | "acceptable" | "review"; note: string }[];

export interface AuctionDrillRun {
  drillVersionId: string;
  status: "complete" | "in_progress";
  dealer: Seat;
  learnerSeat: Seat;
  learnerHand: AuctionDrill["hands"][Seat];
  system: typeof PILOT_BIDDING_SYSTEM;
  auction: { seat: string; call: string }[];
  turn: Seat | null;
  legalCallKeys: string[];
  callsPlayed: number;
  waitingForLearner: boolean;
  contract?: { level: number; strain: string; declarer: string } | null;
  contractLabel?: string;
  par?: AuctionDrill["par"] & { label: string; reached: boolean; explanation: string };
  botCalls?: { seat: string; call: string; rationale: string }[];
  learnerReview?: LearnerReview;
  hands?: AuctionDrill["hands"];
}

const strainSymbol: Record<string, string> = { C: "♣", D: "♦", H: "♥", S: "♠", NT: "NT" };
const callLabel = (call: AuctionCall): string =>
  call.type === "pass" ? "Pass" : call.type === "double" ? "X" : call.type === "redouble" ? "XX" : `${call.level}${strainSymbol[call.strain]}`;

function contractLabel(contract: { level: number; strain: string; declarer: string } | null): string {
  return contract ? `${contract.level}${strainSymbol[contract.strain]} by ${contract.declarer}` : "Passed out";
}

/** Run one drill's auction: the learner's `calls` fill their seat, the bot fills the rest. */
function play(drill: AuctionDrill, learnerCalls: AuctionCall[]): {
  state: AuctionState;
  botLog: { seat: string; call: string; rationale: string }[];
  consumed: number;
  stoppedForLearner: boolean;
} {
  let state: AuctionState = { dealer: drill.dealer, vulnerability: "none", calls: [] };
  const botLog: { seat: string; call: string; rationale: string }[] = [];
  let consumed = 0;
  let stoppedForLearner = false;

  while (!isAuctionComplete(state)) {
    const seat = currentBidder(state);
    if (seat === drill.learnerSeat) {
      if (consumed >= learnerCalls.length) { stoppedForLearner = true; break; }
      const call = learnerCalls[consumed++];
      if (!isLegalCall(state, call)) throw new HttpError(400, `${callLabel(call)} is not a legal call here`);
      state = applyCall(state, call);
    } else {
      const chosen = chooseBotCall(drill.hands[seat], state);
      const call = isLegalCall(state, chosen.call) ? chosen.call : { type: "pass" as const };
      botLog.push({ seat, call: callLabel(call), rationale: isLegalCall(state, chosen.call) ? chosen.rationale : "no clear call available — pass" });
      state = applyCall(state, call);
    }
  }
  return { state, botLog, consumed, stoppedForLearner };
}

/** Grade each learner call against what the pilot system (the bot) would do from that exact position. */
function reviewLearnerCalls(drill: AuctionDrill, learnerCalls: AuctionCall[]) {
  const review: { call: string; systemCall: string; result: "preferred" | "acceptable" | "review"; note: string }[] = [];
  let state: AuctionState = { dealer: drill.dealer, vulnerability: "none", calls: [] };
  let index = 0;
  while (!isAuctionComplete(state) && index < learnerCalls.length) {
    const seat = currentBidder(state);
    if (seat === drill.learnerSeat) {
      const learnerCall = learnerCalls[index++];
      const system = chooseBotCall(drill.hands[drill.learnerSeat], state);
      const same = callKey(learnerCall) === callKey(system.call);
      // "acceptable" = same strain, adjacent level (a raise vs a jump, an invite vs a signoff)
      const sameStrainClose = learnerCall.type === "bid" && system.call.type === "bid" &&
        learnerCall.strain === system.call.strain && Math.abs(learnerCall.level - system.call.level) <= 1;
      review.push({
        call: callLabel(learnerCall),
        systemCall: callLabel(system.call),
        result: same ? "preferred" : sameStrainClose ? "acceptable" : "review",
        note: system.rationale,
      });
      state = applyCall(state, learnerCall);
    } else {
      const chosen = chooseBotCall(drill.hands[seat], state);
      state = applyCall(state, isLegalCall(state, chosen.call) ? chosen.call : { type: "pass" });
    }
  }
  return review;
}

export function listAuctionDrills() {
  return {
    system: PILOT_BIDDING_SYSTEM,
    drills: AUCTION_DRILLS.map((drill) => ({
      versionId: drill.versionId, conceptVersionId: drill.conceptVersionId,
      title: drill.title, objective: drill.objective,
      dealer: drill.dealer, learnerSeat: drill.learnerSeat,
    })),
  };
}

export function runAuctionDrill(drillVersionId: string, learnerCalls: AuctionCall[]): AuctionDrillRun {
  const drill = auctionDrillByVersion(drillVersionId);
  if (!drill) throw new HttpError(404, "Auction drill not found");

  const { state, botLog, stoppedForLearner } = play(drill, learnerCalls);
  const complete = isAuctionComplete(state);

  const base = {
    drillVersionId, status: complete ? ("complete" as const) : ("in_progress" as const),
    dealer: drill.dealer, learnerSeat: drill.learnerSeat,
    learnerHand: drill.hands[drill.learnerSeat],
    system: PILOT_BIDDING_SYSTEM,
    auction: state.calls.map((entry) => ({ seat: entry.seat, call: callLabel(entry.call) })),
    turn: complete ? null : currentBidder(state),
    legalCallKeys: complete ? [] : legalCalls(state).map(callKey),
    callsPlayed: learnerCalls.length,
    waitingForLearner: stoppedForLearner,
  };
  if (!complete) return base;

  const contract = finalContract(state);
  const par = drill.par;
  const reached = !!contract && contract.level === par.level && contract.strain === par.strain && contract.declarer === par.declarer;
  return {
    ...base,
    contract: contract ? { level: contract.level, strain: contract.strain, declarer: contract.declarer } : null,
    contractLabel: contractLabel(contract),
    par: { ...par, label: contractLabel(par), reached, explanation: drill.parExplanation },
    botCalls: botLog,
    learnerReview: reviewLearnerCalls(drill, learnerCalls),
    hands: drill.hands,
  };
}

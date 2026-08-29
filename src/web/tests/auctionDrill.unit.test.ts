import { describe, expect, it } from "vitest";
import { chooseBotCall, handHcp } from "@/lib/server/bridge/biddingBot";
import type { AuctionCall, AuctionState } from "@/lib/server/bridge/auction";
import { AUCTION_DRILLS } from "@/lib/server/bidding/auctionDrills";
import { runAuctionDrill } from "@/lib/server/bidding/auctionDrill";
import type { Seat } from "@/lib/server/bridge/types";
import type { HandHolding } from "@/lib/server/bidding/items";

const bid = (level: 1|2|3|4|5|6|7, strain: "C"|"D"|"H"|"S"|"NT"): AuctionCall => ({ type: "bid", level, strain });
const PASS: AuctionCall = { type: "pass" };
const hh = (s: string, h: string, d: string, c: string): HandHolding => ({ S: s, H: h, D: d, C: c });
const state = (dealer: Seat, calls: { seat: Seat; call: AuctionCall }[] = []): AuctionState => ({ dealer, vulnerability: "none", calls });

describe("bidding bot — pilot natural system", () => {
  it("counts high-card points", () => {
    expect(handHcp(hh("AKJ74", "Q83", "K72", "94"))).toBe(13);
  });

  it("opens 1NT with 15-17 balanced and no five-card major", () => {
    expect(chooseBotCall(hh("KQ5", "A83", "KJ92", "Q84"), state("N")).call).toEqual(bid(1, "NT"));
  });
  it("opens the five-card major, and passes sub-opening hands", () => {
    expect(chooseBotCall(hh("AKQ74", "K5", "AQ2", "J93"), state("N")).call).toEqual(bid(1, "S"));
    expect(chooseBotCall(hh("Q874", "J83", "K72", "964"), state("N")).call).toEqual(PASS);
  });
  it("raises partner's major with a fit and responding values", () => {
    const s = state("N", [{ seat: "N", call: bid(1, "S") }, { seat: "E", call: PASS }]);
    expect(chooseBotCall(hh("J862", "Q73", "K5", "Q842"), s).call).toEqual(bid(2, "S"));
  });
  it("answers Stayman with a major or 2♦", () => {
    const s = state("N", [
      { seat: "N", call: bid(1, "NT") }, { seat: "E", call: PASS },
      { seat: "S", call: bid(2, "C") }, { seat: "W", call: PASS },
    ]);
    expect(chooseBotCall(hh("KQ5", "A83", "KJ92", "Q84"), s).call).toEqual(bid(2, "D")); // no 4-card major
  });
  it("makes a takeout double of a 1-level opening with the right shape", () => {
    const s = state("E", [{ seat: "E", call: bid(1, "H") }]);
    const call = chooseBotCall(hh("AQ84", "3", "KJ72", "Q985"), s).call;
    expect(call).toEqual({ type: "double" });
  });
  it("overcalls a strong five-card suit", () => {
    const s = state("E", [{ seat: "E", call: bid(1, "D") }]);
    expect(chooseBotCall(hh("KQJ842", "K73", "92", "75"), s).call).toEqual(bid(1, "S"));
  });
});

describe("auction drills", () => {
  const parLine: Record<string, AuctionCall[]> = {
    "open-and-raise-v1": [bid(1, "S"), bid(4, "S")],
    "respond-with-stayman-v1": [bid(2, "C"), bid(3, "NT")],
    "overcall-and-raise-v1": [bid(1, "S"), PASS],
  };

  it("each drill's par line actually reaches its par contract", () => {
    for (const drill of AUCTION_DRILLS) {
      const line = parLine[drill.versionId];
      expect(line, `no par line scripted for ${drill.versionId}`).toBeTruthy();
      const result = runAuctionDrill(drill.versionId, line);
      expect(result.status, drill.versionId).toBe("complete");
      expect(result.contractLabel, drill.versionId).toBe(result.par!.label);
      expect(result.par!.reached, drill.versionId).toBe(true);
      // every learner call on the par line is graded "preferred"
      expect(result.learnerReview!.every((r) => r.result === "preferred"), drill.versionId).toBe(true);
      // the bot annotated every call it made
      expect(result.botCalls!.every((b) => b.rationale.length > 0)).toBe(true);
    }
  });

  it("returns an in-progress auction while the learner still has calls to make", () => {
    const mid = runAuctionDrill("respond-with-stayman-v1", [bid(2, "C")]);
    expect(mid.status).toBe("in_progress");
    expect(mid.waitingForLearner).toBe(true);
    expect(mid.turn).toBe("S");
    expect(mid.legalCallKeys.length).toBeGreaterThan(0);
    expect(mid).not.toHaveProperty("par");
  });

  it("flags a call the pilot system would not make", () => {
    // On the Stayman drill, jumping straight to 3NT skips the major search.
    const result = runAuctionDrill("respond-with-stayman-v1", [bid(3, "NT"), bid(3, "NT")]);
    expect(result.learnerReview![0].result).not.toBe("preferred");
    expect(result.learnerReview![0].systemCall).toBe("2♣");
  });

  it("rejects an illegal call and is deterministic", () => {
    // After 1NT–Pass the learner cannot bid 1♠ (not higher than the last bid).
    expect(() => runAuctionDrill("respond-with-stayman-v1", [bid(1, "S")])).toThrow(/not a legal call/i);
    const a = runAuctionDrill("open-and-raise-v1", [bid(1, "S"), bid(4, "S")]);
    const b = runAuctionDrill("open-and-raise-v1", [bid(1, "S"), bid(4, "S")]);
    expect(a).toEqual(b);
  });
});

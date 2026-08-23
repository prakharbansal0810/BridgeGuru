import { describe, expect, it } from "vitest";
import { applyCall, callKey, currentBidder, finalContract, isAuctionComplete, isLegalCall, legalCalls, openingLeader, type AuctionState } from "@/lib/server/bridge/auction";

const start = (): AuctionState => ({ dealer: "N", vulnerability: "none", calls: [] });
const bid = (level: 1 | 2 | 3 | 4 | 5 | 6 | 7, strain: "C" | "D" | "H" | "S" | "NT") => ({ type: "bid" as const, level, strain });
const pass = { type: "pass" as const };

describe("auction engine", () => {
  it("rotates from the dealer and only permits ascending contract bids", () => {
    const state = applyCall(start(), bid(1, "H"));
    expect(currentBidder(state)).toBe("E");
    expect(isLegalCall(state, bid(1, "D"))).toBe(false);
    expect(isLegalCall(state, bid(1, "S"))).toBe(true);
    expect(legalCalls(state).map(callKey)).toContain("7NT");
  });

  it("permits doubles by opponents and redoubles by the declaring partnership", () => {
    let state = applyCall(start(), bid(1, "S"));
    expect(isLegalCall(state, { type: "double" })).toBe(true);
    state = applyCall(state, { type: "double" });
    expect(isLegalCall(state, { type: "redouble" })).toBe(true);
    state = applyCall(state, { type: "redouble" });
    expect(isLegalCall(state, { type: "double" })).toBe(false);
  });

  it("ends a passed-out board after four passes", () => {
    let state = start();
    for (let index = 0; index < 4; index++) state = applyCall(state, pass);
    expect(isAuctionComplete(state)).toBe(true);
    expect(finalContract(state)).toBeNull();
  });

  it("derives the final contract, first strain bidder as declarer, and opening leader", () => {
    let state = start();
    for (const call of [bid(1, "H"), pass, bid(4, "H"), pass, pass, pass]) state = applyCall(state, call);
    const contract = finalContract(state);
    expect(contract).toEqual({ level: 4, strain: "H", declarer: "N", doubled: false, redoubled: false });
    expect(openingLeader(contract!)).toBe("E");
  });
});

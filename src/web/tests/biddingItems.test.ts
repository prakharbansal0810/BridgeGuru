import { describe, expect, it } from "vitest";
import { currentBidder, isLegalCall } from "@/lib/server/bridge/auction";
import { REVIEWED_BIDDING_ITEMS } from "@/lib/server/bidding/items";

const RANK_CHARS = new Set(["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"]);

// The reviewed item bank is hand-authored: each auction sequence is typed out
// call by call, and it is easy to get a seat rotation or a bid ranking wrong
// without anything else catching it (the bidding-practice API only ever
// grades one item at a time). These checks run the same legality engine the
// live auction uses against every authored item, so a mistake here fails a
// fast, deterministic unit test instead of surfacing as a broken exercise or
// a runtime "learner is not the current bidder" error in production.
describe("reviewed bidding item bank", () => {
  it("has no duplicate item or version ids", () => {
    const ids = REVIEWED_BIDDING_ITEMS.map((item) => item.id);
    const versionIds = REVIEWED_BIDDING_ITEMS.map((item) => item.versionId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(versionIds).size).toBe(versionIds.length);
  });

  it.each(REVIEWED_BIDDING_ITEMS.map((item) => [item.id, item] as const))(
    "%s: it is genuinely the learner's turn to call, and the preferred/acceptable calls are legal",
    (_id, item) => {
      expect(currentBidder(item.auction)).toBe(item.learnerSeat);
      expect(isLegalCall(item.auction, item.preferredCall)).toBe(true);
      for (const call of item.acceptableCalls) {
        expect(isLegalCall(item.auction, call)).toBe(true);
      }
    },
  );

  it.each(REVIEWED_BIDDING_ITEMS.map((item) => [item.id, item] as const))(
    "%s: the authored hand is exactly 13 well-formed, non-duplicated cards",
    (_id, item) => {
      const allRanks: string[] = [];
      for (const holding of Object.values(item.hand)) {
        const ranks = holding.split("");
        for (const rank of ranks) expect(RANK_CHARS.has(rank)).toBe(true);
        expect(new Set(ranks).size).toBe(ranks.length);
        allRanks.push(...ranks);
      }
      expect(allRanks.length).toBe(13);
    },
  );
});

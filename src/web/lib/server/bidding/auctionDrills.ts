import type { Seat } from "../bridge/types";
import type { BidStrain } from "../bridge/auction";
import type { HandHolding } from "./items";

// "Bid it out" drills — the learner bids a full auction from their seat while
// a deterministic bot (bridge/biddingBot.ts) takes the other three. Each drill
// pins a par contract for the deal so the completed auction can be compared
// against it. Authored, immutable, and NOT yet reviewed by an instructor.

export interface AuctionDrill {
  versionId: string;
  conceptVersionId: string;
  title: string;
  objective: string;
  dealer: Seat;
  learnerSeat: Seat;
  hands: Record<Seat, HandHolding>;
  par: { level: number; strain: BidStrain; declarer: Seat };
  parExplanation: string;
}

const h = (s: string, hh: string, d: string, c: string): HandHolding => ({ S: s, H: hh, D: d, C: c });

export const AUCTION_DRILLS: readonly AuctionDrill[] = [
  {
    versionId: "open-and-raise-v1",
    conceptVersionId: "partnership-fit-v1",
    title: "Open, hear a raise, bid the game",
    objective: "Open a five-card major, and when partner raises, count the partnership's values and bid game.",
    dealer: "N",
    learnerSeat: "N",
    hands: {
      N: h("AKQ74", "K5", "AQ2", "J93"),
      E: h("T95", "AJ964", "J87", "K6"),
      S: h("J862", "Q73", "K5", "Q842"),
      W: h("3", "T82", "T9643", "AT75"),
    },
    par: { level: 4, strain: "S", declarer: "N" },
    parExplanation: "Nineteen points opposite a simple raise is worth game — after 1♠–2♠, bid 4♠.",
  },
  {
    versionId: "respond-with-stayman-v1",
    conceptVersionId: "systems-conventions-v1",
    title: "Use Stayman, then set the contract",
    objective: "With a four-card major opposite a 1NT opening, ask with Stayman; when partner denies a major, choose the game.",
    dealer: "N",
    learnerSeat: "S",
    hands: {
      N: h("KQ5", "A83", "KJ92", "Q84"),
      E: h("J986", "QT7", "A5", "J962"),
      S: h("A742", "K95", "Q73", "K75"),
      W: h("T3", "J642", "T864", "AT3"),
    },
    par: { level: 3, strain: "NT", declarer: "N" },
    parExplanation: "2♣ Stayman finds no 4-4 major fit (opener rebids 2♦), so responder's 12 points opposite 15–17 belong in 3NT.",
  },
  {
    versionId: "overcall-and-raise-v1",
    conceptVersionId: "competitive-auctions-v1",
    title: "Overcall a strong suit, let partner compete",
    objective: "Compete over the opponents' opening with a strong five-card suit; leave the level to partner.",
    dealer: "E",
    learnerSeat: "S",
    hands: {
      E: h("A6", "AQ862", "KJ4", "Q83"),
      S: h("KQJ84", "3", "A952", "752"),
      W: h("T95", "K4", "QT873", "J96"),
      N: h("732", "JT975", "6", "AKT4"),
    },
    par: { level: 2, strain: "S", declarer: "S" },
    parExplanation: "1♠ shows the suit and the lead; with three-card support partner competes to 2♠, and a minimum overcall passes there.",
  },
];

export function auctionDrillByVersion(versionId: string): AuctionDrill | undefined {
  return AUCTION_DRILLS.find((drill) => drill.versionId === versionId);
}

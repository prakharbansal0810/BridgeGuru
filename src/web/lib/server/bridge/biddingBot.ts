import type { Seat, Suit } from "./types";
import { SEATS } from "./types";
import {
  type AuctionCall, type AuctionState, type BidStrain,
  currentBidder, isLegalCall,
} from "./auction";
import type { HandHolding } from "../bidding/items";

// A deterministic, rule-based bidder for the BridgeGuru pilot natural system
// (natural calls, five-card majors, a 15–17 1NT, simple raises, Stayman and
// Jacoby transfers over 1NT, simple overcalls and takeout doubles). It is
// pilot-grade, not expert: it covers the common first- and second-round
// decisions and passes when nothing clear applies, so an auction it drives
// is always legal and never wild. Every call comes with a one-line rationale
// for the practice review. NOT reviewed by an instructor yet.

const HONOUR: Record<string, number> = { A: 4, K: 3, Q: 2, J: 1 };
const STRAIN_ORDER: readonly BidStrain[] = ["C", "D", "H", "S", "NT"];
const SUIT_SYMBOL: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };

export function handHcp(hand: HandHolding): number {
  return (Object.values(hand).join("")).split("").reduce((total, ch) => total + (HONOUR[ch] ?? 0), 0);
}
function lengths(hand: HandHolding): Record<Suit, number> {
  return { S: hand.S.length, H: hand.H.length, D: hand.D.length, C: hand.C.length };
}
function topHonours(suit: string): number {
  return ["A", "K", "Q"].filter((h) => suit.includes(h)).length;
}
function isBalanced(len: Record<Suit, number>): boolean {
  return (["S", "H", "D", "C"] as Suit[]).every((s) => len[s] >= 2 && len[s] <= 5) &&
    (["S", "H", "D", "C"] as Suit[]).filter((s) => len[s] === 2).length <= 2;
}
const partnerOf = (seat: Seat): Seat => SEATS[(SEATS.indexOf(seat) + 2) % 4];

type Bid = Extract<AuctionCall, { type: "bid" }>;
const bidsOf = (state: AuctionState) => state.calls.filter((entry) => entry.call.type === "bid");

export interface BotCall { call: AuctionCall; rationale: string }

/** Choose a call for whoever is on lead in `state`, holding `hand`. */
export function chooseBotCall(hand: HandHolding, state: AuctionState): BotCall {
  const seat = currentBidder(state);
  const partner = partnerOf(seat);
  const hcp = handHcp(hand);
  const len = lengths(hand);
  const balanced = isBalanced(len);
  const bids = bidsOf(state);
  const myBids = state.calls.filter((e) => e.seat === seat && e.call.type === "bid");
  const partnerBids = state.calls.filter((e) => e.seat === partner && e.call.type === "bid");
  const opponentBids = bids.filter((e) => e.seat !== seat && e.seat !== partner);

  const pass = (why: string): BotCall => ({ call: { type: "pass" }, rationale: why });
  const bid = (level: Bid["level"], strain: BidStrain, why: string): BotCall => ({ call: { type: "bid", level, strain }, rationale: why });
  const legal = (c: AuctionCall) => isLegalCall(state, c);

  // ---- 1. Opening: nobody has bid ----
  if (bids.length === 0) {
    if (hcp >= 15 && hcp <= 17 && balanced && len.S < 5 && len.H < 5) {
      return bid(1, "NT", "balanced 15–17 with no five-card major — open 1NT");
    }
    const sixCardSuit = (["S", "H", "D", "C"] as Suit[]).some((s) => len[s] >= 6);
    if (hcp >= 12 || (hcp >= 11 && sixCardSuit)) {
      if (len.S >= 5 && len.S >= len.H) return bid(1, "S", `${len.S} spades and opening values — open 1♠`);
      if (len.H >= 5) return bid(1, "H", `${len.H} hearts and opening values — open 1♥`);
      if (len.D >= len.C) return bid(1, "D", "no five-card major — open the longer or equal minor, 1♦");
      return bid(1, "C", "no five-card major — open 1♣");
    }
    return pass("fewer than opening values — pass");
  }

  // ---- 2. Opponents opened, partner silent, my first turn ----
  if (opponentBids.length > 0 && partnerBids.length === 0 && myBids.length === 0) {
    const lastOpp = opponentBids[opponentBids.length - 1].call as Bid;
    const theirSuit = lastOpp.strain === "NT" ? null : (lastOpp.strain as Suit);
    if (theirSuit && bids.length === 1 && lastOpp.level === 1 && hcp >= 12 &&
      len[theirSuit] <= 2 && (["S", "H", "D", "C"] as Suit[]).filter((s) => s !== theirSuit).every((s) => len[s] >= 3) &&
      legal({ type: "double" })) {
      return { call: { type: "double" }, rationale: `opening values, short in ${SUIT_SYMBOL[theirSuit]}, support for the rest — takeout double` };
    }
    for (const s of ["S", "H", "D", "C"] as Suit[]) {
      if (len[s] >= 5 && topHonours(hand[s]) >= 2 && hcp >= 8) {
        for (const level of [1, 2] as Bid["level"][]) {
          const call: AuctionCall = { type: "bid", level, strain: s };
          if (legal(call)) return { call, rationale: `strong ${len[s]}-card ${SUIT_SYMBOL[s]} suit — overcall ${level}${SUIT_SYMBOL[s]}` };
        }
      }
    }
    return pass("no strong suit and not shaped for takeout — pass");
  }

  // ---- 3. Raise partner's shown suit when we have a fit (works in competition too) ----
  const partnerLastSuitBid = [...partnerBids].reverse().map((e) => e.call as Bid).find((c) => c.strain !== "NT");
  if (partnerLastSuitBid && myBids.length === 0) {
    const pSuit = partnerLastSuitBid.strain as Suit;
    const support = len[pSuit] + (len[pSuit] >= 4 ? 1 : 0);
    if (len[pSuit] >= 3 && hcp >= 6) {
      const partnerOpenedIt = (partnerBids[0]?.call as Bid | undefined)?.strain === pSuit && opponentBids.length === 0;
      const target = partnerOpenedIt
        ? (support >= 13 ? 4 : support >= 10 ? 3 : partnerLastSuitBid.level + 1)
        : (support >= 10 ? partnerLastSuitBid.level + 2 : partnerLastSuitBid.level + 1);
      const call: AuctionCall = { type: "bid", level: Math.min(7, target) as Bid["level"], strain: pSuit };
      if (legal(call)) {
        return { call, rationale: `${len[pSuit]}-card support for partner's ${SUIT_SYMBOL[pSuit]} and ${hcp} points — raise to ${call.level}${SUIT_SYMBOL[pSuit]}` };
      }
    }
  }

  // ---- 3b. Responding to partner's uncontested opening (no fit / conventional) ----
  const openBid = partnerBids[0]?.call as Bid | undefined;
  if (openBid && myBids.length === 0 && opponentBids.length === 0) {
    if (openBid.strain === "NT" && openBid.level === 1) {
      if (len.H >= 5 && legal({ type: "bid", level: 2, strain: "D" })) return bid(2, "D", "five or more hearts — Jacoby transfer, 2♦");
      if (len.S >= 5 && legal({ type: "bid", level: 2, strain: "H" })) return bid(2, "H", "five or more spades — Jacoby transfer, 2♥");
      if ((len.H === 4 || len.S === 4) && hcp >= 8 && legal({ type: "bid", level: 2, strain: "C" })) return bid(2, "C", "a four-card major and game interest — Stayman, 2♣");
      if (hcp >= 10) return bid(3, "NT", "10+ opposite a 15–17 notrump — raise to game");
      if (hcp >= 8) return bid(2, "NT", "8–9 — invite game with 2NT");
      return pass("fewer than invitational values — pass 1NT");
    }
    if (openBid.strain === "H" || openBid.strain === "S") {
      const major = openBid.strain;
      if (len[major] >= 3) {
        if (hcp >= 13) return bid(4, major, `support and game-going values — raise to game, 4${SUIT_SYMBOL[major]}`);
        if (hcp >= 10) return bid(3, major, `support and invitational values — jump raise to 3${SUIT_SYMBOL[major]}`);
        if (hcp >= 6) return bid(2, major, `three-plus support and 6–9 — simple raise to 2${SUIT_SYMBOL[major]}`);
        return pass("support but not enough to raise — pass");
      }
      if (hcp < 6) return pass("fewer than responding values — pass");
      for (const s of ["H", "S"] as Suit[]) {
        if (s !== major && len[s] >= 4) {
          const call: AuctionCall = { type: "bid", level: 1, strain: s };
          if (legal(call)) return { call, rationale: `no fit for partner but four ${SUIT_SYMBOL[s]} — bid the new major at the one level` };
        }
      }
      return bid(1, "NT", "responding values, no fit and no cheap new suit — 1NT");
    }
    // minor opening
    if (hcp < 6) return pass("fewer than responding values — pass");
    for (const s of ["H", "S"] as Suit[]) {
      if (len[s] >= 4) {
        const call: AuctionCall = { type: "bid", level: 1, strain: s };
        if (legal(call)) return { call, rationale: `four or more ${SUIT_SYMBOL[s]} — respond one of the major` };
      }
    }
    if (hcp >= 13 && balanced) return bid(2, "NT", "13+ balanced with no four-card major");
    return bid(1, "NT", "responding values, no four-card major — 1NT");
  }

  const myOpening = myBids[0]?.call as Bid | undefined;

  // ---- 4. 1NT opener answering Stayman / completing a transfer ----
  if (myOpening && myOpening.strain === "NT" && myOpening.level === 1 && myBids.length === 1 && opponentBids.length === 0) {
    const partnerReply = partnerBids[partnerBids.length - 1]?.call as Bid | undefined;
    if (partnerReply?.level === 2 && partnerReply.strain === "C") {
      if (len.H >= 4 && legal({ type: "bid", level: 2, strain: "H" })) return bid(2, "H", "answering Stayman — four hearts, show them first");
      if (len.S >= 4 && legal({ type: "bid", level: 2, strain: "S" })) return bid(2, "S", "answering Stayman — four spades");
      return bid(2, "D", "answering Stayman — no four-card major");
    }
    if (partnerReply?.level === 2 && partnerReply.strain === "D" && legal({ type: "bid", level: 2, strain: "H" })) {
      return bid(2, "H", "completing the transfer to hearts");
    }
    if (partnerReply?.level === 2 && partnerReply.strain === "H" && legal({ type: "bid", level: 2, strain: "S" })) {
      return bid(2, "S", "completing the transfer to spades");
    }
  }

  // ---- 5. Opener's rebid after a simple raise of the major I opened ----
  if (myOpening && (myOpening.strain === "H" || myOpening.strain === "S") && myBids.length === 1 && opponentBids.length === 0) {
    const raise = partnerBids.find((e) => {
      const c = e.call as Bid;
      return c.strain === myOpening.strain && c.level === myOpening.level + 1;
    });
    if (raise) {
      if (hcp >= 18) return bid(4, myOpening.strain, "extra values opposite a raise — bid game");
      if (hcp >= 16 && legal({ type: "bid", level: 3, strain: myOpening.strain })) return bid(3, myOpening.strain, "a shade extra — invite game");
      return pass("a minimum opening opposite a simple raise — pass");
    }
  }

  // ---- 6. Responder's rebid after Stayman: place the contract ----
  const partnerOpen1NT = partnerBids[0]?.call as Bid | undefined;
  const myStayman = myBids[0]?.call as Bid | undefined;
  if (
    partnerOpen1NT?.strain === "NT" && partnerOpen1NT.level === 1 &&
    myStayman?.strain === "C" && myStayman.level === 2 &&
    partnerBids.length === 2 && myBids.length === 1 && opponentBids.length === 0
  ) {
    const answer = partnerBids[1].call as Bid;
    const answeredMajor: Suit | null = answer.strain === "H" || answer.strain === "S" ? answer.strain : null;
    if (answeredMajor && len[answeredMajor] >= 4) {
      if (hcp >= 10 && legal({ type: "bid", level: 4, strain: answeredMajor })) {
        return bid(4, answeredMajor, `found the 4-4 ${SUIT_SYMBOL[answeredMajor]} fit with game values — bid 4${SUIT_SYMBOL[answeredMajor]}`);
      }
      if (legal({ type: "bid", level: 3, strain: answeredMajor })) {
        return bid(3, answeredMajor, `found the ${SUIT_SYMBOL[answeredMajor]} fit but only invitational — bid 3${SUIT_SYMBOL[answeredMajor]}`);
      }
    }
    if (hcp >= 10 && legal({ type: "bid", level: 3, strain: "NT" })) return bid(3, "NT", "no 4-4 major fit but game values opposite 15–17 — bid 3NT");
    if (hcp >= 8 && legal({ type: "bid", level: 2, strain: "NT" })) return bid(2, "NT", "no major fit and only invitational — raise to 2NT");
    return pass("no fit and not enough for game — pass");
  }

  return pass("nothing further to show — pass");
}

export { STRAIN_ORDER as BOT_STRAIN_ORDER };

import type { Seat, Suit } from "./types";
import { nextSeat } from "./types";

export type BidStrain = Suit | "NT";
export type AuctionCall =
  | { type: "pass" }
  | { type: "bid"; level: 1 | 2 | 3 | 4 | 5 | 6 | 7; strain: BidStrain }
  | { type: "double" }
  | { type: "redouble" };

export interface AuctionEntry { seat: Seat; call: AuctionCall }
// `vulnerability` is carried on every auction so it is available the moment a
// scoring feature exists (duplicate/IMP scoring is explicitly deferred past
// MVP). Nothing reads it today — that is intentional, not a missed wiring.
export interface AuctionState { dealer: Seat; vulnerability: "none" | "ns" | "ew" | "both"; calls: AuctionEntry[] }
export interface AuctionContract { level: number; strain: BidStrain; declarer: Seat; doubled: boolean; redoubled: boolean }

const STRAINS: readonly BidStrain[] = ["C", "D", "H", "S", "NT"];
const SEATS: readonly Seat[] = ["N", "E", "S", "W"];

export function samePartnership(first: Seat, second: Seat): boolean {
  return (first === "N" || first === "S") === (second === "N" || second === "S");
}

export function callKey(call: AuctionCall): string {
  if (call.type === "pass") return "P";
  if (call.type === "double") return "X";
  if (call.type === "redouble") return "XX";
  return `${call.level}${call.strain}`;
}

function bidOrder(call: Extract<AuctionCall, { type: "bid" }>): number {
  return (call.level - 1) * STRAINS.length + STRAINS.indexOf(call.strain);
}

function lastNonPass(state: AuctionState): AuctionEntry | undefined {
  return state.calls.findLast((entry) => entry.call.type !== "pass");
}

export function currentBidder(state: AuctionState): Seat {
  let seat = state.dealer;
  for (let index = 0; index < state.calls.length; index++) seat = nextSeat(seat);
  return seat;
}

export function isAuctionComplete(state: AuctionState): boolean {
  if (state.calls.length < 4) return false;
  const trailingPasses = state.calls.slice(-3).every((entry) => entry.call.type === "pass");
  const hasBid = state.calls.some((entry) => entry.call.type === "bid");
  return hasBid ? trailingPasses : state.calls.slice(-4).every((entry) => entry.call.type === "pass");
}

export function isLegalCall(state: AuctionState, call: AuctionCall): boolean {
  if (isAuctionComplete(state)) return false;
  if (call.type === "pass") return true;
  const seat = currentBidder(state);
  const previous = lastNonPass(state);
  if (call.type === "bid") {
    const previousBid = state.calls.findLast((entry) => entry.call.type === "bid")?.call;
    return !previousBid || bidOrder(call) > bidOrder(previousBid as Extract<AuctionCall, { type: "bid" }>);
  }
  if (!previous) return false;
  if (call.type === "double") return previous.call.type === "bid" && !samePartnership(previous.seat, seat);
  return previous.call.type === "double" && !samePartnership(previous.seat, seat);
}

export function legalCalls(state: AuctionState): AuctionCall[] {
  const calls: AuctionCall[] = [{ type: "pass" }, { type: "double" }, { type: "redouble" }];
  for (let level = 1; level <= 7; level++) for (const strain of STRAINS) calls.push({ type: "bid", level: level as 1 | 2 | 3 | 4 | 5 | 6 | 7, strain });
  return calls.filter((call) => isLegalCall(state, call));
}

export function applyCall(state: AuctionState, call: AuctionCall): AuctionState {
  if (!isLegalCall(state, call)) throw new Error(`Illegal auction call: ${callKey(call)}`);
  return { ...state, calls: [...state.calls, { seat: currentBidder(state), call }] };
}

export function finalContract(state: AuctionState): AuctionContract | null {
  if (!isAuctionComplete(state)) return null;
  const bidEntry = state.calls.findLast((entry) => entry.call.type === "bid");
  if (!bidEntry || bidEntry.call.type !== "bid") return null;
  const finalStrain = bidEntry.call.strain;
  const declarer = state.calls.find((entry) => entry.call.type === "bid" && entry.call.strain === finalStrain && samePartnership(entry.seat, bidEntry.seat))?.seat;
  if (!declarer) return null;
  const subsequent = state.calls.slice(state.calls.indexOf(bidEntry) + 1).filter((entry) => entry.call.type !== "pass");
  return {
    level: bidEntry.call.level,
    strain: bidEntry.call.strain,
    declarer,
    doubled: subsequent.some((entry) => entry.call.type === "double"),
    redoubled: subsequent.some((entry) => entry.call.type === "redouble"),
  };
}

export function openingLeader(contract: AuctionContract): Seat {
  return nextSeat(contract.declarer);
}

export const AUCTION_SEATS = SEATS;
export const BID_STRAINS = STRAINS;

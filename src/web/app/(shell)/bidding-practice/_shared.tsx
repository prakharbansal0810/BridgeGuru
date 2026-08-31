"use client";

import { useMemo } from "react";
import type { AuctionCall, BiddingPracticeItem, BridgeSeat, BridgeSuit } from "@/lib/api";

export const BIDDING_SUITS: Array<{ key: BridgeSuit; symbol: string }> = [
  { key: "S", symbol: "♠" }, { key: "H", symbol: "♥" }, { key: "C", symbol: "♣" }, { key: "D", symbol: "♦" },
];

/** Render a suit holding for a person: "AKJT4" -> "A K J 10 4" — the ten as "10",
 *  space-separated so it can't be misread as two cards. */
export const holdingLabel = (holding: string): string =>
  holding ? holding.split("").map((c) => (c === "T" ? "10" : c)).join(" ") : "—";
const STRAINS: Array<{ key: "C" | "D" | "H" | "S" | "NT"; label: string }> = [
  { key: "C", label: "♣" }, { key: "D", label: "♦" }, { key: "H", label: "♥" }, { key: "S", label: "♠" }, { key: "NT", label: "NT" },
];
const SEATS: BridgeSeat[] = ["N", "E", "S", "W"];

export function biddingCallKey(call: AuctionCall) {
  return call.type === "pass" ? "P" : call.type === "double" ? "X" : call.type === "redouble" ? "XX" : `${call.level}${call.strain}`;
}

export function biddingCallLabel(call: AuctionCall) {
  if (call.type === "pass") return "Pass";
  if (call.type === "double") return "Double";
  if (call.type === "redouble") return "Redouble";
  return `${call.level}${STRAINS.find((item) => item.key === call.strain)?.label}`;
}

export function AuctionView({ item }: { item: BiddingPracticeItem }) {
  const rows: Array<Partial<Record<BridgeSeat, AuctionCall>>> = [];
  let row: Partial<Record<BridgeSeat, AuctionCall>> = {};
  for (const entry of item.auction.calls) {
    row[entry.seat] = entry.call;
    if (entry.seat === "W") { rows.push(row); row = {}; }
  }
  if (Object.keys(row).length) rows.push(row);
  return <div className="auction-grid"><div className="auction-head">{SEATS.map((seat) => <b key={seat}>{seat}{item.auction.dealer === seat ? " · dealer" : ""}</b>)}</div>{rows.length ? rows.map((round, index) => <div className="auction-row" key={index}>{SEATS.map((seat) => <span key={seat}>{round[seat] ? biddingCallLabel(round[seat]!) : "—"}</span>)}</div>) : <p className="small dim">You are dealer. The auction starts with you.</p>}</div>;
}

export function BiddingBox({ item, busy, onCall }: { item: BiddingPracticeItem; busy: boolean; onCall: (call: AuctionCall) => void }) {
  const legal = useMemo(() => new Set(item.legalCallKeys), [item.legalCallKeys]);
  const special: AuctionCall[] = [{ type: "pass" }, { type: "double" }, { type: "redouble" }];
  return <div className="bidding-box" aria-label="Bidding box"><div className="bid-special">{special.map((call) => <button key={biddingCallKey(call)} disabled={busy || !legal.has(biddingCallKey(call))} onClick={() => onCall(call)}>{biddingCallLabel(call)}</button>)}</div><div className="bid-contracts"><span />{STRAINS.map((strain) => <b className={strain.key === "H" || strain.key === "D" ? "red-suit" : "black-suit"} key={strain.key}>{strain.label}</b>)}{([1, 2, 3, 4, 5, 6, 7] as const).flatMap((level) => [<strong key={`l${level}`}>{level}</strong>, ...STRAINS.map((strain) => { const call: AuctionCall = { type: "bid", level, strain: strain.key }; return <button className={strain.key === "H" || strain.key === "D" ? "red-suit" : "black-suit"} key={biddingCallKey(call)} disabled={busy || !legal.has(biddingCallKey(call))} onClick={() => onCall(call)}>{level}{strain.label}</button>; })])}</div></div>;
}

"use client";

import { useMemo, type ReactNode } from "react";
import type { AuctionCall, BiddingPracticeItem, BridgeSeat, BridgeSuit } from "@/lib/api";

export const BIDDING_SUITS: Array<{ key: BridgeSuit; symbol: string }> = [
  { key: "S", symbol: "♠" }, { key: "H", symbol: "♥" }, { key: "C", symbol: "♣" }, { key: "D", symbol: "♦" },
];

/** Render a suit holding for a person: "AKJT4" -> "A K J 10 4" — the ten as "10",
 *  space-separated so it can't be misread as two cards. */
export const holdingLabel = (holding: string): string =>
  holding ? holding.split("").map((c) => (c === "T" ? "10" : c)).join(" ") : "—";

/** Card-file rank: the ten's SVG is "10", everything else is its own char. */
const rankFile = (ch: string): string => (ch === "T" ? "10" : ch);

/** One suit of your hand as actual overlapping card faces (high card first). */
function SuitFaces({ symbol, suit, holding }: { symbol: string; suit: BridgeSuit; holding: string }) {
  const red = suit === "H" || suit === "D";
  return (
    <div className={`bt-suit ${red ? "red-suit" : "black-suit"}`}>
      <b>{symbol}</b>
      {holding
        ? <span className="bt-faces">{holding.split("").map((ch, i) => (
            <img key={i} src={`/cards/${rankFile(ch)}${suit}.svg`} alt={`${symbol}${rankFile(ch)}`} draggable={false} />
          ))}</span>
        : <span className="bt-void">void</span>}
    </div>
  );
}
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

// ---- BiddingTable: the auction laid out like a real table ----------------
// You always sit South; the auction wraps the compass around you; your hand
// and the bidding box sit at your seat. Presentation only — every page keeps
// its own submit/grading logic and passes it in via `children`.

const SEAT_NAME: Record<BridgeSeat, string> = { N: "North", E: "East", S: "South", W: "West" };
const PARTNER_OF: Record<BridgeSeat, BridgeSeat> = { N: "S", S: "N", E: "W", W: "E" };
const nextSeatOf = (s: BridgeSeat) => SEATS[(SEATS.indexOf(s) + 1) % 4];
/** Rotate an actual seat to its on-screen slot, learner pinned to the bottom (S). */
const visualSlot = (seat: BridgeSeat, learner: BridgeSeat): BridgeSeat =>
  SEATS[(SEATS.indexOf(seat) - SEATS.indexOf(learner) + 2 + 4) % 4];

/** Colour the ♥ / ♦ of a call label like "1♥" red. */
function CallText({ label }: { label: string }) {
  return <>{label.split(/([♥♦])/).map((part, i) => (part === "♥" || part === "♦")
    ? <span key={i} className="red-suit">{part}</span> : <span key={i}>{part}</span>)}</>;
}

function vulnLine(v: BiddingTableProps["vulnerability"], learner: BridgeSeat): string {
  if (!v || v === "none") return "None vulnerable";
  if (v === "both") return "Both vulnerable";
  const mine = learner === "N" || learner === "S" ? "ns" : "ew";
  return v === mine ? "You are vulnerable" : "Opponents vulnerable";
}

function AuctionHistory({ auction, dealer, learnerSeat }: { auction: BiddingCallEntry[]; dealer: BridgeSeat; learnerSeat: BridgeSeat }) {
  const rows: Array<Partial<Record<BridgeSeat, string>>> = [];
  let row: Partial<Record<BridgeSeat, string>> = {};
  for (const e of auction) {
    row[e.seat] = e.label;
    if (e.seat === "W") { rows.push(row); row = {}; }
  }
  if (Object.keys(row).length) rows.push(row);
  return (
    <div className="auction-grid">
      <div className="auction-head">{SEATS.map((s) => <b key={s}>{s}{dealer === s ? " · D" : ""}{learnerSeat === s ? " · you" : ""}</b>)}</div>
      {rows.length
        ? rows.map((r, i) => <div className="auction-row" key={i}>{SEATS.map((s) => <span key={s}><CallText label={r[s] ?? "—"} /></span>)}</div>)
        : <p className="small dim">The auction starts with the dealer.</p>}
    </div>
  );
}

export interface BiddingCallEntry { seat: BridgeSeat; label: string }
export interface BiddingTableProps {
  learnerSeat: BridgeSeat;
  dealer: BridgeSeat;
  vulnerability?: "none" | "ns" | "ew" | "both";
  /** Full auction so far, in order, labels already rendered ("1♠", "Pass", "Double"). */
  auction: BiddingCallEntry[];
  hand?: Record<BridgeSuit, string>;
  /** Whose turn — `null` when the auction is over / graded. Omit to derive from the auction. */
  turnSeat?: BridgeSeat | null;
  /** Small line, top-left of the table (progress / title). */
  meta?: ReactNode;
  /** Prompt + bidding box (or the result panel) — rendered under your seat. */
  children?: ReactNode;
}

export function BiddingTable({ learnerSeat, dealer, vulnerability = "none", auction, hand, turnSeat, meta, children }: BiddingTableProps) {
  const latest: Partial<Record<BridgeSeat, string>> = {};
  for (const e of auction) latest[e.seat] = e.label;
  const turn = turnSeat !== undefined
    ? turnSeat
    : auction.length ? nextSeatOf(auction[auction.length - 1].seat) : dealer;
  const isVul = (seat: BridgeSeat) => {
    const pair = seat === "N" || seat === "S" ? "ns" : "ew";
    return vulnerability === "both" || vulnerability === pair;
  };

  return (
    <section className="bidtable" aria-label="Bidding table">
      <div className="bidtable-top">
        <span>{meta}</span>
        <span className="bidtable-vul">{vulnLine(vulnerability, learnerSeat)}</span>
      </div>
      <div className="bidtable-compass">
        {SEATS.map((seat) => {
          const slot = visualSlot(seat, learnerSeat).toLowerCase();
          const you = seat === learnerSeat;
          const partner = seat === PARTNER_OF[learnerSeat];
          const isTurn = turn === seat;
          return (
            <div key={seat} className={`bt-seat bt-${slot}${you ? " is-you" : ""}${isVul(seat) ? " is-vul" : ""}`}>
              <span className="bt-who">
                {you ? "You" : partner ? `${SEAT_NAME[seat]} · partner` : SEAT_NAME[seat]}
                {dealer === seat && <span className="bt-dealer" title="Dealer">D</span>}
              </span>
              <span className={`bt-call${isTurn ? " is-turn" : ""}${latest[seat] === "Pass" ? " is-pass" : ""}`}>
                {isTurn ? "?" : latest[seat] ? <CallText label={latest[seat]!} /> : "·"}
              </span>
            </div>
          );
        })}
        <details className="bt-history">
          <summary>Full auction</summary>
          <AuctionHistory auction={auction} dealer={dealer} learnerSeat={learnerSeat} />
        </details>
      </div>
      {hand && (
        <div className="bidtable-hand">
          <span className="bt-hl">Your hand</span>
          {BIDDING_SUITS.map((s) => (
            <SuitFaces key={s.key} symbol={s.symbol} suit={s.key} holding={hand[s.key]} />
          ))}
        </div>
      )}
      <div className="bidtable-below">{children}</div>
    </section>
  );
}

export function BiddingBox({ item, busy, onCall }: { item: BiddingPracticeItem; busy: boolean; onCall: (call: AuctionCall) => void }) {
  const legal = useMemo(() => new Set(item.legalCallKeys), [item.legalCallKeys]);
  const special: AuctionCall[] = [{ type: "pass" }, { type: "double" }, { type: "redouble" }];
  return <div className="bidding-box" aria-label="Bidding box"><div className="bid-special">{special.map((call) => <button key={biddingCallKey(call)} disabled={busy || !legal.has(biddingCallKey(call))} onClick={() => onCall(call)}>{biddingCallLabel(call)}</button>)}</div><div className="bid-contracts"><span />{STRAINS.map((strain) => <b className={strain.key === "H" || strain.key === "D" ? "red-suit" : "black-suit"} key={strain.key}>{strain.label}</b>)}{([1, 2, 3, 4, 5, 6, 7] as const).flatMap((level) => [<strong key={`l${level}`}>{level}</strong>, ...STRAINS.map((strain) => { const call: AuctionCall = { type: "bid", level, strain: strain.key }; return <button className={strain.key === "H" || strain.key === "D" ? "red-suit" : "black-suit"} key={biddingCallKey(call)} disabled={busy || !legal.has(biddingCallKey(call))} onClick={() => onCall(call)}>{level}{strain.label}</button>; })])}</div></div>;
}

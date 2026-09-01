import "server-only";
// Parse a pasted deal — BBO/RealBridge LIN, PBN, or four typed hands — into the
// engine's Deal shape plus (when present) the played card sequence, so the
// analyse-any-hand feature can run the same "vs. perfect play" breakdown.

import type { Card, Contract, Rank, Seat, Suit } from "./types";
import { SEATS, SUITS, nextSeat } from "./types";

const RANK_CHAR: Record<string, Rank> = { A: 14, K: 13, Q: 12, J: 11, T: 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2 };
const STRAINS = ["C", "D", "H", "S", "NT"] as const;

export interface ImportedDeal {
  hands: Record<Seat, Card[]>;
  contract: Contract;
  dummy: Seat;
  openingLeader: Seat;
  /** Played cards in order (seat is assigned by replaying through the engine). */
  playedCards: Card[];
  source: "lin" | "pbn" | "fields";
}

class ImportError extends Error {}
export function isImportError(e: unknown): e is Error {
  return e instanceof ImportError;
}
const fail = (msg: string): never => {
  throw new ImportError(msg);
};

const partnerOf = (s: Seat): Seat => (({ N: "S", S: "N", E: "W", W: "E" }) as const)[s];

function parseRanks(text: string): Rank[] {
  const out: Rank[] = [];
  for (const ch of text.replace(/10/g, "T").toUpperCase()) {
    if (ch === " " || ch === "-" || ch === ".") continue;
    const r = RANK_CHAR[ch];
    if (!r) fail(`Unrecognised card "${ch}"`);
    out.push(r);
  }
  return out;
}

/** "AKQ.JT9.876.5432" or "AKQ JT9 876 5432" or "S:AKQ H:JT9 D:876 C:5432" → 13 cards. */
function parseHandString(raw: string): Card[] {
  const s = raw.trim();
  let groups: string[];
  if (/[shdc]\s*:/i.test(s)) {
    const map: Partial<Record<Suit, string>> = {};
    for (const m of s.matchAll(/([shdc])\s*:\s*([^shdc:]*)/gi)) map[m[1].toUpperCase() as Suit] = m[2];
    groups = SUITS.map((su) => map[su] ?? "");
  } else if (s.includes(".")) {
    groups = s.split(".");
  } else {
    groups = s.split(/\s+/);
  }
  if (groups.length !== 4) fail(`Each hand needs four suits (spades to clubs): "${raw}"`);
  const cards: Card[] = [];
  groups.forEach((g, i) => {
    for (const rank of parseRanks(g)) cards.push({ suit: SUITS[i], rank });
  });
  return cards;
}

function assertFullDeck(hands: Record<Seat, Card[]>): void {
  const seen = new Set<string>();
  for (const seat of SEATS) {
    if (hands[seat].length !== 13) fail(`${seat} has ${hands[seat].length} cards, not 13`);
    for (const c of hands[seat]) {
      const k = `${c.suit}${c.rank}`;
      if (seen.has(k)) fail(`The ${k} appears twice`);
      seen.add(k);
    }
  }
  if (seen.size !== 52) fail("The deal is not a full 52 cards");
}

function parseContract(text: string): { level: Contract["level"]; strain: Contract["strain"] } {
  const m = text.trim().toUpperCase().replace(/\s+/g, "").match(/^([1-7])(NT?|N|S|H|D|C)/);
  if (!m) fail(`Could not read the contract from "${text}" (e.g. 3NT, 4S)`);
  const level = Number(m![1]) as Contract["level"];
  const strain = (m![2] === "N" || m![2] === "NT" ? "NT" : m![2]) as Contract["strain"];
  return { level, strain };
}

/** Parse "S4 SK S2 SA HK ..." (or PBN dashes / newlines) into an ordered card list. */
function parsePlayCards(text: string): Card[] {
  const tokens = text.toUpperCase().match(/([SHDC])\s*(10|[AKQJT2-9])/g) ?? [];
  return tokens.map((tok) => ({ suit: tok[0] as Suit, rank: parseRanks(tok.slice(1))[0] }));
}

// ---- LIN --------------------------------------------------------------------

function parseLinHand(text: string): Card[] {
  const cards: Card[] = [];
  for (const m of text.matchAll(/([SHDC])((?:10|[AKQJT2-9])*)/gi)) {
    const suit = m[1].toUpperCase() as Suit;
    for (const rank of parseRanks(m[2])) cards.push({ suit, rank });
  }
  return cards;
}

function parseLin(text: string): ImportedDeal {
  const parts = text.split("|");
  const tag = (name: string): string[] => {
    const vals: string[] = [];
    for (let i = 0; i < parts.length - 1; i += 2) if (parts[i].trim().toLowerCase() === name) vals.push(parts[i + 1]);
    return vals;
  };
  const md = tag("md")[0];
  if (!md) fail("No md (deal) found in the LIN");
  const dealerDigit = md!.trim()[0];
  const dealer: Seat = ({ "1": "S", "2": "W", "3": "N", "4": "E" } as const)[dealerDigit] ?? fail("Bad LIN dealer digit");
  const handTexts = md!.slice(1).split(",");
  // LIN lists hands clockwise from South: S, W, N, (E computed).
  const order: Seat[] = ["S", "W", "N", "E"];
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  handTexts.slice(0, 3).forEach((h, i) => (hands[order[i]] = parseLinHand(h)));
  if (handTexts[3]?.trim()) hands.E = parseLinHand(handTexts[3]);
  else {
    const used = new Set<string>();
    for (const s of ["S", "W", "N"] as Seat[]) for (const c of hands[s]) used.add(`${c.suit}${c.rank}`);
    for (const suit of SUITS) for (let r = 2 as Rank; r <= 14; r = (r + 1) as Rank) if (!used.has(`${suit}${r}`)) hands.E.push({ suit, rank: r });
  }
  assertFullDeck(hands);

  // Bids → contract + declarer.
  const bids = tag("mb").map((b) => b.replace(/[!\s]/g, "").toUpperCase());
  let seat = dealer;
  let lastBid: { level: number; strain: string; side: "NS" | "EW" } | null = null;
  const firstStrainBySide: Record<string, Partial<Record<string, Seat>>> = { NS: {}, EW: {} };
  for (const b of bids) {
    const side = seat === "N" || seat === "S" ? "NS" : "EW";
    const m = b.match(/^([1-7])(N|NT|S|H|D|C)$/);
    if (m) {
      const strain = m[1] && (m[2] === "N" || m[2] === "NT") ? "NT" : m[2];
      lastBid = { level: Number(m[1]), strain, side };
      firstStrainBySide[side][strain] ??= seat;
    }
    seat = nextSeat(seat);
  }
  if (!lastBid) fail("No contract could be read from the LIN bidding");
  const doubled = bids.filter((b) => b === "D" || b === "R");
  void doubled;
  const declarer = firstStrainBySide[lastBid!.side][lastBid!.strain]!;
  const contract: Contract = { level: lastBid!.level as Contract["level"], strain: lastBid!.strain as Contract["strain"], declarer };
  const openingLeader = nextSeat(declarer);

  const playedCards = parsePlayCards(tag("pc").join(" "));
  return { hands, contract, dummy: partnerOf(declarer), openingLeader, playedCards, source: "lin" };
}

// ---- PBN ------------------------------------------------------------------

function parsePbn(text: string): ImportedDeal {
  const val = (k: string): string | null => {
    const m = text.match(new RegExp(`\\[${k}\\s+"([^"]*)"\\]`, "i"));
    return m ? m[1] : null;
  };
  const dealStr = val("Deal");
  if (!dealStr) fail("No [Deal] tag found in the PBN");
  const m = dealStr!.trim().match(/^([NESW]):\s*(.+)$/i);
  if (!m) fail('The [Deal] tag must start with a seat, e.g. "N:..."');
  const startSeat = m![1].toUpperCase() as Seat;
  const handStrs = m![2].trim().split(/\s+/);
  if (handStrs.length !== 4) fail("The [Deal] tag needs four hands");
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  let seat = startSeat;
  for (const hs of handStrs) {
    hands[seat] = parseHandString(hs);
    seat = nextSeat(seat);
  }
  assertFullDeck(hands);

  const declarerStr = val("Declarer");
  const contractStr = val("Contract");
  if (!declarerStr || !contractStr) fail("PBN needs both [Declarer] and [Contract]");
  const declarer = declarerStr!.trim().toUpperCase() as Seat;
  if (!SEATS.includes(declarer)) fail(`Bad declarer "${declarerStr}"`);
  const { level, strain } = parseContract(contractStr!);
  const openingLeader = nextSeat(declarer);

  const playStr = val("Play");
  const playBody = playStr
    ? text.slice(text.indexOf(`[Play "${playStr}"]`) + `[Play "${playStr}"]`.length).split(/\[[A-Za-z]/)[0]
    : "";
  const playedCards = parsePlayCards(playBody);

  return { hands, contract: { level, strain, declarer }, dummy: partnerOf(declarer), openingLeader, playedCards, source: "pbn" };
}

// ---- typed fields --------------------------------------------------------

export interface HandFields {
  n: string; e: string; s: string; w: string;
  contract: string;
  declarer: string;
  plays?: string;
}

function parseFields(f: HandFields): ImportedDeal {
  const hands: Record<Seat, Card[]> = {
    N: parseHandString(f.n), E: parseHandString(f.e), S: parseHandString(f.s), W: parseHandString(f.w),
  };
  assertFullDeck(hands);
  const declarer = f.declarer.trim().toUpperCase() as Seat;
  if (!SEATS.includes(declarer)) fail(`Bad declarer "${f.declarer}" — use N, E, S or W`);
  const { level, strain } = parseContract(f.contract);
  const openingLeader = nextSeat(declarer);
  const playedCards = parsePlayCards(f.plays ?? "");
  return { hands, contract: { level, strain, declarer }, dummy: partnerOf(declarer), openingLeader, playedCards, source: "fields" };
}

// ---- entry point --------------------------------------------------------

export function importDeal(input: { format: "lin" | "pbn" | "fields"; text?: string; fields?: HandFields }): ImportedDeal {
  if (input.format === "fields") {
    if (!input.fields) fail("No hands supplied");
    return parseFields(input.fields!);
  }
  const text = (input.text ?? "").trim();
  if (!text) fail("Nothing to analyse — paste a deal first");
  if (input.format === "lin") return parseLin(text);
  return parsePbn(text);
}

/** Best-effort auto-detect for the paste box. */
export function detectFormat(text: string): "lin" | "pbn" {
  return /\|(md|pc|mb|pn)\|/i.test(text) || text.trim().startsWith("qx|") ? "lin" : "pbn";
}

export { STRAINS };

import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { dailyDealLimiter, dailyGuestLimiter } from "../rateLimit";
import { applyPlay, IllegalPlayError, initPlayState, isHandComplete, legalMoves, type PlayState } from "../bridge/playEngine";
import { chooseAutomatedCard } from "../bridge/defenseBot";
import { solveBoard } from "../bridge/doubleDummy";
import { analyzeDeal, type DealAnalysis } from "../bridge/analysis";
import { cardKey, makeDeck, SEATS, SUITS, type Card, type Contract, type Deal, type Seat, type Suit, type Trick, type TrickCard } from "../bridge/types";

// The deal of the day. One hand, seeded by the calendar date, that everyone
// plays as declarer — your tricks vs. double-dummy par, and vs. everyone else
// who held your cards. A streak for turning up. [Habit]

const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const SUIT_GLYPH: Record<Suit | "NT", string> = { S: "♠", H: "♥", D: "♦", C: "♣", NT: "NT" };

export function todayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(values: T[], rand: () => number): T[] {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
const hashKey = (s: string): number => {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
};

const HCP_BY_RANK: Record<number, number> = { 14: 4, 13: 3, 12: 2, 11: 1 };
const handHcp = (cards: Card[]): number => cards.reduce((n, c) => n + (HCP_BY_RANK[c.rank] ?? 0), 0);

/**
 * Pick a contract that this random North/South hand can plausibly attempt,
 * so the daily deal is "make it if you can", not "you were set four before
 * the first card". South always declares. This is a strength heuristic, not
 * a double-dummy guarantee — the odd misfit still slips through, and par
 * scoring covers it.
 */
function chooseNSContract(hands: Record<Seat, Card[]>): Contract {
  const ns = [...hands.N, ...hands.S];
  const combined = handHcp(hands.N) + handHcp(hands.S);
  const lenOf = (s: Suit): number => ns.filter((c) => c.suit === s).length;

  // Strongest 8+ card N/S fit, majors first; otherwise no-trumps.
  const fit = SUITS.filter((s) => lenOf(s) >= 8).sort((a, b) => {
    const major = (s: Suit) => (s === "S" || s === "H" ? 1 : 0);
    return major(b) - major(a) || lenOf(b) - lenOf(a);
  })[0];
  const minorFit = fit === "C" || fit === "D";
  // A weak minor fit still plays better in no-trumps for a game try.
  const strain: Suit | "NT" = fit && !(minorFit && combined < 27) ? fit : "NT";

  let level: Contract["level"];
  if (strain === "NT") level = combined >= 33 ? 6 : combined >= 25 ? 3 : combined >= 21 ? 2 : 1;
  else if (strain === "S" || strain === "H") level = combined >= 30 ? 6 : combined >= 24 ? 4 : combined >= 20 ? 3 : 2;
  else level = combined >= 29 ? 6 : combined >= 24 ? 5 : combined >= 20 ? 4 : 3;

  return { level, strain, declarer: "S" };
}

/** The deterministic Deal for a given YYYY-MM-DD, South always declaring. */
export function dealForDate(dateKey: string): Deal {
  const rand = seededRandom(hashKey(`bridgeguru-daily-${dateKey}`));
  const deck = shuffle(makeDeck(), rand);
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  SEATS.forEach((seat, i) => {
    hands[seat] = deck.slice(i * 13, i * 13 + 13).sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || b.rank - a.rank);
  });
  const contract = chooseNSContract(hands);
  return {
    hands,
    contract,
    dummy: "N",
    openingLeader: "W",
    decisionPoint: { type: "finesse", suit: contract.strain === "NT" ? "S" : contract.strain },
  };
}

export const contractLabel = (deal: Deal): string =>
  `${deal.contract.level}${SUIT_GLYPH[deal.contract.strain]} by ${SEAT_NAME[deal.contract.declarer]}`;

async function parTricks(deal: Deal): Promise<number> {
  const cands = await solveBoard(deal.hands, deal.contract.strain, deal.openingLeader, []);
  return 13 - Math.max(...cands.map((c) => c.tricksRemaining));
}

// ---- play state -----------------------------------------------------------

function restore(deal: Deal, playLog: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const p of playLog) applyPlay(state, deal, p.seat, p.card);
  return state;
}
const flatten = (state: PlayState): TrickCard[] => [...state.tricks.flatMap((t) => t.cards), ...state.currentTrick];

function driveBots(deal: Deal, state: PlayState) {
  while (!isHandComplete(state) && (state.turn === "E" || state.turn === "W")) {
    applyPlay(state, deal, state.turn, chooseAutomatedCard(state.turn, deal, state));
  }
}

export interface DailyPlayState {
  status: "in_progress" | "complete";
  contract: string;
  parTricks: number;
  yourHand: Card[];
  dummy: Card[];
  tricks: PlayState["tricks"];
  currentTrick: TrickCard[];
  legalCardKeys: string[];
  turn: Seat | null;
  nsWon: number;
  ewWon: number;
  tricksPlayed: number;
  tricksMade: number | null;
}

function publicState(deal: Deal, state: PlayState, row: { parTricks: number; tricksMade: number | null; status: string }): DailyPlayState {
  const complete = row.status === "complete";
  const nsWon = state.tricks.filter((t) => t.winner === "N" || t.winner === "S").length;
  return {
    status: complete ? "complete" : "in_progress",
    contract: contractLabel(deal),
    parTricks: row.parTricks,
    yourHand: complete ? deal.hands.S : state.remainingHands.S,
    dummy: complete ? deal.hands.N : state.remainingHands.N,
    tricks: state.tricks,
    currentTrick: state.currentTrick,
    legalCardKeys: !complete && (state.turn === "N" || state.turn === "S")
      ? legalMoves(state.remainingHands[state.turn], state.currentTrick).map(cardKey)
      : [],
    turn: complete ? null : state.turn,
    nsWon,
    ewWon: state.tricks.length - nsWon,
    tricksPlayed: state.tricks.length,
    tricksMade: row.tricksMade,
  };
}

// ---- streak + percentile ------------------------------------------------

async function streakFor(userId: string): Promise<number> {
  const rows = await prisma.dailyDealAttempt.findMany({
    where: { userId, status: "complete" },
    select: { dealDate: true },
    orderBy: { dealDate: "desc" },
    take: 400,
  });
  const days = new Set(rows.map((r) => r.dealDate));
  let streak = 0;
  const cursor = new Date();
  if (!days.has(todayKey(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  while (days.has(todayKey(cursor))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

async function percentileToday(dateKey: string, mine: number): Promise<{ beatPct: number | null; players: number }> {
  const all = await prisma.dailyDealAttempt.findMany({ where: { dealDate: dateKey, status: "complete" }, select: { tricksMade: true } });
  const players = all.length;
  if (players <= 1) return { beatPct: null, players };
  const worse = all.filter((a) => (a.tricksMade ?? 0) < mine).length;
  return { beatPct: Math.round((worse / (players - 1)) * 100), players };
}

// ---- API --------------------------------------------------------------------

export interface DailyLanding {
  date: string;
  contract: string;
  streak: number;
  playersToday: number;
  attempt: DailyPlayState | null;
}

export async function getDaily(userId: string): Promise<DailyLanding> {
  const date = todayKey();
  const deal = dealForDate(date);
  const [row, streak, byDate] = await Promise.all([
    prisma.dailyDealAttempt.findUnique({ where: { userId_dealDate: { userId, dealDate: date } } }),
    streakFor(userId),
    prisma.dailyDealAttempt.count({ where: { dealDate: date, status: "complete" } }),
  ]);
  return {
    date,
    contract: contractLabel(deal),
    streak,
    playersToday: byDate,
    attempt: row ? publicState(deal, restore(deal, row.playLog as unknown as TrickCard[]), row) : null,
  };
}

export async function startDaily(userId: string): Promise<DailyPlayState> {
  const limit = dailyDealLimiter.check(userId);
  if (!limit.allowed) throw new HttpError(429, `Slow down — try again in ${limit.retryAfterSeconds} seconds.`);
  const date = todayKey();
  const deal = dealForDate(date);

  const existing = await prisma.dailyDealAttempt.findUnique({ where: { userId_dealDate: { userId, dealDate: date } } });
  if (existing) return publicState(deal, restore(deal, existing.playLog as unknown as TrickCard[]), existing);

  const state = initPlayState(deal);
  driveBots(deal, state); // West leads, then North (dummy) — stop at South
  const par = await parTricks(deal);
  const row = await prisma.dailyDealAttempt.create({
    data: {
      userId,
      dealDate: date,
      contract: contractLabel(deal),
      parTricks: par,
      playLog: flatten(state) as unknown as Prisma.InputJsonValue,
    },
  });
  return publicState(deal, state, row);
}

export async function playDaily(userId: string, hand: "N" | "S", card: Card): Promise<DailyPlayState> {
  const limit = dailyDealLimiter.check(userId);
  if (!limit.allowed) throw new HttpError(429, `Slow down — try again in ${limit.retryAfterSeconds} seconds.`);
  const date = todayKey();
  const deal = dealForDate(date);
  const row = await prisma.dailyDealAttempt.findUnique({ where: { userId_dealDate: { userId, dealDate: date } } });
  if (!row) throw new HttpError(404, "Start today's deal first");
  if (row.status !== "in_progress") throw new HttpError(409, "You have already finished today's deal");

  const state = restore(deal, row.playLog as unknown as TrickCard[]);
  const seat: Seat = hand === "N" ? "N" : "S";
  try {
    applyPlay(state, deal, seat, card);
  } catch (e) {
    if (e instanceof IllegalPlayError) throw new HttpError(400, e.message);
    throw e;
  }
  driveBots(deal, state);
  const complete = isHandComplete(state);
  const tricksMade = complete ? state.tricks.filter((t) => t.winner === "N" || t.winner === "S").length : null;

  const saved = await prisma.dailyDealAttempt.updateMany({
    where: { id: row.id, status: "in_progress" },
    data: {
      playLog: flatten(state) as unknown as Prisma.InputJsonValue,
      tricksMade,
      status: complete ? "complete" : "in_progress",
      completedAt: complete ? new Date() : null,
    },
  });
  if (saved.count !== 1) throw new HttpError(409, "That move was already recorded");
  return publicState(deal, state, { parTricks: row.parTricks, tricksMade, status: complete ? "complete" : "in_progress" });
}

export interface DailyResult {
  date: string;
  contract: string;
  tricksMade: number;
  parTricks: number;
  target: number;
  outcome: string;
  beatPct: number | null;
  playersToday: number;
  streak: number;
  shareText: string;
}

export async function getDailyResult(userId: string): Promise<DailyResult> {
  const date = todayKey();
  const deal = dealForDate(date);
  const row = await prisma.dailyDealAttempt.findUnique({ where: { userId_dealDate: { userId, dealDate: date } } });
  if (!row || row.status !== "complete" || row.tricksMade === null) throw new HttpError(409, "Finish today's deal first");

  const { target, outcome, shareText } = describeResult(deal, date, row.tricksMade, row.parTricks);
  const [{ beatPct, players }, streak] = await Promise.all([percentileToday(date, row.tricksMade), streakFor(userId)]);
  const finalShare = [
    shareText,
    beatPct !== null ? `Beat ${beatPct}% of players who held my cards` : `First to finish today`,
    barsFor(row.tricksMade, row.parTricks),
    streak > 1 ? `🔥 ${streak}-day streak` : "",
  ].filter(Boolean).join("\n");
  return { date, contract: contractLabel(deal), tricksMade: row.tricksMade, parTricks: row.parTricks, target, outcome, beatPct, playersToday: players, streak, shareText: finalShare };
}

export interface DailyDealAnalysis {
  contract: string;
  tricks: Trick[];
  hands: Record<Seat, Card[]>;
  analysis: DealAnalysis;
}

/** "Walk through this deal": the finished daily hand, all four hands, and the
 *  double-dummy grade of every declarer/dummy decision — feeds ReplayAnalysis. */
export async function getDailyAnalysis(userId: string): Promise<DailyDealAnalysis> {
  const date = todayKey();
  const deal = dealForDate(date);
  const row = await prisma.dailyDealAttempt.findUnique({ where: { userId_dealDate: { userId, dealDate: date } } });
  if (!row || row.status !== "complete") throw new HttpError(409, "Finish today's deal first");
  const state = restore(deal, row.playLog as unknown as TrickCard[]);
  // The daily deal is always South's to declare — grade the N/S decisions.
  const analysis = await analyzeDeal(deal, state.tricks, { seats: ["N", "S"] });
  return { contract: contractLabel(deal), tricks: state.tricks, hands: deal.hands, analysis };
}

// ---- shared result phrasing ------------------------------------------------

const barsFor = (made: number, par: number): string =>
  Array.from({ length: 13 }, (_, i) => (i < made ? (i < par ? "🟩" : "🟦") : i < par ? "🟨" : "⬜")).join("");

function describeResult(deal: Deal, date: string, made: number, par: number) {
  const target = 6 + deal.contract.level;
  const vsPar = made - par;
  const outcome =
    vsPar > 0 ? `${made} tricks — ${vsPar} over double-dummy par`
    : vsPar === 0 ? `${made} tricks — matched double-dummy par`
    : `${made} tricks — ${-vsPar} under par`;
  const niceDate = new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const shareText = `BridgeGuru Deal · ${niceDate}\n${contractLabel(deal)} · ${outcome}`;
  return { target, outcome, shareText };
}

// ---- guest ("try the daily deal" logged out) -----------------------------

export interface GuestDailyState extends DailyPlayState {
  date: string;
  playLog: TrickCard[];
  guest: true;
  target: number;
  outcome: string | null;
  shareText: string | null;
}

function guestState(deal: Deal, state: PlayState, date: string, par: number): GuestDailyState {
  const complete = isHandComplete(state);
  const base = publicState(deal, state, { parTricks: par, tricksMade: complete ? state.tricks.filter((t) => t.winner === "N" || t.winner === "S").length : null, status: complete ? "complete" : "in_progress" });
  const made = base.tricksMade;
  const desc = made !== null ? describeResult(deal, date, made, par) : null;
  return {
    ...base,
    date,
    playLog: [...state.tricks.flatMap((t) => t.cards), ...state.currentTrick],
    guest: true,
    target: 6 + deal.contract.level,
    outcome: desc?.outcome ?? null,
    shareText: desc ? `${desc.shareText}\n${barsFor(made!, par)}` : null,
  };
}

export async function getGuestDaily(ip: string): Promise<{ date: string; contract: string; parTricks: number; state: GuestDailyState }> {
  if (!dailyGuestLimiter.check(ip).allowed) throw new HttpError(429, "Too many tries — come back in a bit.");
  const date = todayKey();
  const deal = dealForDate(date);
  const state = initPlayState(deal);
  driveBots(deal, state);
  const par = await parTricks(deal);
  return { date, contract: contractLabel(deal), parTricks: par, state: guestState(deal, state, date, par) };
}

export async function playGuestDaily(ip: string, playLog: TrickCard[], hand: "N" | "S", card: Card): Promise<GuestDailyState> {
  if (!dailyGuestLimiter.check(ip).allowed) throw new HttpError(429, "Too many tries — come back in a bit.");
  const date = todayKey();
  const deal = dealForDate(date);
  let state: PlayState;
  try {
    state = restore(deal, playLog);
  } catch {
    throw new HttpError(400, "That play sequence is not valid for today's deal.");
  }
  if (isHandComplete(state)) throw new HttpError(409, "This deal is already finished.");
  const seat: Seat = hand === "N" ? "N" : "S";
  try {
    applyPlay(state, deal, seat, card);
  } catch (e) {
    if (e instanceof IllegalPlayError) throw new HttpError(400, e.message);
    throw e;
  }
  driveBots(deal, state);
  const par = await parTricks(deal);
  return guestState(deal, state, date, par);
}

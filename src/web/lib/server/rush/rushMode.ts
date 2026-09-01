import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { rushLimiter } from "../rateLimit";
import { applyPlay, initPlayState, isHandComplete, legalMoves, type PlayState } from "../bridge/playEngine";
import { solveBoard } from "../bridge/doubleDummy";
import { cardKey, SEATS, type Card, type Deal, type Seat, type Suit, type Trick, type TrickCard } from "../bridge/types";
import { SKELETONS, ddBestCard, generateRatedDeal, type Skeleton } from "../bridge/dealGen";

// Rush: a whole deal, played from a mid-deal point to the end, one deal-drill
// at a time — declarer (you hold declarer + dummy, the real-bridge way every
// other live-play screen does it) or defence (you sit West; everyone else is
// a bot). Deals are cached as a double-dummy-optimal play line for the whole
// board (RushPosition.fullLine) so serving a fresh drill is instant: pick a
// random point along that line, hand off to you there, no live solving until
// you actually act. Each deal has its own timer sized to how much play is
// left; the session itself has none — you play deals back to back until you
// hit Stop. A deal's full card-by-card review (right/wrong + the double-dummy
// best card) is shown once it's over, and the next deal only starts when you
// ask for it.

export type RushMode = "declarer" | "defence";
const SECS_PER_CARD = 9;
const MIN_DEAL_SECONDS = 15;
// A fresh drill hands off somewhere in this trick range — "it can be the last
// trick, or the 8th or 10th, given a situation" — never from the top.
const START_TRICK_MIN = 7;
const START_TRICK_MAX = 12;

const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const SUIT_GLYPH: Record<Suit | "NT", string> = { S: "♠", H: "♥", D: "♦", C: "♣", NT: "NT" };
const partnerOf = (s: Seat): Seat => SEATS[(SEATS.indexOf(s) + 2) % 4];
const pairOf = (s: Seat): "NS" | "EW" => (s === "N" || s === "S" ? "NS" : "EW");

const skeletonsFor = (mode: RushMode): Skeleton[] =>
  SKELETONS.filter((s) => (mode === "defence" ? s.learnerSeat === "W" : s.learnerSeat === "S" || s.learnerSeat === "N"));

function bandFromScore(score: number): number {
  return Math.max(1, Math.min(5, Math.round(score)));
}

function restore(deal: Deal, playLog: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const p of playLog) applyPlay(state, deal, p.seat, p.card);
  return state;
}

// ---- position generation (slow; amortised into the cache) -----------------

interface BuiltPosition {
  mode: RushMode;
  band: number;
  themeSlug: string;
  dealData: Deal;
  seat: Seat;
  fullLine: TrickCard[];
}

/** Play a deal double-dummy from trick one to the very end, every seat. Slow
 *  (13 solves) — only ever run once per cached position, at build time. */
async function fullDDLine(deal: Deal): Promise<TrickCard[]> {
  const state = initPlayState(deal);
  let guard = 0;
  while (!isHandComplete(state) && guard++ < 52) {
    applyPlay(state, deal, state.turn, await ddBestCard(deal, state));
  }
  return state.tricks.flatMap((t) => t.cards);
}

async function buildOnePosition(mode: RushMode, seed: number): Promise<BuiltPosition | null> {
  const pool = skeletonsFor(mode);
  if (!pool.length) return null;
  const skeleton = pool[seed % pool.length];
  const rated = await generateRatedDeal(skeleton, seed * 7 + 13, { maxSeeds: 6 });
  const fullLine = await fullDDLine(rated.deal);
  return {
    mode,
    band: bandFromScore(rated.difficulty.score),
    themeSlug: skeleton.themeSlug,
    dealData: rated.deal,
    seat: skeleton.learnerSeat,
    fullLine,
  };
}

/**
 * Make sure the cache holds at least `want` positions for `mode`. Generates
 * at most `maxNew` this call (generation is seconds-per-position), so the
 * pool fills in over the first few rush sessions.
 */
export async function ensureRushPool(mode: RushMode, want = 12, maxNew = 4): Promise<number> {
  const have = await prisma.rushPosition.count({ where: { mode } });
  if (have >= want) return have;
  let made = 0;
  for (let i = 0; i < maxNew && have + made < want; i++) {
    const seed = Math.floor(Math.random() * 1_000_000);
    const built = await buildOnePosition(mode, seed);
    if (!built) continue;
    await prisma.rushPosition.create({
      data: {
        mode: built.mode,
        band: built.band,
        themeSlug: built.themeSlug,
        dealData: built.dealData as unknown as Prisma.InputJsonValue,
        seat: built.seat,
        fullLine: built.fullLine as unknown as Prisma.InputJsonValue,
      },
    });
    made += 1;
  }
  return have + made;
}

// ---- serving a deal-drill (fast) -------------------------------------------

type PositionRow = { id: string; mode: string; band: number; themeSlug: string; dealData: unknown; seat: string; fullLine: unknown };

async function pickPositionForBand(mode: RushMode, band: number, exclude: string[]): Promise<PositionRow | null> {
  // Prefer the exact band, then widen outwards; never repeat within a session
  // unless the pool is exhausted.
  for (const widen of [0, 1, 2, 3, 4]) {
    const rows = await prisma.rushPosition.findMany({
      where: { mode, band: { gte: band - widen, lte: band + widen }, id: { notIn: exclude } },
      take: 25,
    });
    if (rows.length) return rows[Math.floor(Math.random() * rows.length)] as PositionRow;
  }
  // Pool exhausted for this session — allow a repeat.
  const any = await prisma.rushPosition.findMany({ where: { mode }, take: 25 });
  return any.length ? (any[Math.floor(Math.random() * any.length)] as PositionRow) : null;
}

interface DecisionLog {
  seat: Seat;
  cardKey: string;
  /** You played a card that keeps the maximum double-dummy trick count
   *  (true even when every legal card does — see `mattered`). */
  correct: boolean;
  bestCardKeys: string[];
  trick: number;
  /** There was a real choice here: at least one legal card was worse. When
   *  false, every legal card scores the same double-dummy and "best" is
   *  meaningless — the drill shouldn't claim you nailed it or blew it. */
  mattered: boolean;
  /** Tricks this exact card gave away versus the best legal card (0 if you
   *  played one of the best). */
  lostTricks: number;
}

/** The deal-drill in progress, persisted on the session between plays. */
interface ActiveDeal {
  positionId: string;
  dealNumber: number;
  band: number;
  contract: string;
  dealData: Deal;
  /** Declarer mode: [declarer, dummy]. Defence mode: [West]. */
  learnerSeats: Seat[];
  /** Every card played so far this deal — the setup hand-off plus whatever's
   *  been played live since. */
  playLog: TrickCard[];
  decisions: DecisionLog[];
  startedAt: string;
  secondsBudget: number;
  /** Tricks your side can force from the hand-off point with perfect play,
   *  counting what it had already won by then — the deal's target. */
  parTricks: number;
  /** The trick you took over on, and every seat's cards as they stood then —
   *  the "here's the situation" recap for the result screen. */
  handoffTrick: number;
  handoffHands: Record<Seat, Card[]>;
}

export interface DealResult {
  positionId: string;
  dealNumber: number;
  band: number;
  contract: string;
  learnerSeats: Seat[];
  decisions: DecisionLog[];
  tricksWon: number;
  parTricks: number;
  points: number;
  finishedAt: string;
  /** Full recap: where you came in, the hands at that point, and every
   *  trick (all four cards + winner) played through to the end. */
  handoffTrick: number;
  handoffHands: Record<Seat, Card[]>;
  tricks: Trick[];
}

export interface RushDealView {
  positionId: string;
  dealNumber: number;
  band: number;
  contract: string;
  declarer: Seat;
  dummySeat: Seat;
  bottomSeat: Seat;
  learnerSeats: Seat[];
  /** Only your seat(s) + the exposed dummy — never a bot's hidden hand. */
  hands: Partial<Record<Seat, Card[]>>;
  remaining: Partial<Record<Seat, number>>;
  tricks: Trick[];
  currentTrick: TrickCard[];
  legalCardKeys: string[];
  turn: Seat | null;
  cardsToPlay: number;
  startedAt: string;
  secondsBudget: number;
  nsWon: number;
  ewWon: number;
}

export interface RushState {
  sessionId: string;
  mode: RushMode;
  status: "in_progress" | "finished";
  score: number;
  correct: number;
  attempted: number;
  dealsPlayed: number;
  bestStreak: number;
  /** The deal on the table right now — null between deals (see `dealResult`)
   *  or once the session is finished. */
  deal: RushDealView | null;
  /** Set once a deal finishes: its full card-by-card review, right there
   *  until you ask for the next deal (`nextRushDeal`). */
  dealResult: DealResult | null;
}

function learnerSeatsFor(mode: RushMode, seat: Seat): Seat[] {
  return mode === "declarer" ? [seat, partnerOf(seat)] : [seat];
}

/** Hand a fresh cached position off to the learner at a random mid-deal
 *  point. Instant — `fullLine` is already double-dummy-optimal, so this is
 *  just slicing it plus one solve for the par target. */
async function buildActiveDeal(posRow: PositionRow, mode: RushMode, dealNumber: number): Promise<ActiveDeal> {
  const deal = posRow.dealData as Deal;
  const fullLine = posRow.fullLine as TrickCard[];
  const seat = posRow.seat as Seat;
  const learnerSeats = learnerSeatsFor(mode, seat);
  const learnerSet = new Set(learnerSeats);

  const startTrick = START_TRICK_MIN + Math.floor(Math.random() * (START_TRICK_MAX - START_TRICK_MIN + 1));
  let idx = Math.min(52, (startTrick - 1) * 4);
  while (idx < 52 && !learnerSet.has(fullLine[idx].seat)) idx++;
  const setup = fullLine.slice(0, idx);

  const state = restore(deal, setup);
  const complete = isHandComplete(state);
  const learnerPair = pairOf(seat);
  let parTricks = state.tricks.filter((t) => pairOf(t.winner!) === learnerPair).length;
  let cardsLeft = 0;
  if (!complete) {
    // `state.turn` is guaranteed to be a learner seat here (idx was advanced
    // to exactly that) — the solve is from your side's perspective already.
    const leader = state.currentTrick.length ? state.currentTrick[0].seat : state.turn;
    const cands = await solveBoard(state.remainingHands, deal.contract.strain, leader, state.currentTrick);
    parTricks += Math.max(...cands.map((c) => c.tricksRemaining));
    cardsLeft = 13 - state.tricks.length;
  }

  return {
    positionId: posRow.id,
    dealNumber,
    band: posRow.band,
    contract: `${deal.contract.level}${SUIT_GLYPH[deal.contract.strain]} by ${SEAT_NAME[deal.contract.declarer]}`,
    dealData: deal,
    learnerSeats,
    playLog: setup,
    decisions: [],
    startedAt: new Date().toISOString(),
    secondsBudget: Math.max(MIN_DEAL_SECONDS, Math.round(cardsLeft * SECS_PER_CARD)),
    parTricks,
    handoffTrick: Math.min(13, state.tricks.length + 1),
    handoffHands: structuredClone(state.remainingHands),
  };
}

async function driveBots(deal: Deal, state: PlayState, learnerSet: Set<Seat>): Promise<void> {
  let guard = 0;
  while (!isHandComplete(state) && !learnerSet.has(state.turn) && guard++ < 40) {
    applyPlay(state, deal, state.turn, await ddBestCard(deal, state));
  }
}

function dealView(active: ActiveDeal): RushDealView {
  const state = restore(active.dealData, active.playLog);
  const learnerSet = new Set(active.learnerSeats);
  const dummySeat = active.dealData.dummy;
  const hands: Partial<Record<Seat, Card[]>> = {};
  for (const s of active.learnerSeats) hands[s] = state.remainingHands[s];
  if (!hands[dummySeat]) hands[dummySeat] = state.remainingHands[dummySeat]; // dummy is exposed by trick 7+
  const remaining: Partial<Record<Seat, number>> = {};
  for (const s of SEATS) if (!hands[s]) remaining[s] = state.remainingHands[s].length;
  const nsWon = state.tricks.filter((t) => t.winner === "N" || t.winner === "S").length;
  const turn = isHandComplete(state) ? null : state.turn;
  return {
    positionId: active.positionId,
    dealNumber: active.dealNumber,
    band: active.band,
    contract: active.contract,
    declarer: active.dealData.contract.declarer,
    dummySeat,
    bottomSeat: active.learnerSeats[0],
    learnerSeats: active.learnerSeats,
    hands,
    remaining,
    tricks: state.tricks,
    currentTrick: state.currentTrick,
    legalCardKeys: turn && learnerSet.has(turn) ? legalMoves(state.remainingHands[turn], state.currentTrick).map(cardKey) : [],
    turn,
    cardsToPlay: 13 - state.tricks.length,
    startedAt: active.startedAt,
    secondsBudget: active.secondsBudget,
    nsWon,
    ewWon: state.tricks.length - nsWon,
  };
}

type SessionRow = {
  id: string; userId: string; mode: string; score: number; correct: number; attempted: number;
  dealsPlayed: number; bestStreak: number; activeDeal: unknown; deals: unknown; status: string;
  startedAt: Date; finishedAt: Date | null;
};

function stateView(row: SessionRow, dealResult: DealResult | null): RushState {
  const active = row.activeDeal as ActiveDeal | null;
  return {
    sessionId: row.id,
    mode: row.mode as RushMode,
    status: row.status === "finished" ? "finished" : "in_progress",
    score: row.score,
    correct: row.correct,
    attempted: row.attempted,
    dealsPlayed: row.dealsPlayed,
    bestStreak: row.bestStreak,
    deal: active && row.status !== "finished" ? dealView(active) : null,
    dealResult,
  };
}

/** Band for the next deal, from how the last few went — same "ramps with you"
 *  feel as the old puzzle-storm level, now measured deal to deal. */
function nextBand(deals: DealResult[]): number {
  const recent = deals.slice(-3).flatMap((d) => d.decisions.filter((x) => x.mattered));
  if (!recent.length) return 1;
  const correct = recent.filter((x) => x.lostTricks === 0).length;
  return bandFromScore(1 + (correct / recent.length) * 4);
}

function longestCorrectRun(decisions: DecisionLog[]): number {
  let best = 0, cur = 0;
  for (const d of decisions) { cur = d.correct ? cur + 1 : 0; if (cur > best) best = cur; }
  return best;
}

// ---- session ----------------------------------------------------------------

export async function startRush(userId: string, mode: RushMode): Promise<RushState> {
  if (!rushLimiter.check(userId).allowed) throw new HttpError(429, "Slow down — too many rush actions.");
  if (mode !== "declarer" && mode !== "defence") throw new HttpError(400, "Unknown rush mode");

  await prisma.rushSession.updateMany({ where: { userId, status: "in_progress" }, data: { status: "abandoned" } });
  await ensureRushPool(mode, mode === "defence" ? 8 : 12);

  const first = await pickPositionForBand(mode, 1, []);
  if (!first) throw new HttpError(503, "Rush positions are still warming up — try again in a moment.");
  const active = await buildActiveDeal(first, mode, 1);

  const row = (await prisma.rushSession.create({
    data: { userId, mode, activeDeal: active as unknown as Prisma.InputJsonValue },
  })) as SessionRow;
  return stateView(row, null);
}

export async function getRush(userId: string, sessionId: string): Promise<RushState> {
  const row = (await prisma.rushSession.findFirst({ where: { id: sessionId, userId } })) as SessionRow | null;
  if (!row) throw new HttpError(404, "Rush session not found");
  const deals = (row.deals ?? []) as DealResult[];
  const dealResult = !row.activeDeal && row.status === "in_progress" && deals.length ? deals[deals.length - 1] : null;
  return stateView(row, dealResult);
}

/**
 * Play one card from the deal in progress, or — if `card` is null, the
 * client's per-deal timer having hit zero — end the deal right there. Grades
 * your card double-dummy, plays it, then auto-plays every non-learner seat
 * (`ddBestCard`, always cheap here: the drill only ever starts at trick 7+)
 * up to your next turn or the end of the deal. On the last card, files the
 * finished deal's review + score and clears the active deal — the caller
 * must call `nextRushDeal` to start another.
 */
export async function playRushCard(userId: string, sessionId: string, card: Card | null): Promise<RushState> {
  if (!rushLimiter.check(userId).allowed) throw new HttpError(429, "Slow down — too many rush actions.");
  const row = (await prisma.rushSession.findFirst({ where: { id: sessionId, userId } })) as SessionRow | null;
  if (!row) throw new HttpError(404, "Rush session not found");
  if (row.status !== "in_progress") throw new HttpError(409, "This rush is already finished");
  const active = row.activeDeal as ActiveDeal | null;
  if (!active) throw new HttpError(409, "Start the next deal first");

  const deal = active.dealData;
  const learnerSet = new Set(active.learnerSeats);
  const state = restore(deal, active.playLog);
  if (isHandComplete(state)) throw new HttpError(409, "That deal is already finished");

  // `card: null` is the client's own per-deal timer hitting zero — trusted
  // outright (this is a solo practice drill, not a graded exam; the worst a
  // learner gets from calling it early is skipping their own grading). A
  // server-side re-check against `startedAt` would just as often disagree
  // with the client's clock by a second or two and leave the timer stuck
  // showing 0:00 with nothing happening.
  const timedOut = card === null;
  const decisions = [...active.decisions];

  if (!timedOut) {
    if (!learnerSet.has(state.turn)) throw new HttpError(409, "It isn't your turn");
    const key = cardKey(card);
    const legal = legalMoves(state.remainingHands[state.turn], state.currentTrick);
    if (!legal.some((c) => cardKey(c) === key)) throw new HttpError(400, "That card isn't legal here");

    const seat = state.turn;
    const trick = state.tricks.length + 1;

    if (legal.length <= 1) {
      // Only one card you could play — not a decision, don't grade or log it.
      applyPlay(state, deal, seat, card);
    } else {
      const leader = state.currentTrick.length ? state.currentTrick[0].seat : state.turn;
      const cands = await solveBoard(state.remainingHands, deal.contract.strain, leader, state.currentTrick);
      const scores = cands.map((c) => c.tricksRemaining);
      const best = Math.max(...scores);
      const worst = Math.min(...scores);
      const bestCardKeys = cands.filter((c) => c.tricksRemaining === best).map((c) => cardKey(c.card));
      const played = cands.find((c) => cardKey(c.card) === key)?.tricksRemaining ?? best;

      applyPlay(state, deal, seat, card);
      decisions.push({
        seat, cardKey: key, bestCardKeys, trick,
        correct: bestCardKeys.includes(key),
        mattered: best !== worst,
        lostTricks: Math.max(0, best - played),
      });
    }
  }
  // Auto-play whatever's left: bots up to your next turn normally, or —
  // time's up — everyone, straight through to the end of the deal.
  await driveBots(deal, state, learnerSet);
  if (timedOut) {
    while (!isHandComplete(state)) applyPlay(state, deal, state.turn, await ddBestCard(deal, state));
  }

  const playLog = [...state.tricks.flatMap((t) => t.cards), ...state.currentTrick];

  if (!isHandComplete(state)) {
    const updated = (await prisma.rushSession.update({
      where: { id: row.id },
      data: { activeDeal: { ...active, playLog, decisions } as unknown as Prisma.InputJsonValue },
    })) as SessionRow;
    return stateView(updated, null);
  }

  // The deal just finished — its last cards (yours, plus whatever bots
  // played after) still need to reveal client-side before the review
  // screen appears, so build its final table view now, from the in-memory
  // state, rather than leaving `deal` null the instant `activeDeal` clears.
  const finishedDeal = dealView({ ...active, playLog, decisions });

  const learnerPair = pairOf(active.learnerSeats[0]);
  const tricksWon = state.tricks.filter((t) => pairOf(t.winner!) === learnerPair).length;
  // Only decisions that had a real choice count toward the "% right" and the
  // streak; a forced or no-difference card is neither a hit nor a miss.
  const realDecisions = decisions.filter((d) => d.mattered);
  const correctCount = realDecisions.filter((d) => d.lostTricks === 0).length;
  const points =
    decisions.reduce((n, d) => n + (d.lostTricks === 0 ? (d.mattered ? 10 + active.band * 2 : 2) : 0), 0) +
    (tricksWon >= active.parTricks ? 15 : 0);

  const result: DealResult = {
    positionId: active.positionId,
    dealNumber: active.dealNumber,
    band: active.band,
    contract: active.contract,
    learnerSeats: active.learnerSeats,
    decisions,
    tricksWon,
    parTricks: active.parTricks,
    points,
    finishedAt: new Date().toISOString(),
    handoffTrick: active.handoffTrick,
    handoffHands: active.handoffHands,
    tricks: state.tricks,
  };
  const deals = [...((row.deals ?? []) as DealResult[]), result];

  const updated = (await prisma.rushSession.update({
    where: { id: row.id },
    data: {
      activeDeal: Prisma.DbNull,
      deals: deals as unknown as Prisma.InputJsonValue,
      score: row.score + points,
      correct: row.correct + correctCount,
      attempted: row.attempted + realDecisions.length,
      dealsPlayed: row.dealsPlayed + 1,
      bestStreak: Math.max(row.bestStreak, longestCorrectRun(realDecisions.map((d) => ({ ...d, correct: d.lostTricks === 0 })))),
    },
  })) as SessionRow;
  return { ...stateView(updated, result), deal: finishedDeal };
}

export async function nextRushDeal(userId: string, sessionId: string): Promise<RushState> {
  if (!rushLimiter.check(userId).allowed) throw new HttpError(429, "Slow down — too many rush actions.");
  const row = (await prisma.rushSession.findFirst({ where: { id: sessionId, userId } })) as SessionRow | null;
  if (!row) throw new HttpError(404, "Rush session not found");
  if (row.status !== "in_progress") throw new HttpError(409, "This rush is already finished");
  if (row.activeDeal) throw new HttpError(409, "Finish the deal on the table first");

  const mode = row.mode as RushMode;
  const deals = (row.deals ?? []) as DealResult[];
  await ensureRushPool(mode, mode === "defence" ? 10 : 16, 2);
  const posRow = await pickPositionForBand(mode, nextBand(deals), deals.map((d) => d.positionId));
  if (!posRow) throw new HttpError(503, "Rush positions are still warming up — try again in a moment.");
  const active = await buildActiveDeal(posRow, mode, row.dealsPlayed + 1);

  const updated = (await prisma.rushSession.update({
    where: { id: row.id },
    data: { activeDeal: active as unknown as Prisma.InputJsonValue },
  })) as SessionRow;
  return stateView(updated, null);
}

export async function finishRush(userId: string, sessionId: string): Promise<RushState> {
  const row = (await prisma.rushSession.findFirst({ where: { id: sessionId, userId } })) as SessionRow | null;
  if (!row) throw new HttpError(404, "Rush session not found");
  if (row.status === "finished") return stateView(row, null);
  const updated = (await prisma.rushSession.update({
    where: { id: row.id },
    data: { status: "finished", finishedAt: new Date(), activeDeal: Prisma.DbNull },
  })) as SessionRow;
  return stateView(updated, null);
}

// ---- rush rating + landing --------------------------------------------------

export interface RushRating {
  mode: RushMode;
  rating: number;
  band: string;
  runs: number;
  dealsPlayed: number;
  accuracy: number;
}
function rushBand(r: number): string {
  if (r < 900) return "Warming up";
  if (r < 1050) return "Quick";
  if (r < 1200) return "Sharp";
  if (r < 1350) return "Fast hands";
  return "Lightning";
}
async function ratingFor(userId: string, mode: RushMode): Promise<RushRating> {
  const rows = await prisma.rushSession.findMany({
    where: { userId, mode, status: "finished", dealsPlayed: { gt: 0 } },
    orderBy: { finishedAt: "desc" },
    take: 10,
    select: { score: true, correct: true, attempted: true, dealsPlayed: true },
  });
  const attempted = rows.reduce((n, r) => n + r.attempted, 0);
  const correct = rows.reduce((n, r) => n + r.correct, 0);
  const dealsPlayed = rows.reduce((n, r) => n + r.dealsPlayed, 0);
  const score = rows.reduce((n, r) => n + r.score, 0);
  const accuracy = attempted ? correct / attempted : 0;
  const avgPerDeal = dealsPlayed ? score / dealsPlayed : 0;
  const rating = Math.round(1000 + (accuracy * 100 - 60) * 5 + (avgPerDeal - 15) * 2);
  return {
    mode,
    rating: Math.max(700, Math.min(1600, rating)),
    band: rushBand(rating),
    runs: await prisma.rushSession.count({ where: { userId, mode, status: "finished" } }),
    dealsPlayed,
    accuracy: Math.round(accuracy * 100) / 100,
  };
}

export interface RushLanding {
  ratings: RushRating[];
  poolReady: { declarer: number; defence: number };
}
export async function getRushLanding(userId: string): Promise<RushLanding> {
  const [declarer, defence, dPool, fPool] = await Promise.all([
    ratingFor(userId, "declarer"),
    ratingFor(userId, "defence"),
    prisma.rushPosition.count({ where: { mode: "declarer" } }),
    prisma.rushPosition.count({ where: { mode: "defence" } }),
  ]);
  return { ratings: [declarer, defence], poolReady: { declarer: dPool, defence: fPool } };
}

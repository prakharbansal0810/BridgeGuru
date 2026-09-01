import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { rushLimiter } from "../rateLimit";
import { applyPlay, initPlayState, legalMoves, type PlayState } from "../bridge/playEngine";
import type { Trick } from "../bridge/types";
import { solveBoard } from "../bridge/doubleDummy";
import { cardKey, type Card, type Deal, type Seat, type Suit, type TrickCard } from "../bridge/types";
import { SKELETONS, generateRatedDeal, driveToDecision, type Skeleton } from "../bridge/dealGen";

// Rush: a 3-minute sprint of one-decision positions that gets harder as you
// go. Two modes — declarer (you're on lead to the key play) and defence
// (you sit West). Positions are generated from the deal skeletons + solver,
// which is slow, so they are cached in RushPosition and reused: this is a
// reflex drill, not a fresh-deal drill. Scoring rewards speed and the
// difficulty band; a rush rating is the best of your recent runs.

export type RushMode = "declarer" | "defence";
export const RUSH_SECONDS = 180;
const GRACE_SECONDS = 20; // clock is client-side; allow slack against startedAt
const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const SUIT_GLYPH: Record<Suit | "NT", string> = { S: "♠", H: "♥", D: "♦", C: "♣", NT: "NT" };

const skeletonsFor = (mode: RushMode): Skeleton[] =>
  SKELETONS.filter((s) => (mode === "defence" ? s.learnerSeat === "W" : s.learnerSeat === "S" || s.learnerSeat === "N"));

function bandFromScore(score: number): number {
  return Math.max(1, Math.min(5, score));
}

// ---- position generation (slow; amortised into the cache) -----------------

interface BuiltPosition {
  mode: RushMode;
  band: number;
  themeSlug: string;
  dealData: Deal;
  playLog: TrickCard[];
  seat: Seat;
  decisionSuit: string;
  bestCardKeys: string[];
  worstLossTricks: number;
}

async function buildOnePosition(mode: RushMode, seed: number): Promise<BuiltPosition | null> {
  const pool = skeletonsFor(mode);
  if (!pool.length) return null;
  const skeleton = pool[seed % pool.length];
  const rated = await generateRatedDeal(skeleton, seed * 7 + 13, { maxSeeds: 6 });
  const setup = await driveToDecision(rated.deal, skeleton);
  if (!setup) return null;

  // Solve the decision position to get every optimal card + the worst loss.
  const state = initPlayState(rated.deal);
  for (const p of setup.playLog) applyPlay(state, rated.deal, p.seat, p.card);
  const leader = state.currentTrick.length ? state.currentTrick[0].seat : state.turn;
  const cands = await solveBoard(state.remainingHands, rated.deal.contract.strain, leader, state.currentTrick);
  if (cands.length < 2) return null;
  const best = Math.max(...cands.map((c) => c.tricksRemaining));
  const worst = Math.min(...cands.map((c) => c.tricksRemaining));
  const bestCardKeys = cands.filter((c) => c.tricksRemaining === best).map((c) => cardKey(c.card));

  return {
    mode,
    band: bandFromScore(rated.difficulty.score),
    themeSlug: skeleton.themeSlug,
    dealData: rated.deal,
    playLog: setup.playLog,
    seat: setup.decisionSeat,
    decisionSuit: setup.decisionSuit,
    bestCardKeys,
    worstLossTricks: Math.max(1, best - worst),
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
        playLog: built.playLog as unknown as Prisma.InputJsonValue,
        seat: built.seat,
        decisionSuit: built.decisionSuit,
        bestCardKeys: built.bestCardKeys as unknown as Prisma.InputJsonValue,
        worstLossTricks: built.worstLossTricks,
      },
    });
    made += 1;
  }
  return have + made;
}

// ---- serving a position (fast) -------------------------------------------

type PositionRow = {
  id: string; mode: string; band: number; themeSlug: string;
  dealData: unknown; playLog: unknown; seat: string; decisionSuit: string;
  bestCardKeys: unknown; worstLossTricks: number;
};

export interface RushPositionView {
  positionId: string;
  band: number;
  contract: string;
  seat: Seat;
  seatLabel: string;
  role: "declarer" | "dummy" | "defender";
  yourHand: Card[];
  dummy: { seat: Seat; cards: Card[] } | null;
  currentTrick: TrickCard[];
  tricksPlayed: number;
  legalCardKeys: string[];
  decisionSuit: string;
  prompt: string;
}

function restore(deal: Deal, playLog: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const p of playLog) applyPlay(state, deal, p.seat, p.card);
  return state;
}

function positionView(row: PositionRow): RushPositionView {
  const deal = row.dealData as Deal;
  const playLog = row.playLog as TrickCard[];
  const seat = row.seat as Seat;
  const state = restore(deal, playLog);
  const role: RushPositionView["role"] =
    seat === deal.contract.declarer ? "declarer" : seat === deal.dummy ? "dummy" : "defender";
  const dummyVisible = role !== "dummy"; // if learner *is* dummy we still show declarer's own hand as "yours"
  return {
    positionId: row.id,
    band: row.band,
    contract: `${deal.contract.level}${SUIT_GLYPH[deal.contract.strain]} by ${SEAT_NAME[deal.contract.declarer]}`,
    seat,
    seatLabel: SEAT_NAME[seat],
    role,
    yourHand: state.remainingHands[seat],
    dummy: dummyVisible ? { seat: deal.dummy, cards: state.remainingHands[deal.dummy] } : null,
    currentTrick: state.currentTrick,
    tricksPlayed: state.tricks.length,
    legalCardKeys: legalMoves(state.remainingHands[seat], state.currentTrick).map(cardKey),
    decisionSuit: row.decisionSuit,
    prompt:
      role === "defender"
        ? `You're West. Play the card that gives the defence the most tricks.`
        : `You're declarer. Play the card that brings home the most tricks.`,
  };
}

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

// ---- session ------------------------------------------------------------

type SessionRow = {
  id: string; userId: string; mode: string; score: number; correct: number;
  attempted: number; bestStreak: number; level: number;
  positionIds: unknown; answers: unknown; status: string; startedAt: Date; finishedAt: Date | null;
};
type AnswerLog = { positionId: string; cardKey: string; correct: boolean; band: number; points: number; ms: number };

export interface RushState {
  sessionId: string;
  mode: RushMode;
  status: "in_progress" | "finished";
  secondsTotal: number;
  secondsLeft: number;
  score: number;
  correct: number;
  attempted: number;
  streak: number;
  bestStreak: number;
  level: number;
  position: RushPositionView | null;
  lastAnswer: {
    correct: boolean;
    bestCards: string[];
    pointsAwarded: number;
    /** Your card + whatever the other seats played to finish that trick, in
     *  play order, so the client can show the trick complete before moving on. */
    trick: TrickCard[];
    trickWinner: Seat;
  } | null;
}

/** Play `card` from the decision seat, then auto-play sensible legal cards for
 *  the seats that act after them, and return the finished trick. Cosmetic only
 *  — the drill grades the one card; this just lets the learner watch the trick
 *  resolve. */
function completeTrick(deal: Deal, playLog: TrickCard[], seat: Seat, card: Card): Trick {
  const state = restore(deal, playLog);
  applyPlay(state, deal, seat, card);
  let guard = 0;
  while (state.currentTrick.length > 0 && guard++ < 4) {
    const turn = state.turn;
    const opts = legalMoves(state.remainingHands[turn], state.currentTrick);
    const pick = [...opts].sort((a, b) => a.rank - b.rank)[0]; // follow low / discard low
    applyPlay(state, deal, turn, pick);
  }
  return state.tricks[state.tricks.length - 1];
}

function secondsLeft(row: SessionRow): number {
  const elapsed = (Date.now() - row.startedAt.getTime()) / 1000;
  return Math.max(0, Math.round(RUSH_SECONDS - elapsed));
}
function expired(row: SessionRow): boolean {
  return (Date.now() - row.startedAt.getTime()) / 1000 > RUSH_SECONDS + GRACE_SECONDS;
}

async function currentStreak(answers: AnswerLog[]): Promise<number> {
  let s = 0;
  for (let i = answers.length - 1; i >= 0; i--) {
    if (answers[i].correct) s += 1;
    else break;
  }
  return s;
}

function stateView(row: SessionRow, position: RushPositionView | null, lastAnswer: RushState["lastAnswer"]): RushState {
  const answers = (row.answers ?? []) as AnswerLog[];
  let streak = 0;
  for (let i = answers.length - 1; i >= 0; i--) { if (answers[i].correct) streak += 1; else break; }
  return {
    sessionId: row.id,
    mode: row.mode as RushMode,
    status: row.status === "finished" ? "finished" : "in_progress",
    secondsTotal: RUSH_SECONDS,
    secondsLeft: row.status === "finished" ? 0 : secondsLeft(row),
    score: row.score,
    correct: row.correct,
    attempted: row.attempted,
    streak,
    bestStreak: row.bestStreak,
    level: row.level,
    position: row.status === "finished" ? null : position,
    lastAnswer,
  };
}

export async function startRush(userId: string, mode: RushMode): Promise<RushState> {
  if (!rushLimiter.check(userId).allowed) throw new HttpError(429, "Slow down — too many rush actions.");
  if (mode !== "declarer" && mode !== "defence") throw new HttpError(400, "Unknown rush mode");

  await prisma.rushSession.updateMany({ where: { userId, status: "in_progress" }, data: { status: "abandoned" } });
  await ensureRushPool(mode, mode === "defence" ? 8 : 12);

  const first = await pickPositionForBand(mode, 1, []);
  if (!first) throw new HttpError(503, "Rush positions are still warming up — try again in a moment.");

  const row = await prisma.rushSession.create({
    data: { userId, mode, level: 1, positionIds: [first.id] as unknown as Prisma.InputJsonValue },
  });
  return stateView(row as SessionRow, positionView(first), null);
}

export async function getRush(userId: string, sessionId: string): Promise<RushState> {
  const row = (await prisma.rushSession.findFirst({ where: { id: sessionId, userId } })) as SessionRow | null;
  if (!row) throw new HttpError(404, "Rush session not found");
  if (row.status === "finished") return stateView(row, null, null);
  const ids = (row.positionIds ?? []) as string[];
  const currentId = ids[ids.length - 1];
  const pos = currentId ? ((await prisma.rushPosition.findUnique({ where: { id: currentId } })) as PositionRow | null) : null;
  return stateView(row, pos ? positionView(pos) : null, null);
}

export async function answerRush(userId: string, sessionId: string, card: Card): Promise<RushState> {
  if (!rushLimiter.check(userId).allowed) throw new HttpError(429, "Slow down — too many rush actions.");
  const row = (await prisma.rushSession.findFirst({ where: { id: sessionId, userId } })) as SessionRow | null;
  if (!row) throw new HttpError(404, "Rush session not found");
  if (row.status !== "in_progress") throw new HttpError(409, "This rush is already finished");

  const ids = [...((row.positionIds ?? []) as string[])];
  const answers = [...((row.answers ?? []) as AnswerLog[])];
  const currentId = ids[ids.length - 1];
  const posRow = (await prisma.rushPosition.findUnique({ where: { id: currentId } })) as PositionRow | null;
  if (!posRow) throw new HttpError(410, "That rush position is gone");

  if (expired(row)) {
    const finished = await finishRush(userId, sessionId);
    return finished;
  }

  const best = (posRow.bestCardKeys ?? []) as string[];
  const key = cardKey(card);
  // Validate the card was legal from the position.
  const view = positionView(posRow);
  if (!view.legalCardKeys.includes(key)) throw new HttpError(400, "That card isn't legal here");

  const correct = best.includes(key);
  const points = correct ? 10 + posRow.band * 2 + posRow.worstLossTricks * 3 : 0;
  answers.push({ positionId: currentId, cardKey: key, correct, band: posRow.band, points, ms: 0 });

  // Finish the trick the learner just played into, to show it resolving.
  const finishedTrick = completeTrick(
    posRow.dealData as Deal,
    posRow.playLog as TrickCard[],
    view.seat,
    card,
  );

  const streak = await currentStreak(answers);
  const level = correct
    ? Math.min(5, 1 + Math.floor(streak / 3))
    : Math.max(1, row.level - 1);

  // Serve the next position (unless time is up).
  const timeLeft = secondsLeft(row);
  let nextView: RushPositionView | null = null;
  if (timeLeft > 0) {
    await ensureRushPool(row.mode as RushMode, row.mode === "defence" ? 10 : 16, 2);
    const next = await pickPositionForBand(row.mode as RushMode, level, ids);
    if (next) {
      ids.push(next.id);
      nextView = positionView(next);
    }
  }

  const updated = (await prisma.rushSession.update({
    where: { id: row.id },
    data: {
      score: row.score + points,
      correct: row.correct + (correct ? 1 : 0),
      attempted: row.attempted + 1,
      bestStreak: Math.max(row.bestStreak, streak),
      level,
      positionIds: ids as unknown as Prisma.InputJsonValue,
      answers: answers as unknown as Prisma.InputJsonValue,
      status: timeLeft > 0 && nextView ? "in_progress" : "finished",
      finishedAt: timeLeft > 0 && nextView ? null : new Date(),
    },
  })) as SessionRow;

  return stateView(updated, nextView, {
    correct,
    bestCards: best,
    pointsAwarded: points,
    trick: finishedTrick.cards,
    trickWinner: finishedTrick.winner ?? finishedTrick.cards[0].seat,
  });
}

export async function finishRush(userId: string, sessionId: string): Promise<RushState> {
  const row = (await prisma.rushSession.findFirst({ where: { id: sessionId, userId } })) as SessionRow | null;
  if (!row) throw new HttpError(404, "Rush session not found");
  if (row.status === "finished") return stateView(row, null, null);
  const updated = (await prisma.rushSession.update({
    where: { id: row.id },
    data: { status: "finished", finishedAt: new Date() },
  })) as SessionRow;
  return stateView(updated, null, null);
}

// ---- rush rating + landing --------------------------------------------------

export interface RushRating {
  mode: RushMode;
  rating: number;
  band: string;
  bestScore: number;
  runs: number;
  recentScores: number[];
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
    where: { userId, mode, status: "finished" },
    orderBy: { finishedAt: "desc" },
    take: 10,
    select: { score: true },
  });
  const scores = rows.map((r) => r.score);
  const best = scores.length ? Math.max(...scores) : 0;
  const avgTop3 = scores.slice(0, 3);
  const basis = avgTop3.length ? avgTop3.reduce((a, b) => a + b, 0) / avgTop3.length : 0;
  const rating = Math.round(1000 + (basis - 40) * 6);
  return {
    mode,
    rating: Math.max(700, Math.min(1600, rating)),
    band: rushBand(rating),
    bestScore: best,
    runs: await prisma.rushSession.count({ where: { userId, mode, status: "finished" } }),
    recentScores: scores.slice(0, 5),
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

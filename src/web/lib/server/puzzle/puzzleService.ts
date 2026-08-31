import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { puzzleCreateLimiter } from "../rateLimit";
import { applyPlay, initPlayState, isHandComplete, legalMoves, type PlayState } from "../bridge/playEngine";
import { solveBoard } from "../bridge/doubleDummy";
import { cardKey, SEATS, SUITS, type Card, type Deal, type Seat, type Suit, type TrickCard } from "../bridge/types";
import { SKELETONS, generateRatedDeal, driveToDecision } from "../bridge/dealGen";

// Shareable one-decision puzzles. A creator turns any position into a public
// link + iframe embed; the double-dummy answer is solved once at creation.
// The solve page needs no login.

const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const SUIT_GLYPH: Record<Suit | "NT", string> = { S: "♠", H: "♥", D: "♦", C: "♣", NT: "NT" };
const SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function makeSlug(): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += SLUG_ALPHABET[Math.floor(Math.random() * SLUG_ALPHABET.length)];
  return s;
}

function replay(deal: Deal, playLog: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const p of playLog) applyPlay(state, deal, p.seat, p.card);
  return state;
}

function validateDeal(raw: unknown): Deal {
  const d = raw as Deal;
  if (!d || typeof d !== "object" || !d.hands || !d.contract) throw new HttpError(400, "Bad deal");
  const all = SEATS.flatMap((s) => d.hands[s] ?? []);
  if (all.length !== 52) throw new HttpError(400, "Deal must have 52 cards");
  if (!SEATS.includes(d.contract.declarer) || !d.dummy || !d.openingLeader) throw new HttpError(400, "Bad contract");
  return d;
}

function validateLog(deal: Deal, raw: unknown): TrickCard[] {
  if (!Array.isArray(raw)) throw new HttpError(400, "Bad play log");
  const state = initPlayState(deal);
  for (const entry of raw as TrickCard[]) {
    const { seat, card } = entry ?? ({} as TrickCard);
    if (!SEATS.includes(seat) || !card || !SUITS.includes(card.suit) || typeof card.rank !== "number") {
      throw new HttpError(400, "Bad play-log entry");
    }
    try {
      applyPlay(state, deal, seat, card);
    } catch {
      throw new HttpError(400, "Play log does not replay cleanly");
    }
  }
  return [...state.tricks.flatMap((t) => t.cards), ...state.currentTrick];
}

/** Solve the decision position: every optimal card + what the worst legal card costs. */
async function solveDecision(deal: Deal, playLog: TrickCard[], seat: Seat) {
  const state = replay(deal, playLog);
  if (isHandComplete(state)) throw new HttpError(400, "The position is already over");
  if (state.turn !== seat) throw new HttpError(400, `It is ${SEAT_NAME[state.turn]}'s turn, not ${SEAT_NAME[seat]}'s`);
  const leader = state.currentTrick.length ? state.currentTrick[0].seat : state.turn;
  const cands = await solveBoard(state.remainingHands, deal.contract.strain, leader, state.currentTrick);
  if (cands.length < 2) throw new HttpError(400, "No real decision here — only one legal card");
  const best = Math.max(...cands.map((c) => c.tricksRemaining));
  const worst = Math.min(...cands.map((c) => c.tricksRemaining));
  return {
    bestCardKeys: cands.filter((c) => c.tricksRemaining === best).map((c) => cardKey(c.card)),
    worstLossTricks: Math.max(1, best - worst),
  };
}

const contractOf = (deal: Deal) =>
  `${deal.contract.level}${SUIT_GLYPH[deal.contract.strain]} by ${SEAT_NAME[deal.contract.declarer]}`;

export interface CreatePuzzleInput {
  title: string;
  source: "analyse" | "rush" | "defence" | "custom";
  dealData: unknown;
  playLog: unknown;
  seat: string;
  /** Instructor only: hand this puzzle to one of their active students. */
  assignToLearnerId?: string;
}

/** Guard an instructor→student assignment: the caller must have an active
 *  booking with the target learner. Returns the validated learner id. */
async function validateAssignee(instructorId: string, learnerId: string): Promise<string> {
  const booking = await prisma.booking.findFirst({
    where: { instructorId, learnerId, status: "active" },
    select: { id: true },
  });
  if (!booking) throw new HttpError(403, "You can only assign a puzzle to one of your active students");
  return learnerId;
}

export async function createPuzzle(userId: string, input: CreatePuzzleInput, opts: { isInstructor?: boolean } = {}) {
  if (!puzzleCreateLimiter.check(userId).allowed) throw new HttpError(429, "Too many puzzles — try again later.");
  const title = (input.title ?? "").trim().slice(0, 120) || "Untitled puzzle";
  const deal = validateDeal(input.dealData);
  const seat = input.seat as Seat;
  if (!SEATS.includes(seat)) throw new HttpError(400, "Bad seat");
  const playLog = validateLog(deal, input.playLog);
  const { bestCardKeys, worstLossTricks } = await solveDecision(deal, playLog, seat);

  let assignedToId: string | null = null;
  if (input.assignToLearnerId) {
    if (!opts.isInstructor) throw new HttpError(403, "Only an instructor can assign a puzzle");
    assignedToId = await validateAssignee(userId, input.assignToLearnerId);
  }

  const role = seat === deal.contract.declarer || seat === deal.dummy ? "declarer" : "defender";
  const prompt = role === "defender"
    ? "You're on defence. Which card gives your side the most tricks?"
    : "You're declarer. Which card brings home the most tricks?";

  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = makeSlug();
    try {
      const row = await prisma.puzzle.create({
        data: {
          slug, creatorId: userId, title, source: input.source, assignedToId,
          dealData: deal as unknown as Prisma.InputJsonValue,
          playLog: playLog as unknown as Prisma.InputJsonValue,
          seat, bestCardKeys: bestCardKeys as unknown as Prisma.InputJsonValue,
          worstLossTricks, prompt,
        },
      });
      return publicView(row, { includeAnswer: true });
    } catch (e) {
      if (attempt === 4) throw e; // slug collision, vanishingly unlikely
    }
  }
  throw new HttpError(500, "Could not allocate a puzzle link");
}

/** Generate a fresh rated one-decision position and save it straight as a puzzle. */
export async function createGeneratedPuzzle(userId: string, mode: "declarer" | "defence") {
  if (!puzzleCreateLimiter.check(userId).allowed) throw new HttpError(429, "Too many puzzles — try again later.");
  const pool = SKELETONS.filter((s) => (mode === "defence" ? s.learnerSeat === "W" : s.learnerSeat === "S" || s.learnerSeat === "N"));
  if (!pool.length) throw new HttpError(400, "No skeletons for that mode");

  for (let i = 0; i < 6; i++) {
    const skeleton = pool[Math.floor(Math.random() * pool.length)];
    const seed = Math.floor(Math.random() * 1_000_000);
    const rated = await generateRatedDeal(skeleton, seed, { maxSeeds: 6 });
    const setup = await driveToDecision(rated.deal, skeleton);
    if (!setup) continue;
    return createPuzzle(userId, {
      title: `${skeleton.title} · ${contractOf(rated.deal)}`,
      source: mode === "defence" ? "defence" : "custom",
      dealData: rated.deal,
      playLog: setup.playLog,
      seat: setup.decisionSeat,
    });
  }
  throw new HttpError(503, "Couldn't build a fresh puzzle just now — try again.");
}

type Row = {
  id: string; slug: string; creatorId: string; title: string; source: string;
  dealData: unknown; playLog: unknown; seat: string; bestCardKeys: unknown;
  worstLossTricks: number; prompt: string; solveCount: number; solvedCount: number; createdAt: Date;
};

export interface PublicPuzzle {
  slug: string;
  title: string;
  prompt: string;
  contract: string;
  seat: Seat;
  seatLabel: string;
  role: "declarer" | "defender";
  yourHand: Card[];
  dummy: { seat: Seat; cards: Card[] } | null;
  currentTrick: TrickCard[];
  tricksPlayed: number;
  legalCardKeys: string[];
  solveCount: number;
  solvedCount: number;
  createdAt: string;
  // creator-only
  bestCards?: string[];
}

function publicView(row: Row, opts: { includeAnswer?: boolean } = {}): PublicPuzzle {
  const deal = row.dealData as Deal;
  const seat = row.seat as Seat;
  const state = replay(deal, row.playLog as TrickCard[]);
  const isDummySeat = seat === deal.dummy;
  const role = seat === deal.contract.declarer || seat === deal.dummy ? "declarer" : "defender";
  return {
    slug: row.slug,
    title: row.title,
    prompt: row.prompt,
    contract: contractOf(deal),
    seat,
    seatLabel: SEAT_NAME[seat],
    role,
    yourHand: state.remainingHands[seat],
    dummy: isDummySeat ? null : { seat: deal.dummy, cards: state.remainingHands[deal.dummy] },
    currentTrick: state.currentTrick,
    tricksPlayed: state.tricks.length,
    legalCardKeys: legalMoves(state.remainingHands[seat], state.currentTrick).map(cardKey),
    solveCount: row.solveCount,
    solvedCount: row.solvedCount,
    createdAt: row.createdAt.toISOString(),
    ...(opts.includeAnswer ? { bestCards: row.bestCardKeys as string[] } : {}),
  };
}

export async function getPublicPuzzle(slug: string): Promise<PublicPuzzle> {
  const row = (await prisma.puzzle.findUnique({ where: { slug } })) as Row | null;
  if (!row) throw new HttpError(404, "Puzzle not found");
  return publicView(row);
}

export async function solvePuzzle(
  slug: string,
  card: Card,
  solverId?: string,
): Promise<{ correct: boolean; bestCards: string[]; tricksLost: number }> {
  const row = (await prisma.puzzle.findUnique({ where: { slug } })) as (Row & { assignedToId: string | null; assigneeSolvedAt: Date | null }) | null;
  if (!row) throw new HttpError(404, "Puzzle not found");
  const view = publicView(row);
  const key = cardKey(card);
  if (!view.legalCardKeys.includes(key)) throw new HttpError(400, "That card isn't legal here");
  const best = row.bestCardKeys as string[];
  const correct = best.includes(key);
  // If the assigned learner is the one solving it (signed in) and gets it
  // right, stamp the first-correct-solve so their instructor sees it landed.
  const stampAssignee = correct && !row.assigneeSolvedAt && solverId != null && solverId === row.assignedToId;
  await prisma.puzzle.update({
    where: { id: row.id },
    data: {
      solveCount: { increment: 1 },
      solvedCount: { increment: correct ? 1 : 0 },
      ...(stampAssignee ? { assigneeSolvedAt: new Date() } : {}),
    },
  });
  return { correct, bestCards: best, tricksLost: correct ? 0 : row.worstLossTricks };
}

export interface MyPuzzle {
  slug: string;
  title: string;
  source: string;
  contract: string;
  solveCount: number;
  solvedCount: number;
  createdAt: string;
}
export interface AssignedPuzzle {
  slug: string;
  title: string;
  contract: string;
  assignedBy: string;
  solved: boolean;
  createdAt: string;
}
export interface MyPuzzlesResult {
  puzzles: MyPuzzle[];
  assigned: AssignedPuzzle[];
}

export async function listMyPuzzles(userId: string): Promise<MyPuzzlesResult> {
  const [mineRows, assignedRows] = await Promise.all([
    prisma.puzzle.findMany({ where: { creatorId: userId }, orderBy: { createdAt: "desc" }, take: 100 }) as unknown as Promise<Row[]>,
    prisma.puzzle.findMany({
      where: { assignedToId: userId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { creator: { select: { displayName: true } } },
    }) as unknown as Promise<(Row & { assigneeSolvedAt: Date | null; creator: { displayName: string } })[]>,
  ]);
  return {
    puzzles: mineRows.map((r) => ({
      slug: r.slug,
      title: r.title,
      source: r.source,
      contract: contractOf(r.dealData as Deal),
      solveCount: r.solveCount,
      solvedCount: r.solvedCount,
      createdAt: r.createdAt.toISOString(),
    })),
    assigned: assignedRows.map((r) => ({
      slug: r.slug,
      title: r.title,
      contract: contractOf(r.dealData as Deal),
      assignedBy: r.creator.displayName,
      solved: r.assigneeSolvedAt != null,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

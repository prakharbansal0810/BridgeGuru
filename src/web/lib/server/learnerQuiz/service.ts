import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { placementDealLimiter } from "../rateLimit";
import { buildPlacementDeal } from "../bridge/dealBuilder";
import { applyPlay, IllegalPlayError, initPlayState, isHandComplete, legalMoves, type PlayState } from "../bridge/playEngine";
import { chooseDefenseCard } from "../bridge/defenseBot";
import { evaluateDecisionPoint, type DecisionStatus } from "../bridge/decisionPoint";
import { analyzeDeal, type DealAnalysis } from "../bridge/analysis";
import { cardKey, type Card, type Deal, type Seat, type TrickCard } from "../bridge/types";
import { BRAND_NAME } from "@/lib/brand";

type Difficulty = "foundation" | "developing" | "advanced";
function nextDifficulty(level: string | null): Difficulty {
  if (level === "competitive") return "advanced";
  if (level === "improver") return "developing";
  return "foundation";
}

export function getAssessmentOverview() {
  return { mode: "adaptive_deal", title: "Adaptive deal assessment", description: `Play a freshly constructed deal. ${BRAND_NAME} observes legal play, declarer planning and a key decision to recommend your starting point.` };
}

export async function startAssessment(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { learnerLevel: true } });
  if (!user) throw new HttpError(404, "User not found");
  const limit = placementDealLimiter.check(userId);
  if (!limit.allowed) throw new HttpError(429, `Too many placement attempts. Try again in ${limit.retryAfterSeconds} seconds.`);
  const difficulty = nextDifficulty(user.learnerLevel);
  const deal = buildPlacementDeal();
  const state = initPlayState(deal);
  applyPlay(state, deal, "W", chooseDefenseCard("W", deal, state));
  const assessment = await prisma.$transaction(async (tx) => {
    await tx.placementAssessment.deleteMany({ where: { userId, status: "deal_in_progress" } });
    return tx.placementAssessment.create({ data: { userId, difficulty, dealData: deal as unknown as Prisma.InputJsonValue, playLog: flatten(state) as unknown as Prisma.InputJsonValue, currentTurn: state.turn, decisionPointStatus: "pending" } });
  });
  return toPublicState(assessment);
}

function restoreState(deal: Deal, playLog: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const play of playLog) applyPlay(state, deal, play.seat, play.card);
  return state;
}
function flatten(state: PlayState): TrickCard[] { return [...state.tricks.flatMap((trick) => trick.cards), ...state.currentTrick]; }
function recommendation(level: string | null, decision: DecisionStatus | null) {
  if (level === "competitive") return { title: "Decision-making in complete deals", concepts: ["Finesse timing", "Entry management", "Declarer planning"] };
  if (level === "improver" && decision === "correct") return { title: "Developing declarer technique", concepts: ["Timing the finesse", "Counting winners", "Managing entries"] };
  if (level === "improver") return { title: "Declarer planning fundamentals", concepts: ["Recognising a finesse", "Establishing winners", "Planning before playing"] };
  return { title: "Bridge foundations", concepts: ["Following suit", "Trick winners", "Declarer and dummy"] };
}
function resultFor(difficulty: Difficulty, decision: DecisionStatus, tricks: number): "beginner" | "improver" | "competitive" {
  if (decision === "correct" && tricks >= 9 && difficulty !== "foundation") return "competitive";
  if (decision === "correct" || tricks >= 7 || difficulty === "advanced") return "improver";
  return "beginner";
}

function toPublicState(row: { id: string; status: string; difficulty: string; dealData: unknown; playLog: unknown; decisionPointStatus: string | null; declarerTricksWon: number | null; resultLevel: string | null }) {
  const deal = row.dealData as Deal;
  const state = restoreState(deal, row.playLog as TrickCard[]);
  const completed = row.status === "completed";
  // Mid-deal, "hands" means "what's left to play" (state.remainingHands
  // — legal-move checking and the live hand rows both need exactly that).
  // Once completed there's nothing left to play (every remainingHands is
  // trivially empty), so a completed deal's own value here isn't the
  // remaining hands at all — it's each seat's full original 13 cards
  // (deal.hands), which the replay needs to reconstruct "what was
  // actually available at each point" (see remainingHandAt, _shared.tsx).
  const hands = completed ? deal.hands : { N: state.remainingHands.N, S: state.remainingHands.S };
  return {
    status: row.status, assessmentId: row.id, difficulty: row.difficulty, contract: "3NT by South", turn: state.turn,
    hands,
    tricks: state.tricks, currentTrick: state.currentTrick,
    legalCardKeys: state.turn === "N" || state.turn === "S" ? legalMoves(state.remainingHands[state.turn], state.currentTrick).map(cardKey) : [],
    decisionPointStatus: row.decisionPointStatus, declarerTricksWon: row.declarerTricksWon, resultLevel: row.resultLevel,
    recommendation: completed ? recommendation(row.resultLevel, row.decisionPointStatus as DecisionStatus) : null,
  };
}

export async function getPlacementState(userId: string) {
  const row = await prisma.placementAssessment.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } });
  return row ? toPublicState(row) : null;
}

export interface PastAssessmentSummary {
  id: string;
  difficulty: string;
  resultLevel: string | null;
  declarerTricksWon: number | null;
  completedAt: string;
}

/**
 * Every completed assessment this learner has ever finished, most recent
 * first — small and unpaginated, matching every other list endpoint in
 * this app (bookings, sessions, message threads: none of them paginate
 * either). Completed rows are never deleted (only a still-in-progress one
 * gets cleared out, on starting a new attempt — see startAssessment), so
 * this is a real history, not just "the last one."
 */
export async function listPastAssessments(userId: string): Promise<PastAssessmentSummary[]> {
  const rows = await prisma.placementAssessment.findMany({
    where: { userId, status: "completed" },
    orderBy: { completedAt: "desc" },
    select: { id: true, difficulty: true, resultLevel: true, declarerTricksWon: true, completedAt: true },
  });
  return rows.map((row) => ({ ...row, completedAt: (row.completedAt as Date).toISOString() }));
}

/**
 * One specific past assessment's public result state — the same shape
 * `getPlacementState` returns, scoped so a learner can only ever reach
 * their own attempts (matches playPlacementCard's own ownership check).
 * Used by the history detail page to revisit a completed board without
 * retaking the assessment.
 */
export async function getAssessmentResult(userId: string, assessmentId: string) {
  const row = await prisma.placementAssessment.findFirst({ where: { id: assessmentId, userId } });
  if (!row) throw new HttpError(404, "Placement attempt not found");
  if (row.status !== "completed") throw new HttpError(409, "This deal isn't finished yet");
  return toPublicState(row);
}

/**
 * A completed assessment's trick-by-trick "what was actually optimal"
 * analysis — computed on first request (a real, multi-second double-dummy
 * solve; see analysis.ts's own comment) and cached on the row from then
 * on, so a second view of the same result screen never re-solves it.
 * Defaults to the learner's most recent completed assessment when
 * `assessmentId` is omitted (every existing caller); pass one to revisit
 * a specific past attempt from history.
 */
export async function getDealAnalysis(userId: string, assessmentId?: string): Promise<DealAnalysis> {
  const row = assessmentId
    ? await prisma.placementAssessment.findFirst({ where: { id: assessmentId, userId } })
    : await prisma.placementAssessment.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } });
  if (!row) throw new HttpError(404, "No placement attempt found");
  if (row.status !== "completed") throw new HttpError(409, "This deal isn't finished yet — the analysis only covers a completed deal");
  if (row.dealAnalysis) return row.dealAnalysis as unknown as DealAnalysis;

  const deal = row.dealData as unknown as Deal;
  const state = restoreState(deal, row.playLog as unknown as TrickCard[]);
  const analysis = await analyzeDeal(deal, state.tricks);
  await prisma.placementAssessment.update({ where: { id: row.id }, data: { dealAnalysis: analysis as unknown as Prisma.InputJsonValue } });
  return analysis;
}

export async function playPlacementCard(userId: string, assessmentId: string, hand: "declarer" | "dummy", card: Card) {
  const row = await prisma.placementAssessment.findFirst({ where: { id: assessmentId, userId } });
  if (!row) throw new HttpError(404, "Placement attempt not found");
  if (row.status !== "deal_in_progress") throw new HttpError(409, "This deal is not available for play");
  const deal = row.dealData as unknown as Deal;
  const state = restoreState(deal, row.playLog as unknown as TrickCard[]);
  const seat: Seat = hand === "dummy" ? "N" : "S";
  try { applyPlay(state, deal, seat, card); } catch (error) { if (error instanceof IllegalPlayError) throw new HttpError(400, error.message); throw error; }
  while (!isHandComplete(state) && (state.turn === "E" || state.turn === "W")) applyPlay(state, deal, state.turn, chooseDefenseCard(state.turn, deal, state));
  const complete = isHandComplete(state);
  const decision = evaluateDecisionPoint(deal, state.tricks, complete);
  const declarerTricksWon = complete ? state.tricks.filter((trick) => trick.winner === "N" || trick.winner === "S").length : null;
  const resultLevel = complete ? resultFor(row.difficulty as Difficulty, decision, declarerTricksWon || 0) : null;
  const updated = await prisma.$transaction(async (tx) => {
    const attempt = await tx.placementAssessment.update({ where: { id: row.id }, data: { playLog: flatten(state) as unknown as Prisma.InputJsonValue, currentTurn: complete ? null : state.turn, decisionPointStatus: decision, declarerTricksWon, resultLevel, status: complete ? "completed" : "deal_in_progress", completedAt: complete ? new Date() : null } });
    if (complete) await tx.user.update({ where: { id: userId }, data: { learnerLevel: resultLevel, learnerLevelAssessedAt: new Date() } });
    return attempt;
  });
  return toPublicState(updated);
}

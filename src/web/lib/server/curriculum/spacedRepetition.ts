import "server-only";
import { prisma } from "../db";
import { HttpError } from "../http";
import { curriculumLimiter } from "../rateLimit";
import {
  CURRICULUM_STAGES,
  PRINCIPLES,
  principleByKey,
  type Principle,
} from "./principles";

// A curriculum spine of durable principles, each a spaced-repetition card.
// SM-2-lite: four grades (again / hard / good / easy) move `ease`,
// `intervalDays` and `dueAt`. New principles enter the queue a few per day
// so the daily review stays a habit, not a chore.

export type Grade = "again" | "hard" | "good" | "easy";
const GRADES: Grade[] = ["again", "hard", "good", "easy"];

const MIN_EASE = 1.3;
const MAX_EASE = 2.8;
const START_EASE = 2.3;
/** How many not-yet-started principles the spine offers per calendar day. */
const NEW_PER_DAY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

const clampEase = (e: number) => Math.max(MIN_EASE, Math.min(MAX_EASE, e));
const startOfUtcDay = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

interface SchedulerInput {
  ease: number;
  intervalDays: number;
  reps: number;
  lapses: number;
}
interface SchedulerResult {
  ease: number;
  intervalDays: number;
  reps: number;
  lapses: number;
  dueAt: Date;
}

/** Pure SM-2-lite step. Exported for the unit test. */
export function schedule(prev: SchedulerInput, grade: Grade, now = new Date()): SchedulerResult {
  let { ease, reps, lapses } = prev;
  let intervalDays: number;

  switch (grade) {
    case "again":
      ease = clampEase(ease - 0.2);
      reps = 0;
      lapses += 1;
      intervalDays = 0; // due again this session / today
      break;
    case "hard":
      ease = clampEase(ease - 0.15);
      reps += 1;
      intervalDays = prev.intervalDays <= 1 ? 1 : Math.round(prev.intervalDays * 1.2);
      break;
    case "good":
      reps += 1;
      intervalDays = reps === 1 ? 1 : reps === 2 ? 3 : Math.round(prev.intervalDays * ease);
      break;
    case "easy":
      ease = clampEase(ease + 0.15);
      reps += 1;
      intervalDays = reps === 1 ? 3 : Math.round(Math.max(prev.intervalDays, 1) * ease * 1.3);
      break;
  }
  intervalDays = Math.min(intervalDays, 365);
  const dueAt = intervalDays === 0 ? now : new Date(startOfUtcDay(now).getTime() + intervalDays * DAY_MS);
  return { ease, intervalDays, reps, lapses, dueAt };
}

// ---- views ----------------------------------------------------------------

type ReviewRow = {
  principleKey: string;
  ease: number;
  intervalDays: number;
  reps: number;
  lapses: number;
  lastGrade: string | null;
  dueAt: Date;
  lastReviewedAt: Date;
};

export interface PrincipleCardView {
  key: string;
  stage: string;
  statement: string;
  why: string;
  status: "new" | "learning" | "review" | "known";
  due: boolean;
  intervalDays: number;
  reps: number;
  lastGrade: Grade | null;
  nextDueAt: string | null;
}

function statusOf(row: ReviewRow | undefined): PrincipleCardView["status"] {
  if (!row) return "new";
  if (row.lapses > 0 && row.reps < 2) return "learning";
  if (row.reps < 2) return "learning";
  if (row.intervalDays >= 21) return "known";
  return "review";
}

function cardView(p: Principle, row: ReviewRow | undefined, now: Date): PrincipleCardView {
  return {
    key: p.key,
    stage: p.stage,
    statement: p.statement,
    why: p.why,
    status: statusOf(row),
    due: row ? row.dueAt <= now : false,
    intervalDays: row?.intervalDays ?? 0,
    reps: row?.reps ?? 0,
    lastGrade: (row?.lastGrade as Grade | null) ?? null,
    nextDueAt: row ? row.dueAt.toISOString() : null,
  };
}

export interface CurriculumOverview {
  stages: Array<{
    key: string;
    title: string;
    blurb: string;
    principles: PrincipleCardView[];
    started: number;
    known: number;
    total: number;
  }>;
  summary: {
    total: number;
    started: number;
    known: number;
    dueNow: number;
    newAvailableToday: number;
    reviewStreak: number;
  };
}

async function reviewRows(userId: string): Promise<Map<string, ReviewRow>> {
  const rows = await prisma.principleReview.findMany({
    where: { userId },
    select: {
      principleKey: true, ease: true, intervalDays: true, reps: true,
      lapses: true, lastGrade: true, dueAt: true, lastReviewedAt: true,
    },
  });
  return new Map(rows.map((r) => [r.principleKey, r]));
}

/** Consecutive UTC days on which the learner has graded at least one card. */
async function reviewStreak(userId: string): Promise<number> {
  const rows = await prisma.principleReview.findMany({
    where: { userId },
    select: { lastReviewedAt: true },
    orderBy: { lastReviewedAt: "desc" },
    take: 500,
  });
  const days = new Set(rows.map((r) => startOfUtcDay(r.lastReviewedAt).getTime()));
  let streak = 0;
  const cursor = startOfUtcDay();
  if (!days.has(cursor.getTime())) cursor.setUTCDate(cursor.getUTCDate() - 1);
  while (days.has(cursor.getTime())) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

/** How many brand-new principles the learner may still start today. */
async function newAllowanceToday(userId: string, startedCount: number): Promise<number> {
  if (startedCount >= PRINCIPLES.length) return 0;
  const since = startOfUtcDay();
  const startedToday = await prisma.principleReview.count({ where: { userId, createdAt: { gte: since } } });
  return Math.max(0, NEW_PER_DAY - startedToday);
}

export async function getCurriculum(userId: string): Promise<CurriculumOverview> {
  const now = new Date();
  const rows = await reviewRows(userId);
  const started = rows.size;
  const [streak, newToday] = await Promise.all([
    reviewStreak(userId),
    newAllowanceToday(userId, started),
  ]);

  const stages = CURRICULUM_STAGES.map((s) => {
    const ps = PRINCIPLES.filter((p) => p.stage === s.key).map((p) => cardView(p, rows.get(p.key), now));
    return {
      key: s.key,
      title: s.title,
      blurb: s.blurb,
      principles: ps,
      started: ps.filter((p) => p.status !== "new").length,
      known: ps.filter((p) => p.status === "known").length,
      total: ps.length,
    };
  });

  const allCards = stages.flatMap((s) => s.principles);
  return {
    stages,
    summary: {
      total: PRINCIPLES.length,
      started,
      known: allCards.filter((c) => c.status === "known").length,
      dueNow: allCards.filter((c) => c.due).length,
      newAvailableToday: newToday,
      reviewStreak: streak,
    },
  };
}

export interface ReviewCard {
  key: string;
  stage: string;
  statement: string;
  why: string;
  check: Principle["check"];
  kind: "new" | "due";
}

/**
 * The review session: every principle that is due, plus up to the day's
 * remaining new-card allowance, in spine order. Returns the cards to show;
 * the client walks them and posts each grade to `gradePrinciple`.
 */
export async function getReviewQueue(userId: string): Promise<{ cards: ReviewCard[]; newRemaining: number }> {
  const now = new Date();
  const rows = await reviewRows(userId);
  const newRemaining = await newAllowanceToday(userId, rows.size);

  const due: ReviewCard[] = [];
  const fresh: ReviewCard[] = [];
  for (const p of PRINCIPLES) {
    const row = rows.get(p.key);
    const card: ReviewCard = { key: p.key, stage: p.stage, statement: p.statement, why: p.why, check: p.check, kind: row ? "due" : "new" };
    if (row) {
      if (row.dueAt <= now) due.push(card);
    } else if (fresh.length < newRemaining) {
      fresh.push(card);
    }
  }
  return { cards: [...due, ...fresh], newRemaining };
}

export async function gradePrinciple(
  userId: string,
  principleKey: string,
  grade: Grade,
): Promise<{ card: PrincipleCardView; correctIndex: number; explanation: string }> {
  if (!curriculumLimiter.check(userId).allowed) {
    throw new HttpError(429, "Slow down — too many reviews. Try again shortly.");
  }
  if (!GRADES.includes(grade)) throw new HttpError(400, "Unknown grade");
  const principle = principleByKey(principleKey);
  if (!principle) throw new HttpError(404, "Unknown principle");

  const existing = await prisma.principleReview.findUnique({
    where: { userId_principleKey: { userId, principleKey } },
  });

  // Starting a brand-new principle is subject to the daily allowance.
  if (!existing) {
    const started = await prisma.principleReview.count({ where: { userId } });
    if (await newAllowanceToday(userId, started) <= 0) {
      throw new HttpError(429, "You've started today's new principles — come back tomorrow, or review the ones you have.");
    }
  }

  const now = new Date();
  const prev: SchedulerInput = existing
    ? { ease: existing.ease, intervalDays: existing.intervalDays, reps: existing.reps, lapses: existing.lapses }
    : { ease: START_EASE, intervalDays: 0, reps: 0, lapses: 0 };
  const next = schedule(prev, grade, now);

  const saved = await prisma.principleReview.upsert({
    where: { userId_principleKey: { userId, principleKey } },
    create: {
      userId, principleKey,
      ease: next.ease, intervalDays: next.intervalDays, reps: next.reps, lapses: next.lapses,
      lastGrade: grade, dueAt: next.dueAt, lastReviewedAt: now,
    },
    update: {
      ease: next.ease, intervalDays: next.intervalDays, reps: next.reps, lapses: next.lapses,
      lastGrade: grade, dueAt: next.dueAt, lastReviewedAt: now,
    },
    select: {
      principleKey: true, ease: true, intervalDays: true, reps: true,
      lapses: true, lastGrade: true, dueAt: true, lastReviewedAt: true,
    },
  });

  return {
    card: cardView(principle, saved, now),
    correctIndex: principle.check.correctIndex,
    explanation: principle.check.explanation,
  };
}

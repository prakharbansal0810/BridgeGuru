import "server-only";
import { prisma } from "../db";
import { HttpError } from "../http";
import { dailyLoopLimiter } from "../rateLimit";
import { todayKey } from "../daily/dailyDeal";
import { getLadderView } from "./ladder";

// "Your day" — the one place a learner sees the whole daily habit loop:
// today's deal, curriculum reviews due, a rush run, a combined loop streak,
// and where they stand on the weekly ladder. The three surfaces already
// exist; this is the read model that ties them into a habit. The ladder
// itself is materialised in ladder.ts.

const DAY_MS = 24 * 60 * 60 * 1000;
const startOfUtcDay = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

export interface DailyLoopSurface {
  key: "daily" | "curriculum" | "rush";
  label: string;
  href: string;
  doneToday: boolean;
  detail: string;
  cta: string;
}

export interface LadderEntry {
  rank: number;
  name: string;
  points: number;
  you: boolean;
}

export interface DailyLoop {
  date: string;
  surfaces: DailyLoopSurface[];
  loopComplete: boolean;
  loopStreak: number;
  seasonPoints: number;
  ladder: {
    rank: number | null;
    total: number;
    resetsOn: string;
    top: LadderEntry[];
  };
}

// ---- per-day activity, for the streak -----------------------------------

/** The set of UTC-day timestamps (ms) on which the learner did *anything* in the loop. */
async function activeDays(userId: string): Promise<Set<number>> {
  const cutoff = new Date(Date.now() - 400 * DAY_MS);
  const [daily, reviews, rush] = await Promise.all([
    prisma.dailyDealAttempt.findMany({
      where: { userId, status: "complete", completedAt: { gte: cutoff } },
      select: { completedAt: true },
    }),
    prisma.principleReview.findMany({
      where: { userId, lastReviewedAt: { gte: cutoff } },
      select: { lastReviewedAt: true },
    }),
    prisma.rushSession.findMany({
      where: { userId, status: "finished", finishedAt: { gte: cutoff } },
      select: { finishedAt: true },
    }),
  ]);
  const days = new Set<number>();
  for (const r of daily) if (r.completedAt) days.add(startOfUtcDay(r.completedAt).getTime());
  for (const r of reviews) days.add(startOfUtcDay(r.lastReviewedAt).getTime());
  for (const r of rush) if (r.finishedAt) days.add(startOfUtcDay(r.finishedAt).getTime());
  return days;
}

function streakFrom(days: Set<number>): number {
  let streak = 0;
  const cursor = startOfUtcDay();
  if (!days.has(cursor.getTime())) cursor.setUTCDate(cursor.getUTCDate() - 1);
  while (days.has(cursor.getTime())) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

// ---- the hub ----------------------------------------------------------------

export async function getDailyLoop(userId: string): Promise<DailyLoop> {
  if (!dailyLoopLimiter.check(userId).allowed) throw new HttpError(429, "Slow down a moment.");

  const now = new Date();
  const today = todayKey(now);
  const todayMs = startOfUtcDay(now).getTime();

  const [dailyRow, dueCount, reviewedToday, rushToday, days, ladder] = await Promise.all([
    prisma.dailyDealAttempt.findUnique({ where: { userId_dealDate: { userId, dealDate: today } } }),
    prisma.principleReview.count({ where: { userId, dueAt: { lte: now } } }),
    prisma.principleReview.count({ where: { userId, lastReviewedAt: { gte: new Date(todayMs) } } }),
    prisma.rushSession.count({ where: { userId, status: "finished", finishedAt: { gte: new Date(todayMs) } } }),
    activeDays(userId),
    getLadderView(userId, now),
  ]);

  const dailyDone = dailyRow?.status === "complete";
  const curriculumDone = reviewedToday > 0 || dueCount === 0;
  const rushDone = rushToday > 0;

  const surfaces: DailyLoopSurface[] = [
    {
      key: "daily",
      label: "Deal of the day",
      href: "/daily",
      doneToday: dailyDone,
      detail: dailyDone
        ? `Done — ${dailyRow?.tricksMade}/${dailyRow?.parTricks} tricks vs par.`
        : "One hand as declarer. Everyone plays the same deal.",
      cta: dailyDone ? "See result" : "Play today's deal",
    },
    {
      key: "curriculum",
      label: "Daily review",
      href: "/curriculum",
      doneToday: curriculumDone,
      detail: dueCount === 0
        ? reviewedToday > 0 ? `${reviewedToday} reviewed today.` : "Nothing due — all caught up."
        : `${dueCount} principle${dueCount === 1 ? "" : "s"} due.`,
      cta: dueCount > 0 ? `Review ${dueCount}` : "Open daily review",
    },
    {
      key: "rush",
      label: "Speed drill",
      href: "/rush",
      doneToday: rushDone,
      detail: rushDone ? "Run done today." : "A 3-minute sprint. Beat your rating.",
      cta: rushDone ? "Go again" : "Start a speed drill",
    },
  ];

  return {
    date: today,
    surfaces,
    loopComplete: dailyDone && curriculumDone && rushDone,
    loopStreak: streakFrom(days),
    seasonPoints: ladder.points,
    ladder: {
      rank: ladder.rank,
      total: ladder.total,
      resetsOn: ladder.resetsOn,
      top: ladder.top,
    },
  };
}

/**
 * Text for a "come back and keep your streak" reminder. A scheduler (not yet
 * built) would call this per learner; for now the /today page delivers the
 * same nudge in-app on the next visit.
 */
export async function buildDailyLoopDigest(userId: string): Promise<{ send: boolean; subject: string; body: string } | null> {
  const loop = await getDailyLoop(userId).catch(() => null);
  if (!loop) return null;
  const undone = loop.surfaces.filter((s) => !s.doneToday);
  if (undone.length === 0) return { send: false, subject: "", body: "" };
  const streakLine = loop.loopStreak > 0
    ? `You're on a ${loop.loopStreak}-day streak — don't break it.`
    : "Start a streak today.";
  return {
    send: true,
    subject: `Your BridgeGuru day — ${undone.length} thing${undone.length === 1 ? "" : "s"} left`,
    body: [
      streakLine,
      "",
      ...undone.map((s) => `• ${s.label}: ${s.detail}`),
      "",
      "Open BridgeGuru to finish your day.",
    ].join("\n"),
  };
}

import "server-only";
import { prisma } from "../db";

// The weekly ladder, materialised. Season points are recomputed for one
// learner from their own (indexed) rows and cached in LadderScore, so
// /today reads one row per leaderboard entry instead of scanning the three
// daily tables for every learner. The ladder-sweep cron keeps everyone's
// row current; a learner's own row is also refreshed when they open /today.

const DAY_MS = 24 * 60 * 60 * 1000;
const startOfUtcDay = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Monday 00:00 UTC of the week containing `now`. */
export function weekStartDate(now = new Date()): Date {
  const d = startOfUtcDay(now);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = Monday
  d.setUTCDate(d.getUTCDate() - dow);
  return d;
}
export const weekStartKey = (now = new Date()): string => weekStartDate(now).toISOString().slice(0, 10);
export const weekEndIso = (now = new Date()): string => new Date(weekStartDate(now).getTime() + 7 * DAY_MS).toISOString();

/** Points for one learner's activity since `since` — the single definition. */
export async function computePoints(userId: string, since: Date): Promise<number> {
  const [daily, reviews, rush] = await Promise.all([
    prisma.dailyDealAttempt.findMany({
      where: { userId, status: "complete", completedAt: { gte: since } },
      select: { tricksMade: true, parTricks: true },
    }),
    prisma.principleReview.count({ where: { userId, lastReviewedAt: { gte: since } } }),
    prisma.rushSession.findMany({
      where: { userId, status: "finished", finishedAt: { gte: since } },
      select: { score: true },
    }),
  ]);
  let pts = 0;
  for (const d of daily) pts += 12 + ((d.tricksMade ?? 0) >= d.parTricks ? 4 : 0);
  pts += reviews * 2;
  for (const r of rush) pts += Math.floor(r.score / 25);
  return pts;
}

/** Recompute and upsert one learner's row for the current week. Returns the points. */
export async function recomputeLadderScore(userId: string, now = new Date()): Promise<number> {
  const weekStart = weekStartKey(now);
  const points = await computePoints(userId, weekStartDate(now));
  await prisma.ladderScore.upsert({
    where: { userId_weekStart: { userId, weekStart } },
    create: { userId, weekStart, points },
    update: { points },
  });
  return points;
}

export interface LadderView {
  rank: number | null;
  total: number;
  points: number;
  resetsOn: string;
  top: Array<{ rank: number; name: string; points: number; you: boolean }>;
}

/**
 * The leaderboard for the current week. Refreshes the caller's own row
 * first (cheap, indexed), then reads the materialised table. `childIds` are
 * ranked but never named in the public top-10.
 */
export async function getLadderView(userId: string, now = new Date()): Promise<LadderView> {
  const weekStart = weekStartKey(now);
  const myPoints = await recomputeLadderScore(userId, now);

  const [rows, childRows] = await Promise.all([
    prisma.ladderScore.findMany({
      where: { weekStart, points: { gt: 0 } },
      orderBy: [{ points: "desc" }, { updatedAt: "asc" }],
      select: { userId: true, points: true },
    }),
    prisma.guardianship.findMany({ select: { childId: true } }),
  ]);
  const childIds = new Set(childRows.map((r) => r.childId));

  const myRank = rows.findIndex((r) => r.userId === userId);
  const namedTop = rows.filter((r) => !childIds.has(r.userId)).slice(0, 10);
  const names = namedTop.length
    ? new Map((await prisma.user.findMany({ where: { id: { in: namedTop.map((r) => r.userId) } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]))
    : new Map<string, string>();

  return {
    rank: myRank >= 0 ? myRank + 1 : null,
    total: rows.length,
    points: myPoints,
    resetsOn: weekEndIso(now),
    top: namedTop.map((r, i) => ({ rank: i + 1, name: names.get(r.userId) ?? "Player", points: r.points, you: r.userId === userId })),
  };
}

/** Cron: recompute every learner who has any scoring activity this week. */
export async function sweepLadder(now = new Date()): Promise<{ updated: number }> {
  const since = weekStartDate(now);
  const [daily, reviews, rush] = await Promise.all([
    prisma.dailyDealAttempt.findMany({ where: { status: "complete", completedAt: { gte: since } }, select: { userId: true } }),
    prisma.principleReview.findMany({ where: { lastReviewedAt: { gte: since } }, select: { userId: true } }),
    prisma.rushSession.findMany({ where: { status: "finished", finishedAt: { gte: since } }, select: { userId: true } }),
  ]);
  const ids = new Set<string>([...daily, ...reviews, ...rush].map((r) => r.userId));
  for (const id of ids) await recomputeLadderScore(id, now);
  return { updated: ids.size };
}

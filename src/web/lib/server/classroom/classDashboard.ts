import "server-only";
import { prisma } from "../db";
import { HttpError } from "../http";
import { instructorCockpitLimiter } from "../rateLimit";
import { PRINCIPLES } from "../curriculum/principles";

// The class dashboard: one at-a-glance table of every active student for an
// instructor — curriculum progress, rush best, last activity — with a link
// into the per-student cockpit for detail. [Graph][Distribution]

export interface ClassStudent {
  learnerId: string;
  name: string;
  principlesStarted: number;
  principlesKnown: number;
  reviewsDue: number;
  rushBest: number;
  drillsSent: number;
  drillsDone: number;
  lastActive: string | null;
}
export interface ClassDashboard {
  totalPrinciples: number;
  students: ClassStudent[];
}

export async function getClassDashboard(instructorId: string): Promise<ClassDashboard> {
  const limit = instructorCockpitLimiter.check(instructorId);
  if (!limit.allowed) throw new HttpError(429, `Slow down a moment — try again in ${limit.retryAfterSeconds} seconds.`);

  const bookings = await prisma.booking.findMany({
    where: { instructorId, status: "active" },
    select: { learnerId: true, learner: { select: { displayName: true } } },
  });
  const roster = new Map<string, string>();
  for (const b of bookings) if (!roster.has(b.learnerId)) roster.set(b.learnerId, b.learner.displayName);
  const ids = [...roster.keys()];
  if (ids.length === 0) return { totalPrinciples: PRINCIPLES.length, students: [] };

  const now = new Date();
  const [reviews, rushRows, drillRows] = await Promise.all([
    prisma.principleReview.findMany({
      where: { userId: { in: ids } },
      select: { userId: true, intervalDays: true, dueAt: true, lastReviewedAt: true },
    }),
    prisma.rushSession.findMany({
      where: { userId: { in: ids }, status: "finished" },
      select: { userId: true, score: true, finishedAt: true },
    }),
    prisma.cardPlayPracticeAssignment.groupBy({
      by: ["learnerId", "status"],
      where: { instructorId, origin: "coach_drill", learnerId: { in: ids } },
      _count: { _all: true },
    }),
  ]);

  const students: ClassStudent[] = ids.map((learnerId) => {
    const mine = reviews.filter((r) => r.userId === learnerId);
    const myRush = rushRows.filter((r) => r.userId === learnerId);
    const myDrills = drillRows.filter((d) => d.learnerId === learnerId);
    const lastActiveTimes = [
      ...mine.map((r) => r.lastReviewedAt.getTime()),
      ...myRush.map((r) => r.finishedAt?.getTime() ?? 0),
    ].filter(Boolean);
    return {
      learnerId,
      name: roster.get(learnerId)!,
      principlesStarted: mine.length,
      principlesKnown: mine.filter((r) => r.intervalDays >= 21).length,
      reviewsDue: mine.filter((r) => r.dueAt <= now).length,
      rushBest: myRush.length ? Math.max(...myRush.map((r) => r.score)) : 0,
      drillsSent: myDrills.reduce((n, d) => n + d._count._all, 0),
      drillsDone: myDrills.filter((d) => d.status === "completed").reduce((n, d) => n + d._count._all, 0),
      lastActive: lastActiveTimes.length ? new Date(Math.max(...lastActiveTimes)).toISOString() : null,
    };
  });
  students.sort((a, b) => (b.lastActive ?? "").localeCompare(a.lastActive ?? ""));
  return { totalPrinciples: PRINCIPLES.length, students };
}

import "server-only";
import { prisma } from "../db";
import { HttpError } from "../http";
import { instructorCockpitLimiter } from "../rateLimit";
import { getWeaknessProfile, type WeaknessProfile } from "./weaknessProfile";
import { skeletonsForTheme } from "../bridge/dealGen";
import { assignCoachDrill } from "../practice/cardPlayPractice";
import { PRINCIPLES } from "../curriculum/principles";

// The "Students" screen: one place a coach sees every active student — an
// at-a-glance roster (curriculum progress, reviews due, speed-drill best,
// last activity) plus, on the selected student, their weakness profile and
// a two-click "send a targeted drill". Merges what used to be two screens,
// the class dashboard and the cockpit. [Graph][Corpus][Distribution]

async function activeLearnerIds(instructorId: string): Promise<Set<string>> {
  const bookings = await prisma.booking.findMany({
    where: { instructorId, status: "active" },
    select: { learnerId: true },
  });
  return new Set(bookings.map((b) => b.learnerId));
}

async function requireStudent(instructorId: string, learnerId: string): Promise<void> {
  if (!(await activeLearnerIds(instructorId)).has(learnerId)) {
    throw new HttpError(404, "That learner is not an active student of yours");
  }
}

export interface CockpitStudent {
  learnerId: string;
  name: string;
  /** Curriculum: principles started, and how many are "known" (interval ≥ 21d). */
  principlesStarted: number;
  principlesKnown: number;
  /** Principle reviews that are due right now. */
  reviewsDue: number;
  /** Best speed-drill (rush) score across finished runs; 0 if none. */
  rushBest: number;
  /** Coach drills this instructor has sent, and how many are done. */
  drillsSent: number;
  drillsCompleted: number;
  /** Most recent review or speed-drill activity, ISO; null if never active. */
  lastActive: string | null;
}
export interface CockpitRoster {
  totalPrinciples: number;
  students: CockpitStudent[];
}

export async function getInstructorCockpit(instructorId: string): Promise<CockpitRoster> {
  const limit = instructorCockpitLimiter.check(instructorId);
  if (!limit.allowed) throw new HttpError(429, `Slow down a moment — try again in ${limit.retryAfterSeconds} seconds.`);

  const bookings = await prisma.booking.findMany({
    where: { instructorId, status: "active" },
    select: { learnerId: true, learner: { select: { displayName: true } } },
  });
  const byLearner = new Map<string, string>();
  for (const b of bookings) if (!byLearner.has(b.learnerId)) byLearner.set(b.learnerId, b.learner.displayName);
  const ids = [...byLearner.keys()];
  if (ids.length === 0) return { totalPrinciples: PRINCIPLES.length, students: [] };

  const now = new Date();
  const [drills, reviews, rushRows] = await Promise.all([
    prisma.cardPlayPracticeAssignment.groupBy({
      by: ["learnerId", "status"],
      where: { instructorId, origin: "coach_drill", learnerId: { in: ids } },
      _count: { _all: true },
    }),
    prisma.principleReview.findMany({
      where: { userId: { in: ids } },
      select: { userId: true, intervalDays: true, dueAt: true, lastReviewedAt: true },
    }),
    prisma.rushSession.findMany({
      where: { userId: { in: ids }, status: "finished" },
      select: { userId: true, score: true, finishedAt: true },
    }),
  ]);

  const students: CockpitStudent[] = ids.map((learnerId) => {
    const myDrills = drills.filter((d) => d.learnerId === learnerId);
    const myReviews = reviews.filter((r) => r.userId === learnerId);
    const myRush = rushRows.filter((r) => r.userId === learnerId);
    const activity = [
      ...myReviews.map((r) => r.lastReviewedAt.getTime()),
      ...myRush.map((r) => r.finishedAt?.getTime() ?? 0),
    ].filter(Boolean);
    return {
      learnerId,
      name: byLearner.get(learnerId)!,
      principlesStarted: myReviews.length,
      principlesKnown: myReviews.filter((r) => r.intervalDays >= 21).length,
      reviewsDue: myReviews.filter((r) => r.dueAt <= now).length,
      rushBest: myRush.length ? Math.max(...myRush.map((r) => r.score)) : 0,
      drillsSent: myDrills.reduce((n, d) => n + d._count._all, 0),
      drillsCompleted: myDrills.filter((d) => d.status === "completed").reduce((n, d) => n + d._count._all, 0),
      lastActive: activity.length ? new Date(Math.max(...activity)).toISOString() : null,
    };
  });
  // Who needs attention first: most reviews due, then least recently active.
  students.sort((a, b) => b.reviewsDue - a.reviewsDue || (a.lastActive ?? "").localeCompare(b.lastActive ?? ""));
  return { totalPrinciples: PRINCIPLES.length, students };
}

export interface CockpitLearnerDetail {
  learnerId: string;
  name: string;
  profile: WeaknessProfile;
  /** Themes in the profile that a generated drill can be built for. */
  assignable: Array<{ slug: string; label: string; tricksBled: number; occurrences: number }>;
  /** Coach drills this instructor sent this learner, newest first. */
  sent: Array<{ assignmentId: string; theme: string | null; title: string; status: string; coachNote: string | null; assignedAt: string }>;
  /** Puzzles this instructor assigned this learner, newest first. */
  assignedPuzzles: Array<{ slug: string; title: string; solved: boolean; assignedAt: string }>;
}

export async function getInstructorLearnerDetail(instructorId: string, learnerId: string): Promise<CockpitLearnerDetail> {
  await requireStudent(instructorId, learnerId);
  const learner = await prisma.user.findUnique({ where: { id: learnerId }, select: { displayName: true } });
  const profile = await getWeaknessProfile(learnerId);

  const assignable = profile.cardPlay.themes
    .filter((t) => t.pillar === "declarer" && skeletonsForTheme(t.slug).some((s) => s.learnerSeat === "S" || s.learnerSeat === "N"))
    .map((t) => ({ slug: t.slug, label: t.label, tricksBled: t.tricksBled, occurrences: t.occurrences }));

  const [sentRows, puzzleRows] = await Promise.all([
    prisma.cardPlayPracticeAssignment.findMany({
      where: { instructorId, learnerId, origin: "coach_drill" },
      orderBy: { assignedAt: "desc" },
      take: 20,
      select: { id: true, dealVersionId: true, title: true, status: true, coachNote: true, assignedAt: true },
    }),
    prisma.puzzle.findMany({
      where: { creatorId: instructorId, assignedToId: learnerId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { slug: true, title: true, assigneeSolvedAt: true, createdAt: true },
    }) as unknown as Promise<Array<{ slug: string; title: string; assigneeSolvedAt: Date | null; createdAt: Date }>>,
  ]);

  return {
    learnerId,
    name: learner?.displayName ?? "Student",
    profile,
    assignable,
    sent: sentRows.map((r) => ({
      assignmentId: r.id,
      theme: r.dealVersionId.startsWith("gen:") ? r.dealVersionId.split(":")[1] : null,
      title: r.title,
      status: r.status,
      coachNote: r.coachNote,
      assignedAt: r.assignedAt.toISOString(),
    })),
    assignedPuzzles: puzzleRows.map((r) => ({
      slug: r.slug,
      title: r.title,
      solved: r.assigneeSolvedAt != null,
      assignedAt: r.createdAt.toISOString(),
    })),
  };
}

export async function sendCockpitDrill(
  instructorId: string,
  learnerId: string,
  themeSlug: string,
  note: string | undefined,
): Promise<{ assignmentId: string }> {
  const limit = instructorCockpitLimiter.check(instructorId);
  if (!limit.allowed) throw new HttpError(429, `Slow down a moment — try again in ${limit.retryAfterSeconds} seconds.`);
  await requireStudent(instructorId, learnerId);
  if (skeletonsForTheme(themeSlug).length === 0) throw new HttpError(400, "No drill exists for that weakness yet");
  if (note && note.length > 400) throw new HttpError(400, "Keep the note under 400 characters");
  return assignCoachDrill(instructorId, learnerId, themeSlug, note);
}

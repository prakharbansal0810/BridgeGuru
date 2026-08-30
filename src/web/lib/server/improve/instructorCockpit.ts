import "server-only";
import { prisma } from "../db";
import { HttpError } from "../http";
import { instructorCockpitLimiter } from "../rateLimit";
import { getWeaknessProfile, type WeaknessProfile } from "./weaknessProfile";
import { skeletonsForTheme } from "../bridge/dealGen";
import { assignCoachDrill } from "../practice/cardPlayPractice";

// The instructor cockpit: one screen where a coach sees each active student's
// weakness profile and sends a targeted, generated drill (with a note the
// student reads inside the replay) in two clicks. [Graph][Corpus]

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
  /** Coach drills this instructor has sent, and how many are done. */
  drillsSent: number;
  drillsCompleted: number;
}
export interface CockpitRoster {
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

  const drills = await prisma.cardPlayPracticeAssignment.groupBy({
    by: ["learnerId", "status"],
    where: { instructorId, origin: "coach_drill" },
    _count: { _all: true },
  });

  const students: CockpitStudent[] = [...byLearner.entries()].map(([learnerId, name]) => {
    const mine = drills.filter((d) => d.learnerId === learnerId);
    return {
      learnerId,
      name,
      drillsSent: mine.reduce((n, d) => n + d._count._all, 0),
      drillsCompleted: mine.filter((d) => d.status === "completed").reduce((n, d) => n + d._count._all, 0),
    };
  });
  students.sort((a, b) => a.name.localeCompare(b.name));
  return { students };
}

export interface CockpitLearnerDetail {
  learnerId: string;
  name: string;
  profile: WeaknessProfile;
  /** Themes in the profile that a generated drill can be built for. */
  assignable: Array<{ slug: string; label: string; tricksBled: number; occurrences: number }>;
  /** Coach drills this instructor sent this learner, newest first. */
  sent: Array<{ assignmentId: string; theme: string | null; title: string; status: string; coachNote: string | null; assignedAt: string }>;
}

export async function getInstructorLearnerDetail(instructorId: string, learnerId: string): Promise<CockpitLearnerDetail> {
  await requireStudent(instructorId, learnerId);
  const learner = await prisma.user.findUnique({ where: { id: learnerId }, select: { displayName: true } });
  const profile = await getWeaknessProfile(learnerId);

  const assignable = profile.cardPlay.themes
    .filter((t) => t.pillar === "declarer" && skeletonsForTheme(t.slug).some((s) => s.learnerSeat === "S" || s.learnerSeat === "N"))
    .map((t) => ({ slug: t.slug, label: t.label, tricksBled: t.tricksBled, occurrences: t.occurrences }));

  const sentRows = await prisma.cardPlayPracticeAssignment.findMany({
    where: { instructorId, learnerId, origin: "coach_drill" },
    orderBy: { assignedAt: "desc" },
    take: 20,
    select: { id: true, dealVersionId: true, title: true, status: true, coachNote: true, assignedAt: true },
  });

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

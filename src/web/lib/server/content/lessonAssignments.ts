import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { occurrencesForBooking, WEEKS_PER_MONTH, type Slot } from "../booking/occurrences";
import type { LessonDocument } from "./lessonBuilder";

function learnerDocument(document: LessonDocument) {
  return {
    ...document,
    sections: document.sections.map(({ instructorNote: _privateInstructorNote, ...section }) => {
      void _privateInstructorNote;
      return section;
    }),
  };
}

function publicLearnerAssignment(row: {
  id: string; occurrenceDate: string; slotIndex: number; status: string; reflection: string | null;
  assignedAt: Date; completedAt: Date | null;
  instructor: { displayName: string };
  lessonRevision: { id: string; revisionNumber: number; document: unknown; lessonDraft: { id: string } };
}) {
  const document = learnerDocument(row.lessonRevision.document as LessonDocument);
  return {
    id: row.id,
    occurrenceDate: row.occurrenceDate,
    slotIndex: row.slotIndex,
    status: row.status,
    reflection: row.reflection,
    assignedAt: row.assignedAt,
    completedAt: row.completedAt,
    instructorName: row.instructor.displayName,
    lesson: {
      draftId: row.lessonRevision.lessonDraft.id,
      revisionId: row.lessonRevision.id,
      revisionNumber: row.lessonRevision.revisionNumber,
      document,
    },
  };
}

const learnerInclude = {
  instructor: { select: { displayName: true } },
  lessonRevision: { include: { lessonDraft: { select: { id: true } } } },
} satisfies Prisma.LessonAssignmentInclude;

export async function assignLessonToOccurrence(instructorId: string, lessonDraftId: string, input: { bookingId: string; slotIndex: number; occurrenceDate: string }) {
  const [draft, booking, profile] = await Promise.all([
    prisma.lessonDraft.findFirst({ where: { id: lessonDraftId, instructorId }, include: { revisions: { orderBy: { revisionNumber: "desc" }, take: 1 } } }),
    prisma.booking.findFirst({ where: { id: input.bookingId, instructorId, status: "active" }, include: { learner: { select: { displayName: true } } } }),
    prisma.instructorProfile.findUnique({ where: { userId: instructorId } }),
  ]);
  if (!draft) throw new HttpError(404, "Lesson draft not found");
  if (!booking || !profile) throw new HttpError(404, "Active learner booking not found");
  const revision = draft.revisions[0];
  if (!revision) throw new HttpError(409, "This lesson has no saved revision");
  const occurrenceExists = occurrencesForBooking(
    { id: booking.id, slotIndices: booking.slotIndices, occurrenceWeeks: booking.termMonths * WEEKS_PER_MONTH, startDate: booking.startDate },
    profile.slots as unknown as Slot[],
    profile.holidays as unknown as string[],
  ).some((occurrence) => occurrence.slotIndex === input.slotIndex && occurrence.date === input.occurrenceDate);
  if (!occurrenceExists) throw new HttpError(404, "That class occurrence is not part of this learner's booking");

  const unique = { bookingId_slotIndex_occurrenceDate: { bookingId: booking.id, slotIndex: input.slotIndex, occurrenceDate: input.occurrenceDate } };
  const existing = await prisma.lessonAssignment.findUnique({ where: unique });
  if (existing?.status === "completed" && existing.lessonRevisionId !== revision.id) {
    throw new HttpError(409, "A completed lesson assignment cannot be replaced");
  }
  const assignment = await prisma.lessonAssignment.upsert({
    where: unique,
    create: { instructorId, learnerId: booking.learnerId, bookingId: booking.id, lessonRevisionId: revision.id, slotIndex: input.slotIndex, occurrenceDate: input.occurrenceDate },
    update: existing?.status === "completed" ? {} : { lessonRevisionId: revision.id, status: "assigned", reflection: null, completedAt: null },
    include: learnerInclude,
  });
  return publicLearnerAssignment(assignment);
}

export async function listInstructorLessonAssignments(instructorId: string) {
  const rows = await prisma.lessonAssignment.findMany({
    where: { instructorId },
    include: {
      learner: { select: { displayName: true } },
      lessonRevision: { include: { lessonDraft: { select: { id: true, title: true } } } },
    },
    orderBy: [{ occurrenceDate: "desc" }, { assignedAt: "desc" }],
    take: 200,
  });
  return rows.map((row) => ({
    id: row.id,
    learnerName: row.learner.displayName,
    bookingId: row.bookingId,
    slotIndex: row.slotIndex,
    occurrenceDate: row.occurrenceDate,
    status: row.status,
    reflection: row.reflection,
    completedAt: row.completedAt,
    lessonDraftId: row.lessonRevision.lessonDraft.id,
    lessonTitle: row.lessonRevision.lessonDraft.title,
    revisionNumber: row.lessonRevision.revisionNumber,
  }));
}

export async function listLearnerLessonAssignments(learnerId: string) {
  const rows = await prisma.lessonAssignment.findMany({
    where: { learnerId },
    include: learnerInclude,
    orderBy: [{ status: "asc" }, { occurrenceDate: "desc" }],
    take: 200,
  });
  return rows.map(publicLearnerAssignment);
}

export async function completeLearnerLessonAssignment(learnerId: string, assignmentId: string, reflection?: string) {
  const row = await prisma.lessonAssignment.findFirst({ where: { id: assignmentId, learnerId }, include: learnerInclude });
  if (!row) throw new HttpError(404, "Lesson assignment not found");
  const document = row.lessonRevision.document as unknown as LessonDocument;
  const completedAt = row.completedAt || new Date();
  await prisma.$transaction(async (tx) => {
    await tx.lessonAssignment.update({ where: { id: row.id }, data: { status: "completed", reflection: reflection?.trim() || null, completedAt } });
    for (const conceptVersionId of new Set(document.sections.map((section) => section.conceptVersionId))) {
      await tx.foundationProgress.upsert({
        where: { learnerId_conceptVersionId: { learnerId, conceptVersionId } },
        create: { learnerId, conceptVersionId, completedAt, lastAnswer: { source: "lesson_assignment", assignmentId: row.id } },
        update: { completedAt, lastAnswer: { source: "lesson_assignment", assignmentId: row.id } },
      });
    }
  });
  const updated = await prisma.lessonAssignment.findUniqueOrThrow({ where: { id: row.id }, include: learnerInclude });
  return publicLearnerAssignment(updated);
}

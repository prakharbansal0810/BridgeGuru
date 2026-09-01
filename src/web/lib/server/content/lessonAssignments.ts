import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { occurrencesForBooking, WEEKS_PER_MONTH, type Slot } from "../booking/occurrences";
import type { LessonDocument } from "./lessonBuilder";
import { buildPracticeDeal, practiceDealByVersion } from "./practiceDeals";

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
  practiceAssignments: Array<{ id:string;conceptVersionId:string|null;dealVersionId:string;journeyVersionId:string|null;biddingItemVersionId:string|null;title:string;instruction:string;status:string;decisionPointStatus:string;declarerTricksWon:number|null;assignedAt:Date;startedAt:Date|null;completedAt:Date|null;biddingAttempt:{result:string}|null;instructorReview:{status:string;learnerFeedback:string;updatedAt:Date}|null }>;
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
    practiceAssignments: row.practiceAssignments.map((practice) => ({
      id:practice.id,conceptVersionId:practice.conceptVersionId,dealVersionId:practice.dealVersionId,journeyVersionId:practice.journeyVersionId,biddingItemVersionId:practice.biddingItemVersionId,biddingStatus:practice.journeyVersionId?(practice.biddingAttempt?"completed":"pending"):"not_required",biddingResult:practice.biddingAttempt?.result||null,title:practice.title,instruction:practice.instruction,status:practice.status,
      decisionPointStatus:practice.decisionPointStatus,declarerTricksWon:practice.declarerTricksWon,assignedAt:practice.assignedAt,startedAt:practice.startedAt,completedAt:practice.completedAt,reviewStatus:practice.instructorReview?.status||null,instructorFeedback:practice.instructorReview?.learnerFeedback||null,reviewedAt:practice.instructorReview?.updatedAt||null,
    })),
  };
}

const learnerInclude = {
  instructor: { select: { displayName: true } },
  lessonRevision: { include: { lessonDraft: { select: { id: true } } } },
  practiceAssignments: { orderBy: { assignedAt: "asc" },include:{biddingAttempt:{select:{result:true}},instructorReview:{select:{status:true,learnerFeedback:true,updatedAt:true}}} },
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
  const existing = await prisma.lessonAssignment.findUnique({ where: unique,include:{practiceAssignments:{select:{status:true,biddingAttempt:{select:{id:true}}}}} });
  if (existing?.status === "completed" && existing.lessonRevisionId !== revision.id) {
    throw new HttpError(409, "A completed lesson assignment cannot be replaced");
  }
  if (existing?.lessonRevisionId !== revision.id && existing?.practiceAssignments.some((practice) => practice.status !== "assigned"||!!practice.biddingAttempt)) {
    throw new HttpError(409,"A lesson assignment with started practice cannot be replaced");
  }
  const document = revision.document as unknown as LessonDocument;
  const references = document.practice || [];
  const assignment = await prisma.$transaction(async (tx) => {
    const saved = await tx.lessonAssignment.upsert({
      where: unique,
      create: { instructorId, learnerId: booking.learnerId, bookingId: booking.id, lessonRevisionId: revision.id, slotIndex: input.slotIndex, occurrenceDate: input.occurrenceDate },
      update: existing?.status === "completed" ? {} : { lessonRevisionId: revision.id, status: "assigned", reflection: null, completedAt: null },
    });
    if (existing?.status !== "completed") {
      await tx.cardPlayPracticeAssignment.deleteMany({ where: { lessonAssignmentId:saved.id,status:"assigned",dealVersionId:{notIn:references.map((reference) => reference.dealVersionId)} } });
      for (const reference of references) {
        const catalogue = practiceDealByVersion(reference.dealVersionId);
        const deal = buildPracticeDeal(reference.dealVersionId);
        if (!catalogue || !deal || catalogue.conceptVersionId !== reference.conceptVersionId) throw new HttpError(400, "Lesson contains an unavailable practice deal");
        const current = await tx.cardPlayPracticeAssignment.findUnique({ where: { lessonAssignmentId_dealVersionId: { lessonAssignmentId:saved.id,dealVersionId:reference.dealVersionId } },include:{biddingAttempt:{select:{id:true}}} });
        if (!current) await tx.cardPlayPracticeAssignment.create({ data: { lessonAssignmentId:saved.id,instructorId,learnerId:booking.learnerId,conceptVersionId:reference.conceptVersionId,dealVersionId:reference.dealVersionId,journeyVersionId:reference.journeyVersionId||null,biddingItemVersionId:reference.biddingItemVersionId||null,title:reference.title,instruction:reference.instruction,dealData:deal as unknown as Prisma.InputJsonValue } });
        else if (current.status === "assigned"&&!current.biddingAttempt) await tx.cardPlayPracticeAssignment.update({ where:{id:current.id},data:{conceptVersionId:reference.conceptVersionId,title:reference.title,instruction:reference.instruction,journeyVersionId:reference.journeyVersionId||null,biddingItemVersionId:reference.biddingItemVersionId||null,dealData:deal as unknown as Prisma.InputJsonValue,playLog:[],status:"assigned",currentTurn:null,decisionPointStatus:"pending",declarerTricksWon:null,startedAt:null,completedAt:null} });
      }
    }
    return tx.lessonAssignment.findUniqueOrThrow({ where:{id:saved.id},include:learnerInclude });
  });
  return publicLearnerAssignment(assignment);
}

export async function listInstructorLessonAssignments(instructorId: string) {
  const rows = await prisma.lessonAssignment.findMany({
    where: { instructorId },
    include: {
      learner: { select: { displayName: true } },
      lessonRevision: { include: { lessonDraft: { select: { id: true, title: true } } } },
      practiceAssignments: { select: { id:true,title:true,dealVersionId:true,journeyVersionId:true,status:true,decisionPointStatus:true,instructorReview:{select:{status:true}} } },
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
    practiceAssigned: row.practiceAssignments.length,
    practiceCompleted: row.practiceAssignments.filter((practice) => practice.status === "completed").length,
    practiceReviewed:row.practiceAssignments.filter((practice)=>!!practice.instructorReview).length,
    practiceAssignments:row.practiceAssignments.map((practice)=>({id:practice.id,title:practice.title,dealVersionId:practice.dealVersionId,journeyVersionId:practice.journeyVersionId,status:practice.status,decisionPointStatus:practice.decisionPointStatus,reviewStatus:practice.instructorReview?.status||null})),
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

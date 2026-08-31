import "server-only";

import { prisma } from "../db";
import { HttpError } from "../http";
import { REVIEWED_CONCEPTS } from "../content/foundations";
import type { LessonDocument } from "../content/lessonBuilder";
import { biddingItemByVersion } from "../bidding/items";

export type ConceptLearningStatus = "not_started" | "learning" | "demonstrated" | "needs_review";

export interface ConceptEvidence {
  foundationCompleted: boolean;
  assignedLessons: number;
  completedLessons: number;
  biddingAttempts: number;
  successfulBiddingDecisions: number;
  reviewBiddingDecisions: number;
  practiceAttempts: number;
  successfulPracticeDecisions: number;
  reviewPracticeDecisions: number;
  instructorReviewedPractice: number;
  instructorFollowUps: number;
  placementEvidence: "none" | "positive" | "review";
}

type StoredDimensionResults = {
  bidding?: { preferred?: number; acceptable?: number; review?: number; total?: number; interpretation?: string };
  cardPlay?: { declarerTricksWon?: number; decisionPointStatus?: string; indicativeLevel?: string; decisionType?: string };
};

export function projectConceptStatus(evidence: ConceptEvidence, recentBiddingResults: string[], recentPracticeResults:string[]): ConceptLearningStatus {
  if (evidence.instructorFollowUps > 0) return "needs_review";
  if (recentPracticeResults[0] === "incorrect" || recentPracticeResults[0] === "not_reached" || evidence.placementEvidence === "review" || recentBiddingResults[0] === "review" || recentBiddingResults.slice(0, 3).filter((result) => result === "review").length >= 2) return "needs_review";
  if (recentPracticeResults[0] === "correct" || evidence.placementEvidence === "positive") return "demonstrated";
  if (recentBiddingResults.length >= 2 && recentBiddingResults.slice(0, 3).every((result) => result === "preferred" || result === "acceptable")) return "demonstrated";
  if (evidence.foundationCompleted || evidence.assignedLessons || evidence.completedLessons || evidence.biddingAttempts || evidence.practiceAttempts) return "learning";
  return "not_started";
}

function evidenceReasons(evidence: ConceptEvidence, status: ConceptLearningStatus): string[] {
  const reasons: string[] = [];
  if (evidence.foundationCompleted) reasons.push("Foundation check completed");
  if (evidence.completedLessons) reasons.push(`${evidence.completedLessons} instructor lesson${evidence.completedLessons === 1 ? "" : "s"} completed`);
  else if (evidence.assignedLessons) reasons.push("Included in an assigned instructor lesson");
  if (evidence.biddingAttempts) reasons.push(`${evidence.successfulBiddingDecisions} of ${evidence.biddingAttempts} bidding decisions successful`);
  if (evidence.practiceAttempts) reasons.push(`${evidence.successfulPracticeDecisions} of ${evidence.practiceAttempts} assigned deal decisions demonstrated`);
  if (evidence.instructorFollowUps) reasons.push(`Instructor requested follow-up on ${evidence.instructorFollowUps} practice ${evidence.instructorFollowUps === 1 ? "review" : "reviews"}`);
  else if (evidence.instructorReviewedPractice) reasons.push(`Instructor reviewed ${evidence.instructorReviewedPractice} completed practice ${evidence.instructorReviewedPractice === 1 ? "deal" : "deals"}`);
  if (evidence.placementEvidence === "positive") reasons.push("Demonstrated in the latest placement deal");
  if (evidence.placementEvidence === "review") reasons.push("Latest placement deal identified this as a review area");
  if (!reasons.length && status === "not_started") reasons.push("No learning evidence yet");
  return reasons;
}

export async function getLearnerProgress(learnerId: string) {
  const [learner, foundationRows, assignments, biddingAttempts, practiceAssignments, placementAttempts, activeBookings, attendanceCount] = await Promise.all([
    prisma.user.findUnique({ where: { id: learnerId }, select: { id: true, displayName: true, learnerLevel: true, learnerLevelAssessedAt: true } }),
    prisma.foundationProgress.findMany({ where: { learnerId }, select: { conceptVersionId: true, completedAt: true, updatedAt: true } }),
    prisma.lessonAssignment.findMany({
      where: { learnerId },
      include: { lessonRevision: { include: { lessonDraft: { select: { title: true } } } } },
      orderBy: { assignedAt: "desc" },
      take: 100,
    }),
    prisma.biddingAttempt.findMany({ where: { learnerId }, select: { itemVersionId: true, result: true, context: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.cardPlayPracticeAssignment.findMany({ where:{learnerId},select:{id:true,conceptVersionId:true,status:true,decisionPointStatus:true,assignedAt:true,completedAt:true,instructorReview:{select:{status:true,updatedAt:true}}},orderBy:{assignedAt:"desc"},take:200 }),
    prisma.placementAssessment.findMany({ where: { userId: learnerId, status: "completed" }, select: { id: true, resultLevel: true, dimensionResults: true, decisionPointStatus: true, declarerTricksWon: true, completedAt: true }, orderBy: { completedAt: "desc" }, take: 20 }),
    prisma.booking.count({ where: { learnerId, status: "active" } }),
    prisma.attendance.count({ where: { booking: { learnerId }, present: true } }),
  ]);
  if (!learner) throw new HttpError(404, "Learner not found");

  const foundationByConcept = new Map(foundationRows.map((row) => [row.conceptVersionId, row]));
  const assignmentEvidence = new Map<string, { assigned: number; completed: number }>();
  for (const assignment of assignments) {
    const document = assignment.lessonRevision.document as unknown as LessonDocument;
    for (const conceptVersionId of new Set(document.sections.map((section) => section.conceptVersionId))) {
      const current = assignmentEvidence.get(conceptVersionId) ?? { assigned: 0, completed: 0 };
      current.assigned += 1;
      if (assignment.status === "completed") current.completed += 1;
      assignmentEvidence.set(conceptVersionId, current);
    }
  }

  // `retry` attempts are the learner re-bidding an item they've already been
  // graded on — shown to them with feedback, but deliberately not evidence.
  const biddingByConcept = new Map<string, typeof biddingAttempts>();
  for (const attempt of biddingAttempts) {
    if (attempt.context === "retry") continue;
    const conceptVersionId = biddingItemByVersion(attempt.itemVersionId)?.conceptVersionId;
    if (!conceptVersionId) continue;
    biddingByConcept.set(conceptVersionId, [...(biddingByConcept.get(conceptVersionId) ?? []), attempt]);
  }

  const latestPlacement = placementAttempts[0];
  const latestDimensions = latestPlacement?.dimensionResults as StoredDimensionResults | null;
  const completedDeal = Boolean(latestPlacement);
  const cardPlayPositive = latestPlacement?.decisionPointStatus === "correct";
  const concepts = REVIEWED_CONCEPTS.map((concept) => {
    const lessonEvidence = assignmentEvidence.get(concept.versionId) ?? { assigned: 0, completed: 0 };
    const conceptBidding = biddingByConcept.get(concept.versionId) ?? [];
    const conceptPractice = practiceAssignments.filter((practice) => practice.conceptVersionId === concept.versionId);
    const completedPractice = conceptPractice.filter((practice) => practice.status === "completed");
    let placementEvidence: ConceptEvidence["placementEvidence"] = "none";
    const placementDecisionType = latestDimensions?.cardPlay?.decisionType;
    // Playing a full 3NT deal to 13 tricks demonstrates the rules concepts you
    // cannot complete a hand without — following suit, and reading a contract
    // as a trick target.
    const alwaysOnComplete = new Set(["tricks-following-v1", "auction-contract-v1"]);
    // Every 3NT placement also exercises planning and counting; the finesse
    // concept only when the deal was built around one.
    const cardPlayConcepts = new Set([
      "declarer-plan-v1", "count-winners-losers-v1",
      ...(placementDecisionType === "establish_suit" ? [] : ["finesse-v1"]),
    ]);
    if (completedDeal && alwaysOnComplete.has(concept.versionId)) placementEvidence = "positive";
    if (completedDeal && cardPlayConcepts.has(concept.versionId)) placementEvidence = cardPlayPositive ? "positive" : "review";
    const evidence: ConceptEvidence = {
      foundationCompleted: Boolean(foundationByConcept.get(concept.versionId)?.completedAt),
      assignedLessons: lessonEvidence.assigned,
      completedLessons: lessonEvidence.completed,
      biddingAttempts: conceptBidding.length,
      successfulBiddingDecisions: conceptBidding.filter((attempt) => attempt.result === "preferred" || attempt.result === "acceptable").length,
      reviewBiddingDecisions: conceptBidding.filter((attempt) => attempt.result === "review").length,
      practiceAttempts:conceptPractice.length,
      successfulPracticeDecisions:completedPractice.filter((practice) => practice.decisionPointStatus === "correct").length,
      reviewPracticeDecisions:completedPractice.filter((practice) => practice.decisionPointStatus === "incorrect" || practice.decisionPointStatus === "not_reached").length,
      instructorReviewedPractice:completedPractice.filter((practice)=>practice.instructorReview).length,
      instructorFollowUps:completedPractice.filter((practice)=>practice.instructorReview?.status==="follow_up").length,
      placementEvidence,
    };
    const status = projectConceptStatus(evidence, conceptBidding.map((attempt) => attempt.result), completedPractice.map((practice) => practice.decisionPointStatus));
    return { versionId: concept.versionId, title: concept.title, level: concept.level, topics: concept.topics, status, reasons: evidenceReasons(evidence, status), evidence };
  });

  const pendingAssignment = assignments.find((assignment) => assignment.status === "assigned");
  const pendingPractice = practiceAssignments.find((practice) => practice.status !== "completed");
  const completedFoundations = foundationRows.filter((row) => row.completedAt).length;
  const practiceBiddingAttempts = biddingAttempts.filter((attempt) => attempt.context === "practice");
  const needsReview = concepts.filter((concept) => concept.status === "needs_review");
  const instructorFollowUp = practiceAssignments.find((practice) => practice.instructorReview?.status === "follow_up");
  const nextFoundation = concepts.find((concept) => concept.status === "not_started");
  let nextAction: { kind: string; title: string; reason: string; href: string; conceptVersionId?: string };
  if (pendingAssignment) {
    nextAction = { kind: "assigned_lesson", title: `Continue ${pendingAssignment.lessonRevision.lessonDraft.title}`, reason: `This lesson is assigned for your class on ${pendingAssignment.occurrenceDate}.`, href: "/my-lessons" };
  } else if (instructorFollowUp) {
    const concept = concepts.find((item) => item.versionId === instructorFollowUp.conceptVersionId);
    nextAction = {
      kind: "instructor_follow_up",
      title: `Review instructor feedback${concept ? ` on ${concept.title.toLowerCase()}` : ""}`,
      reason: "Your instructor reviewed this completed deal and requested a follow-up. Their published feedback is ready in the replay.",
      href: `/practice/${instructorFollowUp.id}`,
      conceptVersionId: instructorFollowUp.conceptVersionId ?? undefined,
    };
  } else if (pendingPractice) {
    nextAction = { kind:"assigned_practice",title:"Complete your assigned decision deal",reason:"Your instructor attached this practice to a lesson so the taught concept can be tried at the table.",href:`/practice/${pendingPractice.id}`,conceptVersionId:pendingPractice.conceptVersionId ?? undefined };
  } else if (!latestPlacement && completedFoundations === 0) {
    nextAction = { kind: "foundation", title: "Start with Bridge foundations", reason: "A short rules foundation makes the placement decisions easier to understand.", href: "/foundations", conceptVersionId: REVIEWED_CONCEPTS[0]?.versionId };
  } else if (!latestPlacement) {
    nextAction = { kind: "placement", title: "Find your current starting level", reason: "Your completed foundations can now be combined with bidding and card-play evidence.", href: "/learner-quiz" };
  } else if (needsReview.some((concept) => concept.topics.includes("bidding") || concept.topics.includes("auction"))) {
    const concept = needsReview.find((item) => item.topics.includes("bidding") || item.topics.includes("auction")) as typeof needsReview[number];
    nextAction = { kind: "bidding_practice", title: `Practise ${concept.title.toLowerCase()}`, reason: "Recent bidding decisions show that another short, system-labelled practice set would be useful.", href: "/bidding-practice", conceptVersionId: concept.versionId };
  } else if (needsReview.length) {
    nextAction = { kind: "foundation_review", title: `Review ${needsReview[0].title.toLowerCase()}`, reason: "Your latest placement deal identified this as the clearest review opportunity.", href: "/foundations", conceptVersionId: needsReview[0].versionId };
  } else if (nextFoundation) {
    nextAction = { kind: "foundation", title: `Learn ${nextFoundation.title.toLowerCase()}`, reason: "This is the next reviewed concept without recorded learning evidence.", href: "/foundations", conceptVersionId: nextFoundation.versionId };
  } else if (practiceBiddingAttempts.length < 6) {
    nextAction = { kind: "bidding_practice", title: "Strengthen foundational bidding decisions", reason: "A few more reviewed decisions will make your bidding trend more meaningful.", href: "/bidding-practice" };
  } else if (!activeBookings) {
    nextAction = { kind: "instructor", title: "Review your progress with an instructor", reason: "You have evidence across the current learning path and no active instructor programme.", href: "/find-instructor" };
  } else {
    nextAction = { kind: "practice", title: "Keep your bidding decisions active", reason: "Your current path is up to date; continued short practice will provide fresh evidence for your next lesson.", href: "/bidding-practice" };
  }

  const counts = concepts.reduce((result, concept) => ({ ...result, [concept.status]: result[concept.status] + 1 }), { not_started: 0, learning: 0, demonstrated: 0, needs_review: 0 } as Record<ConceptLearningStatus, number>);
  return {
    learner: { id: learner.id, displayName: learner.displayName, level: learner.learnerLevel, assessedAt: learner.learnerLevelAssessedAt },
    nextAction,
    summary: {
      concepts: counts,
      foundationsCompleted: completedFoundations,
      foundationsTotal: REVIEWED_CONCEPTS.length,
      completedLessons: assignments.filter((assignment) => assignment.status === "completed").length,
      pendingLessons: assignments.filter((assignment) => assignment.status === "assigned").length,
      completedPracticeDeals:practiceAssignments.filter((practice) => practice.status === "completed").length,
      pendingPracticeDeals:practiceAssignments.filter((practice) => practice.status !== "completed").length,
      instructorReviewedPractice:practiceAssignments.filter((practice)=>practice.instructorReview).length,
      instructorFollowUps:practiceAssignments.filter((practice)=>practice.instructorReview?.status==="follow_up").length,
      biddingAttempts: practiceBiddingAttempts.length,
      placementAttempts: placementAttempts.length,
      attendedSessions: attendanceCount,
      activeInstructorBookings: activeBookings,
    },
    latestPlacement: latestPlacement ? {
      id: latestPlacement.id,
      resultLevel: latestPlacement.resultLevel,
      completedAt: latestPlacement.completedAt,
      bidding: latestDimensions?.bidding ?? null,
      cardPlay: latestDimensions?.cardPlay ?? null,
      declarerTricksWon: latestPlacement.declarerTricksWon,
    } : null,
    concepts,
    policyVersion: "learning-path-v2",
  };
}

export async function getInstructorLearnerProgress(instructorId: string, learnerId: string) {
  const activeBooking = await prisma.booking.findFirst({ where: { instructorId, learnerId, status: "active" }, select: { id: true } });
  if (!activeBooking) throw new HttpError(404, "Active learner relationship not found");
  return getLearnerProgress(learnerId);
}

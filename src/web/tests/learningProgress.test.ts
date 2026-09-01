import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";

async function signup(email: string, role: "learner" | "instructor") {
  const response = await request().post("/auth/signup").send({ email, password: "password1", displayName: email.split("@")[0], role });
  return { cookie: getSessionCookie(response), userId: response.body.user.id as string };
}

async function setupActiveClass() {
  const instructor = await signup("progress-instructor@example.in", "instructor");
  const learner = await signup("progress-learner@example.in", "learner");
  await prisma.instructorProfile.create({ data: {
    userId: instructor.userId, city: "Chennai", timezone: "IST", languages: "English", credential: "Test instructor", bio: "Teaches beginners.", levels: ["beginner"],
    scheduleFrom: new Date("2026-08-01"), scheduleTo: new Date("2027-02-01"), slots: [{ day: "Mon", start: 18, end: 19, fmt: "1to1", cap: 1, enrolled: 1 }], rates: [{ region: "IN", one: 1000, grp: 0 }],
  } });
  const booking = await prisma.booking.create({ data: { learnerId: learner.userId, instructorId: instructor.userId, slotIndices: [0], format: "1to1", perWeek: 1, termMonths: 1, totalSessions: 4, paymentMethod: "Test", region: "IN", startDate: new Date("2026-08-24"), status: "active" } });
  return { instructor, learner, booking };
}

beforeEach(async () => { await resetDb(); signupIpLimiter.resetKey("direct"); });

describe("explainable learner path projection", () => {
  it("starts a new learner with foundations and does not claim mastery without decision evidence", async () => {
    const learner = await signup("progress-new@example.in", "learner");
    const response = await request().get("/learners/me/progress").set("Cookie", learner.cookie);
    expect(response.status).toBe(200);
    expect(response.body.nextAction.kind).toBe("foundation");
    expect(response.body.summary.concepts.not_started).toBe(response.body.summary.foundationsTotal);
    expect(response.body.summary.concepts.learning + response.body.summary.concepts.demonstrated + response.body.summary.concepts.needs_review).toBe(0);
  });

  it("treats completed content as learning and recommends placement once foundations have begun", async () => {
    const learner = await signup("progress-foundation@example.in", "learner");
    await prisma.foundationProgress.create({ data: { learnerId: learner.userId, conceptVersionId: "partnership-objective-v1", completedAt: new Date(), lastAnswer: { selectedIndex: 1, correct: true } } });
    const response = await request().get("/learners/me/progress").set("Cookie", learner.cookie);
    expect(response.body.nextAction.kind).toBe("placement");
    expect(response.body.concepts.find((concept: { versionId: string }) => concept.versionId === "partnership-objective-v1").status).toBe("learning");
  });

  it("uses successful bidding decisions across a concept as demonstration and a recent error as a review signal", async () => {
    const learner = await signup("progress-bidding@example.in", "learner");
    // Two different hand-evaluation-v1 items, each played once (the first call
    // is the graded one — repeating the same item is a practice-only retry).
    await request().post("/bidding-practice").set("Cookie", learner.cookie).send({ itemVersionId: "open-five-card-major-v1", call: { type: "bid", level: 1, strain: "S" } });
    await request().post("/bidding-practice").set("Cookie", learner.cookie).send({ itemVersionId: "one-notrump-opening-v1", call: { type: "bid", level: 1, strain: "NT" } });
    let progress = await request().get("/learners/me/progress").set("Cookie", learner.cookie);
    expect(progress.body.concepts.find((concept: { versionId: string }) => concept.versionId === "hand-evaluation-v1").status).toBe("demonstrated");
    await request().post("/bidding-practice").set("Cookie", learner.cookie).send({ itemVersionId: "respond-one-notrump-v1", call: { type: "pass" } });
    progress = await request().get("/learners/me/progress").set("Cookie", learner.cookie);
    expect(progress.body.concepts.find((concept: { versionId: string }) => concept.versionId === "hand-evaluation-v1").status).toBe("needs_review");
  });

  it("prioritises instructor-assigned work and limits instructor context to active learners", async () => {
    const { instructor, learner, booking } = await setupActiveClass();
    const lesson = await request().post("/instructor-lessons").set("Cookie", instructor.cookie).send({ level: "beginner", objective: "Explain tricks and following suit", durationMinutes: 30 });
    await request().post(`/instructor-lessons/${lesson.body.id}/assign`).set("Cookie", instructor.cookie).send({ bookingId: booking.id, slotIndex: 0, occurrenceDate: "2026-08-24" });
    const learnerView = await request().get("/learners/me/progress").set("Cookie", learner.cookie);
    expect(learnerView.body.nextAction.kind).toBe("assigned_lesson");
    expect(learnerView.body.nextAction.title).toContain(lesson.body.title);
    expect((await request().get(`/instructors/me/learners/${learner.userId}/progress`).set("Cookie", instructor.cookie)).status).toBe(200);

    signupIpLimiter.resetKey("direct");
    const unrelatedInstructor = await signup("progress-unrelated@example.in", "instructor");
    expect((await request().get(`/instructors/me/learners/${learner.userId}/progress`).set("Cookie", unrelatedInstructor.cookie)).status).toBe(404);
  });

  it("uses an instructor follow-up as explainable progress evidence until the review is cleared",async()=>{
    const{instructor,learner,booking}=await setupActiveClass();
    const lesson=await request().post("/instructor-lessons").set("Cookie",instructor.cookie).send({level:"improver",objective:"Finesse and honour placement",durationMinutes:30});
    const assigned=await request().post(`/instructor-lessons/${lesson.body.id}/assign`).set("Cookie",instructor.cookie).send({bookingId:booking.id,slotIndex:0,occurrenceDate:"2026-08-24"});
    const practice=assigned.body.practiceAssignments.find((item:{conceptVersionId:string})=>item.conceptVersionId==="finesse-v1");
    expect(practice).toBeTruthy();
    await prisma.lessonAssignment.update({where:{id:assigned.body.id},data:{status:"completed",completedAt:new Date()}});
    await prisma.cardPlayPracticeAssignment.update({where:{id:practice.id},data:{status:"completed",decisionPointStatus:"correct",completedAt:new Date()}});
    await prisma.instructorPracticeReview.create({data:{practiceAssignmentId:practice.id,status:"follow_up",learnerFeedback:"Revisit the timing before the next lesson."}});

    let progress=await request().get("/learners/me/progress").set("Cookie",learner.cookie);
    let finesse=progress.body.concepts.find((concept:{versionId:string})=>concept.versionId==="finesse-v1");
    expect(progress.body.policyVersion).toBe("learning-path-v2");
    expect(progress.body.nextAction).toMatchObject({kind:"instructor_follow_up",href:`/practice/${practice.id}`,conceptVersionId:"finesse-v1"});
    expect(progress.body.summary).toMatchObject({instructorReviewedPractice:1,instructorFollowUps:1});
    expect(finesse).toMatchObject({status:"needs_review",evidence:{successfulPracticeDecisions:1,instructorReviewedPractice:1,instructorFollowUps:1}});
    expect(finesse.reasons.join(" ")).toContain("Instructor requested follow-up");

    await prisma.instructorPracticeReview.update({where:{practiceAssignmentId:practice.id},data:{status:"reviewed"}});
    progress=await request().get("/learners/me/progress").set("Cookie",learner.cookie);
    finesse=progress.body.concepts.find((concept:{versionId:string})=>concept.versionId==="finesse-v1");
    expect(finesse.status).toBe("demonstrated");
    expect(finesse.reasons.join(" ")).toContain("Instructor reviewed 1 completed practice deal");
  });
});

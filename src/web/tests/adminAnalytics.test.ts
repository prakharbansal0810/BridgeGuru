import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { hashCredential } from "@/lib/server/identity/password";
import { loginIpLimiter, signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

async function signup(email: string, role: "learner" | "instructor" | "host" | "seeker" = "learner") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: `Test ${role}`, role });
  await verifyEmail(email);
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

async function signupAdmin(email: string) {
  await prisma.user.create({
    data: { email, displayName: "Admin", credentialHash: await hashCredential("adminpass1"), roles: { create: { role: "admin" } } },
  });
  const res = await request().post("/auth/login").send({ identifier: email, password: "adminpass1" });
  return getSessionCookie(res);
}

async function createVerifiedInstructor(userId: string) {
  await prisma.instructorProfile.create({
    data: {
      userId,
      city: "Chennai",
      timezone: "IST",
      languages: "English",
      credential: "",
      bio: "bio",
      levels: ["beginner"],
      scheduleFrom: new Date("2026-08-01"),
      scheduleTo: new Date("2027-02-01"),
      slots: [{ day: "Mon", start: 18, end: 20, fmt: "group", cap: 5, enrolled: 0 }],
      rates: [{ region: "IN", one: 1000, grp: 500 }],
    },
  });
}

const instructorDraft = {
  city: "Pune",
  timezone: "IST",
  languages: "English",
  credential: "",
  bio: "bio",
  levels: ["beginner"],
  scheduleFrom: "2026-08-15",
  scheduleTo: "2027-02-15",
  slots: [{ day: "Mon", start: 19, end: 21, cap: 6, enrolled: 0, fmt: "group" }],
  rates: [{ region: "IN", one: 900, grp: 450 }],
  evidence: "evidence",
};

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  loginIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("GET /admin/analytics — access control", () => {
  it("requires admin", async () => {
    const learner = await signup("analytics-outsider@example.in");
    const res = await request().get("/admin/analytics").set("Cookie", learner.cookie);
    expect(res.status).toBe(403);
  });

  it("401s an unauthenticated request", async () => {
    const res = await request().get("/admin/analytics");
    expect(res.status).toBe(401);
  });
});

describe("GET /admin/analytics — aggregation", () => {
  it("counts users by role", async () => {
    await signup("analytics-l1@example.in", "learner");
    await signup("analytics-l2@example.in", "learner");
    await signup("analytics-i1@example.in", "instructor");
    await signup("analytics-h1@example.in", "host");
    const admin = await signupAdmin("analytics-admin1@example.in");

    const res = await request().get("/admin/analytics").set("Cookie", admin);
    expect(res.status).toBe(200);
    expect(res.body.analytics.usersByRole.learner).toBe(2);
    expect(res.body.analytics.usersByRole.instructor).toBe(1);
    expect(res.body.analytics.usersByRole.host).toBe(1);
    expect(res.body.analytics.usersByRole.admin).toBe(1);
    expect(res.body.analytics.usersByRole.seeker).toBe(0);
  });

  it("aggregates gross/commission/net revenue and buckets it by month", async () => {
    const instructor = await signup("analytics-instr2@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("analytics-learn2@example.in");
    const admin = await signupAdmin("analytics-admin2@example.in");

    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 2000, region: "IN" });

    const res = await request().get("/admin/analytics").set("Cookie", admin);
    expect(res.status).toBe(200);
    expect(res.body.analytics.revenue.grossTotal).toBe(2000);
    expect(res.body.analytics.revenue.commissionTotal).toBe(200); // 10%
    expect(res.body.analytics.revenue.netTotal).toBe(1800);
    expect(res.body.analytics.revenue.byMonth).toHaveLength(1);
    expect(res.body.analytics.revenue.byMonth[0].gross).toBe(2000);
    expect(res.body.analytics.revenue.byMonth[0].month).toMatch(/^\d{4}-\d{2}$/);
  });

  it("counts active vs cancelled instructor bookings", async () => {
    const instructor = await signup("analytics-instr3@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learnerA = await signup("analytics-learnA3@example.in");
    const learnerB = await signup("analytics-learnB3@example.in");
    const admin = await signupAdmin("analytics-admin3@example.in");

    const bookingA = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learnerA.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    // second learner can't take the same 1-slot-cap-5 slot twice without a
    // separate slot; reuse the same slot (cap 5) for a second active booking.
    await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learnerB.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });

    await request()
      .post(`/learners/me/bookings/${bookingA.body.booking.id}/cancel`)
      .set("Cookie", learnerA.cookie);

    const res = await request().get("/admin/analytics").set("Cookie", admin);
    expect(res.body.analytics.bookings.instructorActive).toBe(1);
    expect(res.body.analytics.bookings.instructorCancelled).toBe(1);
  });

  it("counts application decisions and computes the approval rate", async () => {
    const instructorA = await signup("analytics-app-a@example.in", "instructor");
    const instructorB = await signup("analytics-app-b@example.in", "instructor");
    const instructorC = await signup("analytics-app-c@example.in", "instructor");
    const admin = await signupAdmin("analytics-admin4@example.in");

    const applyA = await request().post("/instructors/apply").set("Cookie", instructorA.cookie).send(instructorDraft);
    const applyB = await request().post("/instructors/apply").set("Cookie", instructorB.cookie).send(instructorDraft);
    await request().post("/instructors/apply").set("Cookie", instructorC.cookie).send(instructorDraft); // left pending

    await request().post(`/admin/verifications/${applyA.body.application.id}/approve`).set("Cookie", admin);
    await request()
      .post(`/admin/verifications/${applyB.body.application.id}/reject`)
      .set("Cookie", admin)
      .send({ reason: "not enough evidence" });

    const res = await request().get("/admin/analytics").set("Cookie", admin);
    expect(res.body.analytics.applications.approved).toBe(1);
    expect(res.body.analytics.applications.rejected).toBe(1);
    expect(res.body.analytics.applications.pending).toBe(1);
    expect(res.body.analytics.applications.approvalRate).toBe(0.5);
  });

  it("returns a null approval rate when nothing has been decided yet", async () => {
    const admin = await signupAdmin("analytics-admin5@example.in");
    const res = await request().get("/admin/analytics").set("Cookie", admin);
    expect(res.body.analytics.applications.approvalRate).toBeNull();
  });

  it("counts open vs resolved reports", async () => {
    const a = await signup("analytics-rep-a@example.in");
    const b = await signup("analytics-rep-b@example.in");
    const c = await signup("analytics-rep-c@example.in");
    const admin = await signupAdmin("analytics-admin6@example.in");

    const report1 = await request().post("/messages/report").set("Cookie", a.cookie).send({ reportedId: b.userId, reason: "spam" });
    await request().post("/messages/report").set("Cookie", b.cookie).send({ reportedId: c.userId, reason: "abuse" }); // left open

    await request().post(`/admin/reports/${report1.body.report.id}/resolve`).set("Cookie", admin).send({ status: "dismissed" });

    const res = await request().get("/admin/analytics").set("Cookie", admin);
    expect(res.body.analytics.reports.open).toBe(1);
    expect(res.body.analytics.reports.resolved).toBe(1);
  });

  it("reports the MVP learning-loop conversion and instructor-review signals",async()=>{
    const instructor=await signup("analytics-loop-instructor@example.in","instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner=await signup("analytics-loop-learner@example.in");
    const admin=await signupAdmin("analytics-loop-admin@example.in");
    const booking=await request().post(`/instructors/${instructor.userId}/bookings`).set("Cookie",learner.cookie).send({slotIndices:[0],termMonths:1,paymentMethod:"Card",amount:1000,region:"IN",startDate:"2026-08-24"});
    const lesson=await request().post("/instructor-lessons").set("Cookie",instructor.cookie).send({level:"improver",objective:"Finesse and honour placement",durationMinutes:30});
    await request().post(`/instructor-lessons/${lesson.body.id}/outcome`).set("Cookie",instructor.cookie).send({outcome:"lightly_adapted"});
    const assignment=await request().post(`/instructor-lessons/${lesson.body.id}/assign`).set("Cookie",instructor.cookie).send({bookingId:booking.body.booking.id,slotIndex:0,occurrenceDate:"2026-08-24"});
    const practice=assignment.body.practiceAssignments[0];
    expect(practice).toBeTruthy();
    await prisma.cardPlayPracticeAssignment.update({where:{id:practice.id},data:{status:"completed",decisionPointStatus:"correct",completedAt:new Date()}});
    await prisma.instructorPracticeReview.create({data:{practiceAssignmentId:practice.id,status:"follow_up"}});
    await prisma.foundationProgress.create({data:{learnerId:learner.userId,conceptVersionId:"finesse-v1",completedAt:new Date()}});
    await prisma.sessionFeedback.create({data:{bookingId:booking.body.booking.id,slotIndex:0,occurrenceDate:"2026-08-24",rating:4,confidenceChange:"higher",pace:"about_right",renewalIntent:"maybe",note:"More bidding examples, please."}});
    await prisma.placementAssessment.createMany({data:[
      {userId:learner.userId,status:"completed",difficulty:"developing",dealData:{},completedAt:new Date()},
      {userId:learner.userId,status:"deal_in_progress",difficulty:"developing",dealData:{}},
    ]});

    const res=await request().get("/admin/analytics").set("Cookie",admin);
    expect(res.status).toBe(200);
    expect(res.body.analytics.learningLoop).toMatchObject({
      placementStarted:2,placementCompleted:1,placementCompletionRate:0.5,
      lessonDrafts:1,lessonOutcomesRecorded:1,lessonDraftsUsedOrLightlyAdapted:1,lessonAdoptionRate:1,
      practiceAssigned:assignment.body.practiceAssignments.length,practiceCompleted:1,
      practiceReviewed:1,practiceReviewRate:1,practiceFollowUps:1,foundationChecksCompleted:1,
      sessionFeedbackSubmitted:1,averageSessionRating:4,confidenceImproved:1,confidenceImprovementRate:1,
      paceAboutRight:1,paceFitRate:1,renewalInterested:1,renewalInterestRate:1,
    });
    expect(res.body.analytics.learningLoop.practiceCompletionRate).toBe(1/assignment.body.practiceAssignments.length);
  });
});

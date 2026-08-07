import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { hashCredential } from "@/lib/server/identity/password";
// This file now signs up more than 10 accounts (the production
// signupIpLimiter threshold) across its test cases — see
// booking.instructor.test.ts's identical import for the same reasoning.
// loginIpLimiter (5/min) is reset for the same reason: enough tests call
// signupAdmin (which logs in as the freshly-created admin) to exceed it too.
import { loginIpLimiter, signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

const validDraft = {
  city: "Pune",
  timezone: "IST",
  languages: "English, Marathi",
  credential: "BFI 640 master points",
  bio: "I teach the way I wish I had been taught.",
  levels: ["beginner"],
  years: 9,
  scheduleFrom: "2026-08-15",
  scheduleTo: "2027-02-15",
  slots: [{ day: "Mon", start: 19, end: 21, cap: 6, enrolled: 0, fmt: "group" }],
  rates: [{ region: "IN", one: 900, grp: 450 }],
  evidence: "2 references, Mumbai Bridge Club",
};

// /instructors/apply is gated by assertVerified (see lib/server/session.ts)
// — verify immediately so these tests exercise apply itself, not the gate
// (that's tests/verificationGate.test.ts's job).
async function signupInstructor(email: string) {
  const res = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: "Test Instructor",
    role: "instructor",
  });
  await verifyEmail(email);
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

async function signupAdmin() {
  // Not via POST /auth/signup — admin is deliberately never self-served
  // (see routes.ts's adultSignupSchema role enum) — created directly, the
  // same way the real seed script does it.
  await prisma.user.create({
    data: {
      email: "admin-test@example.in",
      displayName: "Admin",
      credentialHash: await hashCredential("adminpass1"),
      roles: { create: { role: "admin" } },
    },
  });
  const res = await request()
    .post("/auth/login")
    .send({ identifier: "admin-test@example.in", password: "adminpass1" });
  return getSessionCookie(res);
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  loginIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("POST /instructors/apply", () => {
  it("creates a pending application and reports status pending", async () => {
    const { cookie } = await signupInstructor("apply1@example.in");

    const res = await request().post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    expect(res.status).toBe(201);
    expect(res.body.application.status).toBe("pending");

    const status = await request().get("/instructors/me/status").set("Cookie", cookie);
    expect(status.body.status).toBe("pending");
  });

  it("does not appear in the public listing while pending", async () => {
    const { cookie } = await signupInstructor("apply2@example.in");
    await request().post("/instructors/apply").set("Cookie", cookie).send(validDraft);

    const listing = await request().get("/instructors");
    expect(listing.body.instructors).toEqual([]);
  });

  it("rejects a second application while one is already pending", async () => {
    const { cookie } = await signupInstructor("apply3@example.in");
    await request().post("/instructors/apply").set("Cookie", cookie).send(validDraft);

    const second = await request().post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    expect(second.status).toBe(409);
  });

  it("requires the instructor role — a learner is refused with 403", async () => {
    const signup = await request().post("/auth/signup").send({
      email: "learnerX@example.in",
      password: "password1",
      displayName: "Learner",
      role: "learner",
    });
    const cookie = getSessionCookie(signup);

    const res = await request().post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    expect(res.status).toBe(403);
  });

  it("rejects a draft with no published slots", async () => {
    const { cookie } = await signupInstructor("apply4@example.in");
    const res = await request()
      .post("/instructors/apply")
      .set("Cookie", cookie)
      .send({ ...validDraft, slots: [] });
    expect(res.status).toBe(400);
  });

  it("defaults to online-only with no country override when neither is specified", async () => {
    const { cookie, userId } = await signupInstructor("apply5@example.in");
    const res = await request().post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    expect(res.status).toBe(201);

    const application = await prisma.verificationApplication.findFirstOrThrow({ where: { applicantId: userId } });
    const draft = application.draftData as unknown as { modes: string[]; country: string };
    expect(draft.modes).toEqual(["online"]);
    expect(draft.country).toBe("IN");
  });

  it("rejects an in-person mode with no offline locations", async () => {
    const { cookie } = await signupInstructor("apply6@example.in");
    const res = await request()
      .post("/instructors/apply")
      .set("Cookie", cookie)
      .send({ ...validDraft, modes: ["inperson"], offlineLocations: [] });
    expect(res.status).toBe(400);
  });

  it("accepts an in-person mode with at least one offline location", async () => {
    const { cookie, userId } = await signupInstructor("apply7@example.in");
    const res = await request()
      .post("/instructors/apply")
      .set("Cookie", cookie)
      .send({ ...validDraft, country: "GB", modes: ["online", "inperson"], offlineLocations: ["Pune — Deccan Gymkhana"] });
    expect(res.status).toBe(201);

    const application = await prisma.verificationApplication.findFirstOrThrow({ where: { applicantId: userId } });
    const draft = application.draftData as unknown as { offlineLocations: string[]; country: string };
    expect(draft.offlineLocations).toEqual(["Pune — Deccan Gymkhana"]);
    expect(draft.country).toBe("GB");
  });
});

describe("admin verification workflow", () => {
  it("approving creates a public, verified InstructorProfile", async () => {
    const { cookie, userId } = await signupInstructor("approve1@example.in");
    const applyRes = await request().post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    const applicationId = applyRes.body.application.id as string;
    const adminCookie = await signupAdmin();

    const approveRes = await request()
      .post(`/admin/verifications/${applicationId}/approve`)
      .set("Cookie", adminCookie);
    expect(approveRes.status).toBe(200);

    const status = await request().get("/instructors/me/status").set("Cookie", cookie);
    expect(status.body.status).toBe("verified");

    const listing = await request().get("/instructors");
    expect(listing.body.instructors).toHaveLength(1);
    expect(listing.body.instructors[0].userId).toBe(userId);
    expect(listing.body.instructors[0].name).toBe("Test Instructor");

    const detail = await request().get(`/instructors/${userId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.instructor.city).toBe("Pune");
    // Regression: the public shape must expose verificationStatus — a
    // frontend rendering a verified badge needs a real field to read
    // instead of inferring "verified" from the row merely existing.
    expect(detail.body.instructor.verificationStatus).toBe("verified");
    expect(listing.body.instructors[0].verificationStatus).toBe("verified");
  });

  it("approving carries modes/offlineLocations/country through to the public profile", async () => {
    const { cookie, userId } = await signupInstructor("approve2@example.in");
    await request()
      .post("/instructors/apply")
      .set("Cookie", cookie)
      .send({ ...validDraft, country: "SG", modes: ["online", "inperson"], offlineLocations: ["Pune — Deccan Gymkhana"] });
    const adminCookie = await signupAdmin();
    const application = await prisma.verificationApplication.findFirstOrThrow({ where: { applicantId: userId } });
    await request().post(`/admin/verifications/${application.id}/approve`).set("Cookie", adminCookie);

    const detail = await request().get(`/instructors/${userId}`);
    expect(detail.body.instructor.country).toBe("SG");
    expect(detail.body.instructor.modes).toEqual(["online", "inperson"]);
    expect(detail.body.instructor.offlineLocations).toEqual(["Pune — Deccan Gymkhana"]);
  });

  it("approving carries accomplishments through to the public profile", async () => {
    const { cookie, userId } = await signupInstructor("approve3@example.in");
    await request()
      .post("/instructors/apply")
      .set("Cookie", cookie)
      .send({ ...validDraft, accomplishments: ["Runner-up, State Championship 2023", "15 years teaching"] });
    const adminCookie = await signupAdmin();
    const application = await prisma.verificationApplication.findFirstOrThrow({ where: { applicantId: userId } });
    await request().post(`/admin/verifications/${application.id}/approve`).set("Cookie", adminCookie);

    const detail = await request().get(`/instructors/${userId}`);
    expect(detail.body.instructor.accomplishments).toEqual(["Runner-up, State Championship 2023", "15 years teaching"]);
  });

  it("defaults accomplishments to an empty list when omitted", async () => {
    const { cookie, userId } = await signupInstructor("approve4@example.in");
    await request().post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    const adminCookie = await signupAdmin();
    const application = await prisma.verificationApplication.findFirstOrThrow({ where: { applicantId: userId } });
    await request().post(`/admin/verifications/${application.id}/approve`).set("Cookie", adminCookie);

    const detail = await request().get(`/instructors/${userId}`);
    expect(detail.body.instructor.accomplishments).toEqual([]);
  });

  it("rejecting records a reason and never creates a profile", async () => {
    const { cookie } = await signupInstructor("reject1@example.in");
    const applyRes = await request().post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    const applicationId = applyRes.body.application.id as string;
    const adminCookie = await signupAdmin();

    const rejectRes = await request()
      .post(`/admin/verifications/${applicationId}/reject`)
      .set("Cookie", adminCookie)
      .send({ reason: "Insufficient evidence" });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.application.rejectionReason).toBe("Insufficient evidence");

    const status = await request().get("/instructors/me/status").set("Cookie", cookie);
    expect(status.body.status).toBe("rejected");

    const listing = await request().get("/instructors");
    expect(listing.body.instructors).toEqual([]);
  });

  it("refuses to decide the same application twice", async () => {
    const { cookie } = await signupInstructor("double1@example.in");
    const applyRes = await request().post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    const applicationId = applyRes.body.application.id as string;
    const adminCookie = await signupAdmin();

    await request().post(`/admin/verifications/${applicationId}/approve`).set("Cookie", adminCookie);
    const second = await request().post(`/admin/verifications/${applicationId}/approve`).set("Cookie", adminCookie);
    expect(second.status).toBe(409);
  });

  it("a non-admin cannot reach the verification queue", async () => {
    const { cookie } = await signupInstructor("nonadmin1@example.in");
    const res = await request().get("/admin/verifications").set("Cookie", cookie);
    expect(res.status).toBe(403);
  });

  it("an unauthenticated caller gets 401, not 403, from admin routes", async () => {
    const res = await request().get("/admin/verifications");
    expect(res.status).toBe(401);
  });
});

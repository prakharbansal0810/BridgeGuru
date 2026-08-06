import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { hashCredential } from "../src/modules/identity/password";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";

const app = createApp();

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

async function signupInstructor(email: string) {
  const res = await request(app).post("/auth/signup").send({
    email,
    password: "password1",
    displayName: "Test Instructor",
    role: "instructor",
  });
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
  const res = await request(app)
    .post("/auth/login")
    .send({ identifier: "admin-test@example.in", password: "adminpass1" });
  return getSessionCookie(res);
}

beforeEach(async () => {
  await resetDb();
});

describe("POST /instructors/apply", () => {
  it("creates a pending application and reports status pending", async () => {
    const { cookie } = await signupInstructor("apply1@example.in");

    const res = await request(app).post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    expect(res.status).toBe(201);
    expect(res.body.application.status).toBe("pending");

    const status = await request(app).get("/instructors/me/status").set("Cookie", cookie);
    expect(status.body.status).toBe("pending");
  });

  it("does not appear in the public listing while pending", async () => {
    const { cookie } = await signupInstructor("apply2@example.in");
    await request(app).post("/instructors/apply").set("Cookie", cookie).send(validDraft);

    const listing = await request(app).get("/instructors");
    expect(listing.body.instructors).toEqual([]);
  });

  it("rejects a second application while one is already pending", async () => {
    const { cookie } = await signupInstructor("apply3@example.in");
    await request(app).post("/instructors/apply").set("Cookie", cookie).send(validDraft);

    const second = await request(app).post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    expect(second.status).toBe(409);
  });

  it("requires the instructor role — a learner is refused with 403", async () => {
    const signup = await request(app).post("/auth/signup").send({
      email: "learnerX@example.in",
      password: "password1",
      displayName: "Learner",
      role: "learner",
    });
    const cookie = getSessionCookie(signup);

    const res = await request(app).post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    expect(res.status).toBe(403);
  });

  it("rejects a draft with no published slots", async () => {
    const { cookie } = await signupInstructor("apply4@example.in");
    const res = await request(app)
      .post("/instructors/apply")
      .set("Cookie", cookie)
      .send({ ...validDraft, slots: [] });
    expect(res.status).toBe(400);
  });
});

describe("admin verification workflow", () => {
  it("approving creates a public, verified InstructorProfile", async () => {
    const { cookie, userId } = await signupInstructor("approve1@example.in");
    const applyRes = await request(app).post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    const applicationId = applyRes.body.application.id as string;
    const adminCookie = await signupAdmin();

    const approveRes = await request(app)
      .post(`/admin/verifications/${applicationId}/approve`)
      .set("Cookie", adminCookie);
    expect(approveRes.status).toBe(200);

    const status = await request(app).get("/instructors/me/status").set("Cookie", cookie);
    expect(status.body.status).toBe("verified");

    const listing = await request(app).get("/instructors");
    expect(listing.body.instructors).toHaveLength(1);
    expect(listing.body.instructors[0].userId).toBe(userId);
    expect(listing.body.instructors[0].name).toBe("Test Instructor");

    const detail = await request(app).get(`/instructors/${userId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.instructor.city).toBe("Pune");
    // Regression: the public shape must expose verificationStatus — a
    // frontend rendering a verified badge needs a real field to read
    // instead of inferring "verified" from the row merely existing.
    expect(detail.body.instructor.verificationStatus).toBe("verified");
    expect(listing.body.instructors[0].verificationStatus).toBe("verified");
  });

  it("rejecting records a reason and never creates a profile", async () => {
    const { cookie } = await signupInstructor("reject1@example.in");
    const applyRes = await request(app).post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    const applicationId = applyRes.body.application.id as string;
    const adminCookie = await signupAdmin();

    const rejectRes = await request(app)
      .post(`/admin/verifications/${applicationId}/reject`)
      .set("Cookie", adminCookie)
      .send({ reason: "Insufficient evidence" });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.application.rejectionReason).toBe("Insufficient evidence");

    const status = await request(app).get("/instructors/me/status").set("Cookie", cookie);
    expect(status.body.status).toBe("rejected");

    const listing = await request(app).get("/instructors");
    expect(listing.body.instructors).toEqual([]);
  });

  it("refuses to decide the same application twice", async () => {
    const { cookie } = await signupInstructor("double1@example.in");
    const applyRes = await request(app).post("/instructors/apply").set("Cookie", cookie).send(validDraft);
    const applicationId = applyRes.body.application.id as string;
    const adminCookie = await signupAdmin();

    await request(app).post(`/admin/verifications/${applicationId}/approve`).set("Cookie", adminCookie);
    const second = await request(app).post(`/admin/verifications/${applicationId}/approve`).set("Cookie", adminCookie);
    expect(second.status).toBe(409);
  });

  it("a non-admin cannot reach the verification queue", async () => {
    const { cookie } = await signupInstructor("nonadmin1@example.in");
    const res = await request(app).get("/admin/verifications").set("Cookie", cookie);
    expect(res.status).toBe(403);
  });

  it("an unauthenticated caller gets 401, not 403, from admin routes", async () => {
    const res = await request(app).get("/admin/verifications");
    expect(res.status).toBe(401);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { hashCredential } from "@/lib/server/identity/password";
import { signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";

// Admin-driven verification (ADR-004). Outbound email is a console stub on
// the pilot deployment, so a tester never receives their verification link
// and assertVerified blocks them from booking. This lets an admin vouch for
// an account directly, which is the pilot stopgap until a real email
// provider is configured.

async function signupAdmin() {
  await prisma.user.create({
    data: {
      email: "verify-admin@example.in",
      displayName: "Admin",
      credentialHash: await hashCredential("adminpass1"),
      roles: { create: { role: "admin" } },
    },
  });
  const res = await request().post("/auth/login").send({ identifier: "verify-admin@example.in", password: "adminpass1" });
  return getSessionCookie(res);
}

/** A self-registered tester: real signup, deliberately never verified. */
async function signupTester(email = "tester@example.in") {
  const res = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: "Pilot Tester",
    role: "learner",
  });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("admin toggles instructor AI-content access (ADR-020)", () => {
  it("flips aiContentEnabled on an instructor and surfaces it in the user list; refuses a non-instructor", async () => {
    const adminCookie = await signupAdmin();
    signupIpLimiter.resetKey("direct");
    const learner = await signupTester("ai-toggle-learner@example.in");
    signupIpLimiter.resetKey("direct");
    const instr = await request().post("/auth/signup").send({ email: "ai-toggle-instr@example.in", password: "password1", displayName: "Coach", role: "instructor" });
    const instrId = instr.body.user.id as string;
    await prisma.instructorProfile.create({ data: { userId: instrId, city: "Chennai", timezone: "IST", languages: "English", credential: "T", bio: "Teaches.", levels: ["improver"], scheduleFrom: new Date("2026-08-01"), scheduleTo: new Date("2027-02-01") } });

    const on = await request().patch(`/admin/users/${instrId}`).set("cookie", adminCookie).send({ aiContentEnabled: true });
    expect(on.status).toBe(204);
    expect((await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instrId } })).aiContentEnabled).toBe(true);

    const list = await request().get("/admin/users").query({ q: "ai-toggle-instr" }).set("cookie", adminCookie);
    expect(list.body.users[0].aiContentEnabled).toBe(true);

    // A learner has no instructor profile — the toggle 404s.
    expect((await request().patch(`/admin/users/${learner.userId}`).set("cookie", adminCookie).send({ aiContentEnabled: true })).status).toBe(404);
    const learnerRow = (await request().get("/admin/users").query({ q: "ai-toggle-learner" }).set("cookie", adminCookie)).body.users[0];
    expect(learnerRow.aiContentEnabled).toBeNull();
  });
});

describe("admin marks a user verified", () => {
  it("stamps emailVerifiedAt and reports the user as verified", async () => {
    const adminCookie = await signupAdmin();
    const tester = await signupTester();

    expect((await prisma.user.findUniqueOrThrow({ where: { id: tester.userId } })).emailVerifiedAt).toBeNull();

    const res = await request()
      .patch(`/admin/users/${tester.userId}`)
      .set("cookie", adminCookie)
      .send({ verified: true });
    expect(res.status).toBe(204);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: tester.userId } });
    expect(after.emailVerifiedAt).not.toBeNull();
  });

  // The whole point of the feature: an unverified tester is blocked from
  // the booking flow, and being vouched for unblocks it.
  it("unblocks a tester who was previously refused for being unverified", async () => {
    const adminCookie = await signupAdmin();
    const tester = await signupTester("blocked@example.in");

    // Booking runs assertVerified before it looks anything up, so an
    // unverified caller is refused even for an instructor that doesn't
    // exist. That makes the 403-vs-404 flip below a precise read on the
    // verification gate specifically, rather than on booking in general.
    const booking = {
      slotIndices: [0],
      termMonths: 1,
      paymentMethod: "Card",
      region: "IN",
      amount: 500,
      startDate: "2026-09-01",
    };
    const before = await request()
      .post("/instructors/00000000-0000-0000-0000-000000000000/bookings")
      .set("cookie", tester.cookie)
      .send(booking);
    expect(before.status).toBe(403);

    expect((await request().get("/auth/me").set("cookie", tester.cookie)).body.user.emailVerified).toBe(false);

    await request().patch(`/admin/users/${tester.userId}`).set("cookie", adminCookie).send({ verified: true });

    const me = await request().get("/auth/me").set("cookie", tester.cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.emailVerified).toBe(true);

    // Past the gate now: the same call fails on the missing instructor
    // instead of on verification.
    const after = await request()
      .post("/instructors/00000000-0000-0000-0000-000000000000/bookings")
      .set("cookie", tester.cookie)
      .send(booking);
    expect(after.status).not.toBe(403);
  });

  it("is idempotent — verifying an already-verified user does not move the timestamp", async () => {
    const adminCookie = await signupAdmin();
    const tester = await signupTester("twice@example.in");

    await request().patch(`/admin/users/${tester.userId}`).set("cookie", adminCookie).send({ verified: true });
    const first = (await prisma.user.findUniqueOrThrow({ where: { id: tester.userId } })).emailVerifiedAt;

    await request().patch(`/admin/users/${tester.userId}`).set("cookie", adminCookie).send({ verified: true });
    const second = (await prisma.user.findUniqueOrThrow({ where: { id: tester.userId } })).emailVerifiedAt;

    expect(second).toEqual(first);
  });

  // Vouching for a user is an admin capability that bypasses a security
  // control, so it must be locked to admins as tightly as every other
  // /api/admin route.
  it("refuses a non-admin", async () => {
    const tester = await signupTester("notadmin@example.in");
    const victim = await signupTester("victim@example.in");

    const res = await request()
      .patch(`/admin/users/${victim.userId}`)
      .set("cookie", tester.cookie)
      .send({ verified: true });

    expect(res.status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: victim.userId } })).emailVerifiedAt).toBeNull();
  });

  it("refuses an anonymous caller", async () => {
    const victim = await signupTester("anon-victim@example.in");
    const res = await request().patch(`/admin/users/${victim.userId}`).send({ verified: true });
    expect(res.status).toBe(401);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: victim.userId } })).emailVerifiedAt).toBeNull();
  });

  // The endpoint already handles status changes; adding `verified` must not
  // break that, and a body carrying neither field is a bad request rather
  // than a silent no-op.
  it("still supports status changes, and rejects an empty body", async () => {
    const adminCookie = await signupAdmin();
    const tester = await signupTester("statuschange@example.in");

    const ok = await request()
      .patch(`/admin/users/${tester.userId}`)
      .set("cookie", adminCookie)
      .send({ status: "suspended" });
    expect(ok.status).toBe(204);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: tester.userId } })).status).toBe("suspended");

    const empty = await request().patch(`/admin/users/${tester.userId}`).set("cookie", adminCookie).send({});
    expect(empty.status).toBe(400);
  });
});

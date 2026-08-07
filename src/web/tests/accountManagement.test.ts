import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { hashCredential } from "@/lib/server/identity/password";
// This file signs up far more than 10 accounts (the production
// signupIpLimiter threshold) across its test cases — see
// booking.instructor.test.ts's identical import for the same reasoning.
import { loginIpLimiter, signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

// Some flows below (booking cancellation starts from a real booking) go
// through assertVerified (see lib/server/session.ts) — verify immediately
// so this file exercises account management itself, not the gate (that's
// tests/verificationGate.test.ts's job).
async function signup(email: string, role: "learner" | "instructor" | "seeker" | "host" = "learner") {
  const res = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: `Test ${role}`,
    role,
  });
  await verifyEmail(email);
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

/** Same pattern as marketplace.instructor.test.ts's signupAdmin — admin is never self-served. */
async function signupAdmin(email = "admin-am@example.in") {
  const user = await prisma.user.create({
    data: {
      email,
      displayName: "Admin",
      credentialHash: await hashCredential("adminpass1"),
      roles: { create: { role: "admin" } },
    },
  });
  const res = await request().post("/auth/login").send({ identifier: email, password: "adminpass1" });
  return { cookie: getSessionCookie(res), userId: user.id };
}

async function createVerifiedInstructor(userId: string) {
  await prisma.instructorProfile.create({
    data: {
      userId,
      city: "Chennai",
      timezone: "IST",
      languages: "English",
      credential: "BFI 480 master points",
      bio: "Test instructor bio.",
      levels: ["beginner"],
      scheduleFrom: new Date("2026-08-01"),
      scheduleTo: new Date("2027-02-01"),
      slots: [{ day: "Mon", start: 18, end: 20, fmt: "group", cap: 2, enrolled: 0 }],
      rates: [{ region: "IN", one: 1000, grp: 500 }],
    },
  });
}

async function createVerifiedHost(userId: string) {
  await prisma.hostProfile.create({
    data: {
      userId,
      city: "Bengaluru",
      timezone: "IST",
      credential: "ACBL 300 master points",
      bio: "Test host bio.",
      standard: "improver",
      system: "2/1 Game Force",
      modes: ["online"],
      scheduleFrom: new Date("2026-08-01"),
      scheduleTo: new Date("2027-02-01"),
      slots: [{ day: "Tue", start: 19, end: 20, cap: 1, enrolled: 0 }],
      rates: [{ region: "IN", fee: 400 }],
    },
  });
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  loginIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("POST /learners/me/bookings/:id/cancel", () => {
  it("cancels the booking and frees the slot vacancy", async () => {
    const instructor = await signup("instrcancel1@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("learnercancel1@example.in");

    const bookRes = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-10" });
    const bookingId = bookRes.body.booking.id as string;

    const before = await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instructor.userId } });
    expect((before.slots as unknown as { enrolled: number }[])[0]?.enrolled).toBe(1);

    const cancelRes = await request().post(`/learners/me/bookings/${bookingId}/cancel`).set("Cookie", learner.cookie);
    expect(cancelRes.status).toBe(204);

    const after = await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instructor.userId } });
    expect((after.slots as unknown as { enrolled: number }[])[0]?.enrolled).toBe(0);

    const occView = await request().get("/learners/me/sessions").set("Cookie", learner.cookie);
    expect(occView.body.sessions).toHaveLength(0);
  });

  it("refuses to cancel a booking that isn't the caller's", async () => {
    const instructor = await signup("instrcancel2@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learnerA = await signup("learnerA2@example.in");
    const learnerB = await signup("learnerB2@example.in");

    const bookRes = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learnerA.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    const bookingId = bookRes.body.booking.id as string;

    const res = await request().post(`/learners/me/bookings/${bookingId}/cancel`).set("Cookie", learnerB.cookie);
    expect(res.status).toBe(404);
  });

  it("refuses to cancel an already-cancelled booking", async () => {
    const instructor = await signup("instrcancel3@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("learnercancel3@example.in");

    const bookRes = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    const bookingId = bookRes.body.booking.id as string;

    await request().post(`/learners/me/bookings/${bookingId}/cancel`).set("Cookie", learner.cookie);
    const second = await request().post(`/learners/me/bookings/${bookingId}/cancel`).set("Cookie", learner.cookie);
    expect(second.status).toBe(409);
  });
});

describe("POST /seekers/me/bookings/:id/cancel", () => {
  it("cancels the booking and frees the slot vacancy", async () => {
    const host = await signup("hostcancel1@example.in", "host");
    await createVerifiedHost(host.userId);
    const seeker = await signup("seekercancel1@example.in", "seeker");

    const bookRes = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 1000, region: "IN" });
    const bookingId = bookRes.body.booking.id as string;

    const cancelRes = await request().post(`/seekers/me/bookings/${bookingId}/cancel`).set("Cookie", seeker.cookie);
    expect(cancelRes.status).toBe(204);

    const after = await prisma.hostProfile.findUniqueOrThrow({ where: { userId: host.userId } });
    expect((after.slots as unknown as { enrolled: number }[])[0]?.enrolled).toBe(0);

    const listRes = await request().get("/seekers/me/bookings").set("Cookie", seeker.cookie);
    expect(listRes.body.bookings).toHaveLength(0);
  });

  it("refuses to cancel a booking that isn't the caller's", async () => {
    const host = await signup("hostcancel2@example.in", "host");
    await createVerifiedHost(host.userId);
    const seekerA = await signup("seekerA2@example.in", "seeker");
    const seekerB = await signup("seekerB2@example.in", "seeker");

    const bookRes = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seekerA.cookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 1000, region: "IN" });
    const bookingId = bookRes.body.booking.id as string;

    const res = await request().post(`/seekers/me/bookings/${bookingId}/cancel`).set("Cookie", seekerB.cookie);
    expect(res.status).toBe(404);
  });
});

describe("GET /admin/users + PATCH /admin/users/:id", () => {
  it("lists users and filters by a search query", async () => {
    const admin = await signupAdmin();
    await signup("findme@example.in");
    await signup("someoneelse@example.in");

    const all = await request().get("/admin/users").set("Cookie", admin.cookie);
    expect(all.status).toBe(200);
    expect(all.body.users.length).toBeGreaterThanOrEqual(3); // admin + the two signups

    const filtered = await request().get("/admin/users").query({ q: "findme" }).set("Cookie", admin.cookie);
    expect(filtered.body.users).toHaveLength(1);
    expect(filtered.body.users[0].email).toBe("findme@example.in");
  });

  it("suspends an account, blocking future logins, then reactivates it", async () => {
    const admin = await signupAdmin();
    const learner = await signup("suspendme@example.in");

    const suspendRes = await request()
      .patch(`/admin/users/${learner.userId}`)
      .set("Cookie", admin.cookie)
      .send({ status: "suspended" });
    expect(suspendRes.status).toBe(204);

    const loginBlocked = await request()
      .post("/auth/login")
      .send({ identifier: "suspendme@example.in", password: "password1" });
    expect(loginBlocked.status).toBe(403);

    const reactivateRes = await request()
      .patch(`/admin/users/${learner.userId}`)
      .set("Cookie", admin.cookie)
      .send({ status: "active" });
    expect(reactivateRes.status).toBe(204);

    const loginAllowed = await request()
      .post("/auth/login")
      .send({ identifier: "suspendme@example.in", password: "password1" });
    expect(loginAllowed.status).toBe(200);
  });

  it("refuses to suspend an admin account", async () => {
    const admin = await signupAdmin();
    const otherAdmin = await signupAdmin("admin-am-2@example.in");

    const res = await request()
      .patch(`/admin/users/${otherAdmin.userId}`)
      .set("Cookie", admin.cookie)
      .send({ status: "suspended" });
    expect(res.status).toBe(400);
  });

  it("refuses to deactivate an admin account", async () => {
    const admin = await signupAdmin();
    const otherAdmin = await signupAdmin("admin-am-3@example.in");

    const res = await request()
      .patch(`/admin/users/${otherAdmin.userId}`)
      .set("Cookie", admin.cookie)
      .send({ status: "deactivated" });
    expect(res.status).toBe(400);
  });

  it("deactivates an account on the user's behalf, then reactivates it", async () => {
    const admin = await signupAdmin();
    const learner = await signup("admindeactivate@example.in");

    const deactivateRes = await request()
      .patch(`/admin/users/${learner.userId}`)
      .set("Cookie", admin.cookie)
      .send({ status: "deactivated" });
    expect(deactivateRes.status).toBe(204);

    const loginBlocked = await request()
      .post("/auth/login")
      .send({ identifier: "admindeactivate@example.in", password: "password1" });
    expect(loginBlocked.status).toBe(403);
    expect(loginBlocked.body.error).toMatch(/deactivated/);

    const reactivateRes = await request()
      .patch(`/admin/users/${learner.userId}`)
      .set("Cookie", admin.cookie)
      .send({ status: "active" });
    expect(reactivateRes.status).toBe(204);

    const loginAllowed = await request()
      .post("/auth/login")
      .send({ identifier: "admindeactivate@example.in", password: "password1" });
    expect(loginAllowed.status).toBe(200);
  });

  it("an admin status change kills the account's existing live session immediately", async () => {
    const admin = await signupAdmin();
    const learner = await signup("adminkillsession@example.in");

    const stillSignedInBefore = await request().get("/auth/me").set("Cookie", learner.cookie);
    expect(stillSignedInBefore.status).toBe(200);

    await request().patch(`/admin/users/${learner.userId}`).set("Cookie", admin.cookie).send({ status: "suspended" });

    const signedOutAfter = await request().get("/auth/me").set("Cookie", learner.cookie);
    expect(signedOutAfter.status).toBe(401);
  });

  it("requires the admin role", async () => {
    const learner = await signup("notadmin@example.in");
    const res = await request().get("/admin/users").set("Cookie", learner.cookie);
    expect(res.status).toBe(403);
  });
});

describe("POST /auth/deactivate", () => {
  it("deactivates the account (soft delete) and revokes the session", async () => {
    const learner = await signup("deactivateme@example.in");

    const res = await request().post("/auth/deactivate").set("Cookie", learner.cookie);
    expect(res.status).toBe(204);

    const meAfter = await request().get("/auth/me").set("Cookie", learner.cookie);
    expect(meAfter.status).toBe(401);

    // The row is never deleted — only the status changes.
    const user = await prisma.user.findUniqueOrThrow({ where: { id: learner.userId } });
    expect(user.status).toBe("deactivated");
  });

  it("blocks future logins with a distinct message", async () => {
    const learner = await signup("deactivatelogin@example.in");
    await request().post("/auth/deactivate").set("Cookie", learner.cookie);

    const res = await request().post("/auth/login").send({ identifier: "deactivatelogin@example.in", password: "password1" });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/deactivated/);
  });

  it("revokes every session, not just the one that requested it", async () => {
    const learner = await signup("deactivatemulti@example.in");
    const secondLogin = await request().post("/auth/login").send({ identifier: "deactivatemulti@example.in", password: "password1" });
    const secondCookie = getSessionCookie(secondLogin);

    await request().post("/auth/deactivate").set("Cookie", learner.cookie);

    const stillSignedIn = await request().get("/auth/me").set("Cookie", secondCookie);
    expect(stillSignedIn.status).toBe(401);
  });

  it("refuses to deactivate a guardian with children still linked", async () => {
    const guardian = await signup("guardiandeactivate@example.in");
    await request().post("/auth/children").set("Cookie", guardian.cookie).send({ name: "Kid" });

    const res = await request().post("/auth/deactivate").set("Cookie", guardian.cookie);
    expect(res.status).toBe(409);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: guardian.userId } });
    expect(user.status).toBe("active");
  });

  it("requires authentication", async () => {
    const res = await request().post("/auth/deactivate");
    expect(res.status).toBe(401);
  });
});

describe("PATCH /auth/me", () => {
  it("updates the display name without touching verification status", async () => {
    const learner = await signup("editname@example.in");
    // Verify email first so we can confirm renaming alone doesn't reset it.
    const token = (await prisma.verificationToken.findFirstOrThrow({ where: { userId: learner.userId } })).token;
    await request().get("/auth/verify").query({ token });

    const res = await request().patch("/auth/me").set("Cookie", learner.cookie).send({ displayName: "New Name" });
    expect(res.status).toBe(200);
    expect(res.body.user.displayName).toBe("New Name");
    expect(res.body.user.emailVerified).toBe(true);
  });

  it("changing email resets emailVerified and issues a fresh token", async () => {
    const learner = await signup("editemail@example.in");
    const token = (await prisma.verificationToken.findFirstOrThrow({ where: { userId: learner.userId } })).token;
    await request().get("/auth/verify").query({ token });

    const res = await request()
      .patch("/auth/me")
      .set("Cookie", learner.cookie)
      .send({ email: "editemail-new@example.in" });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("editemail-new@example.in");
    expect(res.body.user.emailVerified).toBe(false);

    const newTokenCount = await prisma.verificationToken.count({
      where: { userId: learner.userId, channel: "email", consumedAt: null },
    });
    expect(newTokenCount).toBe(1);
  });

  it("refuses to change email to one already in use", async () => {
    await signup("taken@example.in");
    const learner = await signup("wants-taken@example.in");

    const res = await request().patch("/auth/me").set("Cookie", learner.cookie).send({ email: "taken@example.in" });
    expect(res.status).toBe(409);
  });

  it("requires authentication", async () => {
    const res = await request().patch("/auth/me").send({ displayName: "x" });
    expect(res.status).toBe(401);
  });
});

describe("POST /auth/password/change", () => {
  it("changes the password and the new one works for login", async () => {
    const learner = await signup("changepw@example.in");

    const res = await request()
      .post("/auth/password/change")
      .set("Cookie", learner.cookie)
      .send({ currentPassword: "password1", newPassword: "newpassword2" });
    expect(res.status).toBe(204);

    loginIpLimiter.resetKey("direct");
    const login = await request().post("/auth/login").send({ identifier: "changepw@example.in", password: "newpassword2" });
    expect(login.status).toBe(200);
  });

  it("refuses with the wrong current password", async () => {
    const learner = await signup("changepwwrong@example.in");

    const res = await request()
      .post("/auth/password/change")
      .set("Cookie", learner.cookie)
      .send({ currentPassword: "wrongpassword", newPassword: "newpassword2" });
    expect(res.status).toBe(400);
  });

  it("requires authentication", async () => {
    const res = await request().post("/auth/password/change").send({ currentPassword: "a", newPassword: "newpassword2" });
    expect(res.status).toBe(401);
  });
});

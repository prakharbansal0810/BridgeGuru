import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

/**
 * Coverage for assertVerified/requireVerified (lib/server/session.ts) —
 * the gate task #70 added in front of instructor/host apply, instructor/host
 * booking, and messaging. Each gated action gets three cases: blocked (an
 * account with an email on file but not yet verified), allowed (same
 * account once verified), and — where the action isn't role-gated to a
 * type a child account could never hold — exempt (a child account, which
 * has neither email nor phone at all and so is never asked to verify;
 * see useSession's isVerified / getSession's isVerified computation for
 * the same rule mirrored client-side).
 */

async function signup(email: string, role: "learner" | "instructor" | "host" = "learner") {
  const res = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: `Test ${role}`,
    role,
  });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

async function createChild(guardianCookie: string): Promise<string> {
  const res = await request().post("/auth/children").set("Cookie", guardianCookie).send({ name: "Kid" });
  const login = await request()
    .post("/auth/login")
    .send({ identifier: res.body.child.username, password: res.body.child.pin });
  return getSessionCookie(login);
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
      slots: [{ day: "Mon", start: 18, end: 20, fmt: "group", cap: 6, enrolled: 0 }],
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
      slots: [{ day: "Tue", start: 19, end: 20, cap: 4, enrolled: 0 }],
      rates: [{ region: "IN", fee: 400 }],
    },
  });
}

const instructorDraft = {
  city: "Pune",
  timezone: "IST",
  languages: "English",
  credential: "BFI 640 master points",
  bio: "I teach the way I wish I had been taught.",
  levels: ["beginner"],
  scheduleFrom: "2026-08-15",
  scheduleTo: "2027-02-15",
  slots: [{ day: "Mon", start: 19, end: 21, cap: 6, enrolled: 0, fmt: "group" }],
  rates: [{ region: "IN", one: 900, grp: 450 }],
  evidence: "2 references, Mumbai Bridge Club",
};

const hostDraft = {
  city: "Mumbai",
  timezone: "IST",
  credential: "BFI 1,150 master points",
  bio: "Looking for one partner for the BFI Nationals.",
  standard: "competitive",
  system: "Precision, Italian carding",
  modes: ["online"],
  scheduleFrom: "2026-08-01",
  scheduleTo: "2027-02-01",
  slots: [{ day: "Sat", start: 16, end: 18, cap: 1, enrolled: 0 }],
  rates: [{ region: "IN", fee: 600 }],
  evidence: "Club membership since 2015",
};

const VERIFY_MESSAGE = /verify your email or phone/i;

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("POST /instructors/apply — verification gate", () => {
  it("403s an unverified instructor account", async () => {
    const { cookie } = await signup("gate-instr1@example.in", "instructor");
    const res = await request().post("/instructors/apply").set("Cookie", cookie).send(instructorDraft);
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(VERIFY_MESSAGE);
  });

  it("allows the same account once verified", async () => {
    const { cookie } = await signup("gate-instr2@example.in", "instructor");
    await verifyEmail("gate-instr2@example.in");
    const res = await request().post("/instructors/apply").set("Cookie", cookie).send(instructorDraft);
    expect(res.status).toBe(201);
  });
});

describe("POST /hosts/apply — verification gate", () => {
  it("403s an unverified host account", async () => {
    const { cookie } = await signup("gate-host1@example.in", "host");
    const res = await request().post("/hosts/apply").set("Cookie", cookie).send(hostDraft);
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(VERIFY_MESSAGE);
  });

  it("allows the same account once verified", async () => {
    const { cookie } = await signup("gate-host2@example.in", "host");
    await verifyEmail("gate-host2@example.in");
    const res = await request().post("/hosts/apply").set("Cookie", cookie).send(hostDraft);
    expect(res.status).toBe(201);
  });
});

describe("POST /instructors/:userId/bookings — verification gate", () => {
  it("403s an unverified learner", async () => {
    const instructor = await signup("gate-instr3@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("gate-learner1@example.in");

    const res = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(VERIFY_MESSAGE);
  });

  it("allows the same learner once verified", async () => {
    const instructor = await signup("gate-instr4@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const learner = await signup("gate-learner2@example.in");
    await verifyEmail("gate-learner2@example.in");

    const res = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", learner.cookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(res.status).toBe(201);
  });

  it("exempts a child account (no email/phone of its own)", async () => {
    const instructor = await signup("gate-instr5@example.in", "instructor");
    await createVerifiedInstructor(instructor.userId);
    const guardian = await signup("gate-guardian1@example.in");
    await verifyEmail("gate-guardian1@example.in");
    const childCookie = await createChild(guardian.cookie);

    const res = await request()
      .post(`/instructors/${instructor.userId}/bookings`)
      .set("Cookie", childCookie)
      .send({ slotIndices: [0], termMonths: 1, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(res.status).toBe(201);
  });
});

describe("POST /hosts/:userId/bookings — verification gate", () => {
  it("403s an unverified seeker", async () => {
    const host = await signup("gate-host3@example.in", "host");
    await createVerifiedHost(host.userId);
    const seeker = await signup("gate-seeker1@example.in");

    const res = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 400, region: "IN" });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(VERIFY_MESSAGE);
  });

  it("allows the same seeker once verified", async () => {
    const host = await signup("gate-host4@example.in", "host");
    await createVerifiedHost(host.userId);
    const seeker = await signup("gate-seeker2@example.in");
    await verifyEmail("gate-seeker2@example.in");

    const res = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 400, region: "IN" });
    expect(res.status).toBe(201);
  });

  it("exempts a child account", async () => {
    const host = await signup("gate-host5@example.in", "host");
    await createVerifiedHost(host.userId);
    const guardian = await signup("gate-guardian2@example.in");
    await verifyEmail("gate-guardian2@example.in");
    const childCookie = await createChild(guardian.cookie);

    const res = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", childCookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 400, region: "IN" });
    expect(res.status).toBe(201);
  });
});

describe("POST /messages — verification gate", () => {
  it("403s an unverified sender", async () => {
    const a = await signup("gate-msg-a1@example.in");
    const b = await signup("gate-msg-b1@example.in");
    const res = await request().post("/messages").set("Cookie", a.cookie).send({ recipientId: b.userId, body: "Hi" });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(VERIFY_MESSAGE);
  });

  it("allows the same sender once verified", async () => {
    const a = await signup("gate-msg-a2@example.in");
    await verifyEmail("gate-msg-a2@example.in");
    const b = await signup("gate-msg-b2@example.in");
    const res = await request().post("/messages").set("Cookie", a.cookie).send({ recipientId: b.userId, body: "Hi" });
    expect(res.status).toBe(201);
  });

  it("exempts a child sender", async () => {
    const guardian = await signup("gate-guardian3@example.in");
    await verifyEmail("gate-guardian3@example.in");
    const childCookie = await createChild(guardian.cookie);
    const b = await signup("gate-msg-b3@example.in");

    const res = await request().post("/messages").set("Cookie", childCookie).send({ recipientId: b.userId, body: "Hi" });
    expect(res.status).toBe(201);
  });
});

describe("POST /messages/propose-meeting — verification gate", () => {
  async function makeInstructorWithLocation(email: string): Promise<string> {
    const instructor = await signup(email, "instructor");
    await prisma.instructorProfile.create({
      data: {
        userId: instructor.userId,
        city: "Chennai",
        timezone: "IST",
        languages: "English",
        credential: "BFI",
        bio: "bio",
        levels: ["beginner"],
        modes: ["online", "inperson"],
        offlineLocations: ["Chennai Bridge Club"],
        scheduleFrom: new Date("2026-01-01"),
        scheduleTo: new Date("2027-01-01"),
      },
    });
    return instructor.userId;
  }

  it("403s an unverified proposer", async () => {
    const recipientId = await makeInstructorWithLocation("gate-propose-instr1@example.in");
    const a = await signup("gate-propose-a1@example.in");
    const res = await request()
      .post("/messages/propose-meeting")
      .set("Cookie", a.cookie)
      .send({ recipientId, location: "Chennai Bridge Club", date: "2026-09-01", time: "10:00" });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(VERIFY_MESSAGE);
  });

  it("allows the same proposer once verified", async () => {
    const recipientId = await makeInstructorWithLocation("gate-propose-instr2@example.in");
    const a = await signup("gate-propose-a2@example.in");
    await verifyEmail("gate-propose-a2@example.in");
    const res = await request()
      .post("/messages/propose-meeting")
      .set("Cookie", a.cookie)
      .send({ recipientId, location: "Chennai Bridge Club", date: "2026-09-01", time: "10:00" });
    expect(res.status).toBe(201);
  });
});

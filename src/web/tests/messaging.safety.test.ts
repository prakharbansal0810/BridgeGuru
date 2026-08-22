import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { hashCredential } from "@/lib/server/identity/password";
import { signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";
import { BRAND_NAME } from "@/lib/brand";

// Messaging is gated by assertVerified (see lib/server/session.ts) — verify
// immediately so these tests exercise the content filter itself, not the
// verification gate (that's tests/verificationGate.test.ts's job).
async function signup(email: string, name: string) {
  const res = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: name,
    role: "learner",
  });
  await verifyEmail(email);
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

async function signupAdmin() {
  await prisma.user.create({
    data: {
      email: "safety-admin@example.in",
      displayName: "Admin",
      credentialHash: await hashCredential("adminpass1"),
      roles: { create: { role: "admin" } },
    },
  });
  const res = await request().post("/auth/login").send({ identifier: "safety-admin@example.in", password: "adminpass1" });
  return getSessionCookie(res);
}

/** Creates a bare instructor row (bypassing the apply/approve flow — not what this file is testing) with real offlineLocations. */
async function makeInstructor(email: string, offlineLocations: string[]) {
  const user = await prisma.user.create({
    data: { email, displayName: "Test Instructor", credentialHash: await hashCredential("password1"), roles: { create: { role: "instructor" } } },
  });
  await prisma.instructorProfile.create({
    data: {
      userId: user.id,
      city: "Pune",
      timezone: "IST",
      languages: "English",
      credential: "BFI",
      bio: "bio",
      levels: ["beginner"],
      modes: ["online", "inperson"],
      offlineLocations,
      scheduleFrom: new Date("2026-01-01"),
      scheduleTo: new Date("2027-01-01"),
    },
  });
  return user.id;
}

/** Creates a bare host row with just a city (host's only "location"). */
async function makeHost(email: string, city: string) {
  const user = await prisma.user.create({
    data: { email, displayName: "Test Host", credentialHash: await hashCredential("password1"), roles: { create: { role: "host" } } },
  });
  await prisma.hostProfile.create({
    data: {
      userId: user.id,
      city,
      timezone: "IST",
      credential: "BFI",
      bio: "bio",
      standard: "improver",
      system: "SAYC",
      modes: ["online", "inperson"],
      scheduleFrom: new Date("2026-01-01"),
      scheduleTo: new Date("2027-01-01"),
    },
  });
  return user.id;
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("Message content filter", () => {
  it("blocks a message containing an email address and returns a redacted suggestion", async () => {
    const a = await signup("filter-a1@example.in", "Alice");
    const b = await signup("filter-b1@example.in", "Bob");

    const res = await request()
      .post("/messages")
      .set("Cookie", a.cookie)
      .send({ recipientId: b.userId, body: "email me at alice@gmail.com to chat more" });

    expect(res.status).toBe(422);
    expect(res.body.violations).toContain("a phone number or email address");
    expect(res.body.suggested).not.toContain("alice@gmail.com");
    expect(res.body.suggested).toContain("[contact info removed]");

    const messageCount = await prisma.message.count();
    expect(messageCount).toBe(0); // nothing was persisted
  });

  // Regression: reported live — no "@" and no ".com" anywhere, so the
  // canonical/obfuscated EMAIL_RE alone missed it entirely. A bare mention
  // of a known email provider now blocks on its own.
  it("blocks a bare email-provider mention with no @ or domain suffix", async () => {
    const a = await signup("filter-a1b@example.in", "Alice");
    const b = await signup("filter-b1b@example.in", "Bob");

    const res = await request()
      .post("/messages")
      .set("Cookie", a.cookie)
      .send({ recipientId: b.userId, body: "Hello please send me email at pbansal4u its on gmail" });

    expect(res.status).toBe(422);
    expect(res.body.violations).toContain("a phone number or email address");
    expect(res.body.suggested).not.toContain("pbansal4u");
    expect(res.body.suggested).not.toContain("gmail");
  });

  it("blocks a message containing a phone number", async () => {
    const a = await signup("filter-a2@example.in", "Alice");
    const b = await signup("filter-b2@example.in", "Bob");

    const res = await request()
      .post("/messages")
      .set("Cookie", a.cookie)
      .send({ recipientId: b.userId, body: "call me on 98765 43210 tonight" });

    expect(res.status).toBe(422);
    expect(res.body.violations).toContain("a phone number or email address");
  });

  it("blocks a message routing to WhatsApp", async () => {
    const a = await signup("filter-a3@example.in", "Alice");
    const b = await signup("filter-b3@example.in", "Bob");

    const res = await request()
      .post("/messages")
      .set("Cookie", a.cookie)
      .send({ recipientId: b.userId, body: "let's just talk on whatsapp instead" });

    expect(res.status).toBe(422);
    expect(res.body.violations).toContain(`a link or handle for contacting you outside ${BRAND_NAME}`);
  });

  it("blocks profanity and masks it in the suggestion", async () => {
    const a = await signup("filter-a4@example.in", "Alice");
    const b = await signup("filter-b4@example.in", "Bob");

    const res = await request()
      .post("/messages")
      .set("Cookie", a.cookie)
      .send({ recipientId: b.userId, body: "that was a shit class honestly" });

    expect(res.status).toBe(422);
    expect(res.body.violations).toContain("language that isn't allowed here");
    expect(res.body.suggested).not.toContain("shit");
  });

  it("sends successfully once the suggested (redacted) text is resubmitted", async () => {
    const a = await signup("filter-a5@example.in", "Alice");
    const b = await signup("filter-b5@example.in", "Bob");

    const blocked = await request()
      .post("/messages")
      .set("Cookie", a.cookie)
      .send({ recipientId: b.userId, body: "reach me at alice@gmail.com" });
    expect(blocked.status).toBe(422);

    const retry = await request()
      .post("/messages")
      .set("Cookie", a.cookie)
      .send({ recipientId: b.userId, body: blocked.body.suggested });
    expect(retry.status).toBe(201);

    const count = await prisma.message.count();
    expect(count).toBe(1);
  });

  it("allows ordinary bridge chat through untouched", async () => {
    const a = await signup("filter-a6@example.in", "Alice");
    const b = await signup("filter-b6@example.in", "Bob");

    const res = await request()
      .post("/messages")
      .set("Cookie", a.cookie)
      .send({ recipientId: b.userId, body: "Are you free Tuesdays at 7pm for a 2/1 game force session?" });
    expect(res.status).toBe(201);
  });
});

describe("POST /messages/propose-meeting", () => {
  it("sends a fixed-template meeting proposal for one of the instructor's real offline locations", async () => {
    const seeker = await signup("meet-a1@example.in", "Seeker");
    const instructorId = await makeInstructor("meet-instr1@example.in", ["Pune — Deccan Gymkhana"]);

    const res = await request()
      .post("/messages/propose-meeting")
      .set("Cookie", seeker.cookie)
      .send({ recipientId: instructorId, location: "Pune — Deccan Gymkhana", date: "2026-09-01", time: "18:00" });

    expect(res.status).toBe(201);
    expect(res.body.message.body).toContain("Pune — Deccan Gymkhana");
    expect(res.body.message.body).toContain("18:00");
  });

  it("rejects a location the recipient hasn't actually declared", async () => {
    const seeker = await signup("meet-a2@example.in", "Seeker");
    const instructorId = await makeInstructor("meet-instr2@example.in", ["Pune — Deccan Gymkhana"]);

    const res = await request()
      .post("/messages/propose-meeting")
      .set("Cookie", seeker.cookie)
      .send({ recipientId: instructorId, location: "Some made-up address", date: "2026-09-01", time: "18:00" });

    expect(res.status).toBe(400);
  });

  it("accepts a host's city as the location", async () => {
    const seeker = await signup("meet-a3@example.in", "Seeker");
    const hostId = await makeHost("meet-host1@example.in", "Mumbai");

    const res = await request()
      .post("/messages/propose-meeting")
      .set("Cookie", seeker.cookie)
      .send({ recipientId: hostId, location: "Mumbai", date: "2026-09-01", time: "10:30" });

    expect(res.status).toBe(201);
    expect(res.body.message.body).toContain("Mumbai");
  });

  it("404s for a recipient with no declared location at all", async () => {
    const seeker = await signup("meet-a4@example.in", "Seeker");
    const other = await signup("meet-b4@example.in", "OnlineOnly");

    const res = await request()
      .post("/messages/propose-meeting")
      .set("Cookie", seeker.cookie)
      .send({ recipientId: other.userId, location: "Anywhere", date: "2026-09-01", time: "10:30" });

    expect(res.status).toBe(404);
  });
});

describe("POST /messages/report + admin review queue", () => {
  it("files a report and it appears in the admin open queue", async () => {
    const a = await signup("report-a1@example.in", "Alice");
    const b = await signup("report-b1@example.in", "Bob");
    const admin = await signupAdmin();

    const filed = await request().post("/messages/report").set("Cookie", a.cookie).send({ reportedId: b.userId, reason: "Kept asking for my phone number" });
    expect(filed.status).toBe(201);

    const queue = await request().get("/admin/reports").set("Cookie", admin);
    expect(queue.status).toBe(200);
    expect(queue.body.reports).toHaveLength(1);
    expect(queue.body.reports[0].reason).toBe("Kept asking for my phone number");
    expect(queue.body.reports[0].status).toBe("open");
  });

  it("refuses to report yourself", async () => {
    const a = await signup("report-a2@example.in", "Alice");
    const res = await request().post("/messages/report").set("Cookie", a.cookie).send({ reportedId: a.userId, reason: "x" });
    expect(res.status).toBe(400);
  });

  it("requires authentication to file a report", async () => {
    const b = await signup("report-b3@example.in", "Bob");
    const res = await request().post("/messages/report").send({ reportedId: b.userId, reason: "x" });
    expect(res.status).toBe(401);
  });

  it("non-admins can't see the report queue", async () => {
    const a = await signup("report-a4@example.in", "Alice");
    const res = await request().get("/admin/reports").set("Cookie", a.cookie);
    expect(res.status).toBe(403);
  });

  it("an admin can resolve a report, after which it drops out of the open queue", async () => {
    const a = await signup("report-a5@example.in", "Alice");
    const b = await signup("report-b5@example.in", "Bob");
    const admin = await signupAdmin();

    const filed = await request().post("/messages/report").set("Cookie", a.cookie).send({ reportedId: b.userId, reason: "x" });
    const reportId = filed.body.report.id as string;

    const resolved = await request().post(`/admin/reports/${reportId}/resolve`).set("Cookie", admin).send({ status: "dismissed" });
    expect(resolved.status).toBe(200);
    expect(resolved.body.report.status).toBe("dismissed");

    const queue = await request().get("/admin/reports").set("Cookie", admin);
    expect(queue.body.reports).toHaveLength(0);
  });

  it("refuses to resolve an already-decided report", async () => {
    const a = await signup("report-a6@example.in", "Alice");
    const b = await signup("report-b6@example.in", "Bob");
    const admin = await signupAdmin();

    const filed = await request().post("/messages/report").set("Cookie", a.cookie).send({ reportedId: b.userId, reason: "x" });
    const reportId = filed.body.report.id as string;
    await request().post(`/admin/reports/${reportId}/resolve`).set("Cookie", admin).send({ status: "dismissed" });

    const second = await request().post(`/admin/reports/${reportId}/resolve`).set("Cookie", admin).send({ status: "reviewed" });
    expect(second.status).toBe(409);
  });
});

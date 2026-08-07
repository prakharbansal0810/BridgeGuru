import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { hashCredential } from "@/lib/server/identity/password";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

const validDraft = {
  city: "Mumbai",
  timezone: "IST",
  credential: "BFI 1,150 master points",
  bio: "Looking for one partner for the BFI Nationals.",
  standard: "competitive",
  system: "Precision, Italian carding",
  modes: ["inperson", "online"],
  scheduleFrom: "2026-08-01",
  scheduleTo: "2027-02-01",
  slots: [{ day: "Sat", start: 16, end: 18, cap: 1, enrolled: 0 }],
  rates: [{ region: "IN", fee: 600 }],
  evidence: "Club membership since 2015",
};

// /hosts/apply is gated by assertVerified (see lib/server/session.ts) —
// verify immediately so these tests exercise apply itself, not the gate
// (that's tests/verificationGate.test.ts's job).
async function signupHost(email: string) {
  const res = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: "Test Host",
    role: "host",
  });
  await verifyEmail(email);
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

/** Same pattern as marketplace.instructor.test.ts's signupAdmin — admin is never self-served. */
async function signupAdmin() {
  await prisma.user.create({
    data: {
      email: "admin-hosttest@example.in",
      displayName: "Admin",
      credentialHash: await hashCredential("adminpass1"),
      roles: { create: { role: "admin" } },
    },
  });
  const res = await request()
    .post("/auth/login")
    .send({ identifier: "admin-hosttest@example.in", password: "adminpass1" });
  return getSessionCookie(res);
}

beforeEach(async () => {
  await resetDb();
});

describe("host application lifecycle", () => {
  it("apply -> pending -> not listed publicly", async () => {
    const { cookie } = await signupHost("host1@example.in");

    const apply = await request().post("/hosts/apply").set("Cookie", cookie).send(validDraft);
    expect(apply.status).toBe(201);

    const status = await request().get("/hosts/me/status").set("Cookie", cookie);
    expect(status.body.status).toBe("pending");

    const listing = await request().get("/hosts");
    expect(listing.body.hosts).toEqual([]);
  });

  it("requires the host role — an instructor is refused with 403", async () => {
    const signup = await request().post("/auth/signup").send({
      email: "wrongrole@example.in",
      password: "password1",
      displayName: "Wrong Role",
      role: "instructor",
    });
    const cookie = getSessionCookie(signup);

    const res = await request().post("/hosts/apply").set("Cookie", cookie).send(validDraft);
    expect(res.status).toBe(403);
  });

  it("defaults country to IN when not specified", async () => {
    const { cookie, userId } = await signupHost("host2@example.in");
    await request().post("/hosts/apply").set("Cookie", cookie).send(validDraft);

    const application = await prisma.verificationApplication.findFirstOrThrow({ where: { applicantId: userId } });
    const draft = application.draftData as unknown as { country: string };
    expect(draft.country).toBe("IN");
  });

  it("approving carries a non-default country through to the public profile", async () => {
    const { cookie, userId } = await signupHost("host3@example.in");
    await request()
      .post("/hosts/apply")
      .set("Cookie", cookie)
      .send({ ...validDraft, country: "AU" });
    const adminCookie = await signupAdmin();
    const application = await prisma.verificationApplication.findFirstOrThrow({ where: { applicantId: userId } });
    await request().post(`/admin/verifications/${application.id}/approve`).set("Cookie", adminCookie);

    const detail = await request().get(`/hosts/${userId}`);
    expect(detail.body.host.country).toBe("AU");
  });

  it("approving carries accomplishments through to the public profile", async () => {
    const { cookie, userId } = await signupHost("host4@example.in");
    await request()
      .post("/hosts/apply")
      .set("Cookie", cookie)
      .send({ ...validDraft, accomplishments: ["Club champion 2022"] });
    const adminCookie = await signupAdmin();
    const application = await prisma.verificationApplication.findFirstOrThrow({ where: { applicantId: userId } });
    await request().post(`/admin/verifications/${application.id}/approve`).set("Cookie", adminCookie);

    const detail = await request().get(`/hosts/${userId}`);
    expect(detail.body.host.accomplishments).toEqual(["Club champion 2022"]);
  });

  it("404s for an unknown host userId", async () => {
    const res = await request().get("/hosts/00000000-0000-0000-0000-000000000000");
    expect(res.status).toBe(404);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { hashCredential } from "@/lib/server/identity/password";
import { signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

const sendEmail = vi.fn().mockResolvedValue(undefined);
const sendSms = vi.fn().mockResolvedValue(undefined);

vi.mock("@/lib/server/notify/emailProvider", () => ({
  getEmailProvider: () => ({ send: sendEmail }),
}));
vi.mock("@/lib/server/notify/smsProvider", () => ({
  getSmsProvider: () => ({ send: sendSms }),
}));

// Imported after the mocks above so the module under test picks up the
// mocked providers (vi.mock is hoisted, but the import itself still needs
// to come after for readability/clarity of intent).
const {
  notifyInstructorBookingConfirmed,
  notifyHostBookingConfirmed,
  notifyApplicationDecided,
  notifyAdminsNewReport,
} = await import("@/lib/server/notify/transactional");

async function signup(email: string, role: "learner" | "instructor" | "host" | "seeker" = "learner") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: `Test ${role}`, role });
  await verifyEmail(email);
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
  sendEmail.mockClear();
  sendSms.mockClear();
});

describe("notifyInstructorBookingConfirmed", () => {
  it("emails the learner with the instructor's name", async () => {
    const instructor = await signup("notify-instr1@example.in", "instructor");
    const learner = await signup("notify-learn1@example.in");

    sendEmail.mockClear(); // signup() above already triggered verification emails — clear those before asserting
    await notifyInstructorBookingConfirmed(learner.userId, instructor.userId);

    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [msg] = sendEmail.mock.calls[0];
    expect(msg.to).toBe("notify-learn1@example.in");
    expect(msg.text).toContain("Test instructor");
  });

  it("falls back to SMS when the learner has no email", async () => {
    const instructor = await signup("notify-instr2@example.in", "instructor");
    const phoneUser = await prisma.user.create({
      data: { phone: "+919876511111", displayName: "Phone Learner", credentialHash: await hashCredential("password1"), roles: { create: { role: "learner" } } },
    });

    sendEmail.mockClear();
    await notifyInstructorBookingConfirmed(phoneUser.id, instructor.userId);

    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendSms).toHaveBeenCalledTimes(1);
    expect(sendSms.mock.calls[0][0]).toBe("+919876511111");
  });

  it("no-ops for a recipient with neither email nor phone (a child account)", async () => {
    const instructor = await signup("notify-instr3@example.in", "instructor");
    const child = await prisma.user.create({
      data: { displayName: "Child", credentialHash: await hashCredential("123456"), username: "child001", roles: { create: { role: "learner" } } },
    });

    sendEmail.mockClear();
    await expect(notifyInstructorBookingConfirmed(child.id, instructor.userId)).resolves.toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendSms).not.toHaveBeenCalled();
  });

  it("never throws when delivery itself fails", async () => {
    const instructor = await signup("notify-instr4@example.in", "instructor");
    const learner = await signup("notify-learn4@example.in");

    sendEmail.mockRejectedValueOnce(new Error("gateway down"));
    await expect(notifyInstructorBookingConfirmed(learner.userId, instructor.userId)).resolves.toBeUndefined();
  });
});

describe("notifyHostBookingConfirmed", () => {
  it("emails the seeker with the host's name", async () => {
    const host = await signup("notify-host1@example.in", "host");
    const seeker = await signup("notify-seek1@example.in", "seeker");

    sendEmail.mockClear();
    await notifyHostBookingConfirmed(seeker.userId, host.userId);

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0].to).toBe("notify-seek1@example.in");
    expect(sendEmail.mock.calls[0][0].text).toContain("Test host");
  });
});

describe("notifyApplicationDecided", () => {
  it("emails an approved instructor applicant", async () => {
    const applicant = await signup("notify-app1@example.in", "instructor");
    sendEmail.mockClear();
    await notifyApplicationDecided(applicant.userId, "instructor", "approved");

    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [msg] = sendEmail.mock.calls[0];
    expect(msg.subject).toContain("approved");
    expect(msg.text).toContain("approved");
  });

  it("emails a rejected host applicant with the reason", async () => {
    const applicant = await signup("notify-app2@example.in", "host");
    sendEmail.mockClear();
    await notifyApplicationDecided(applicant.userId, "host", "rejected", "Evidence was insufficient");

    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [msg] = sendEmail.mock.calls[0];
    expect(msg.subject).toContain("rejected");
    expect(msg.text).toContain("Evidence was insufficient");
  });
});

describe("notifyAdminsNewReport", () => {
  it("emails every admin, not the reporter or reported user", async () => {
    const admin1 = await prisma.user.create({
      data: { email: "notify-admin1@example.in", displayName: "Admin One", credentialHash: await hashCredential("adminpass1"), roles: { create: { role: "admin" } } },
    });
    const admin2 = await prisma.user.create({
      data: { email: "notify-admin2@example.in", displayName: "Admin Two", credentialHash: await hashCredential("adminpass1"), roles: { create: { role: "admin" } } },
    });
    const reporter = await signup("notify-reporter1@example.in");
    const reported = await signup("notify-reported1@example.in");

    sendEmail.mockClear();
    await notifyAdminsNewReport(reporter.userId, reported.userId);

    expect(sendEmail).toHaveBeenCalledTimes(2);
    const recipients = sendEmail.mock.calls.map((c) => c[0].to).sort();
    expect(recipients).toEqual(["notify-admin1@example.in", "notify-admin2@example.in"].sort());
    expect(admin1.id).toBeTruthy();
    expect(admin2.id).toBeTruthy();
  });

  it("no-ops (no error) when there are no admins", async () => {
    const reporter = await signup("notify-reporter2@example.in");
    const reported = await signup("notify-reported2@example.in");

    sendEmail.mockClear();
    await expect(notifyAdminsNewReport(reporter.userId, reported.userId)).resolves.toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

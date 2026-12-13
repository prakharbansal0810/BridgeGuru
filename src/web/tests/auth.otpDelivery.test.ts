// Regression tests for how one-time codes (sign-in and password reset) reach
// people. Covers two problems that left users with no code at all:
//   1. A broken email or SMS service meant silence: the code was only ever
//      tried on one channel, with no fallback to the account's other contact.
//   2. Accounts were found only by an exact match, so an email typed in other
//      capitals, or a phone number typed without +91, quietly sent nothing.
//   3. The screen always said "if this has an account, a code is on its way",
//      even when no account matched or nothing could be sent. It now says
//      where the code went, or why it could not be sent.
// The email and SMS services are replaced with recorders that can be told to
// fail, so no real message is ever sent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "./helpers/testRequest";
import { prisma } from "@/lib/server/db";
import { loginIpLimiter, loginIdentifierLimiter } from "@/lib/server/rateLimit";
import { resetDb } from "./helpers/resetDb";

/** Every message the fake services were asked to send, and switches to make either one fail. */
const sent = vi.hoisted(() => ({
  emails: [] as { to: string; text: string }[],
  sms: [] as { to: string; text: string }[],
  emailDown: false,
  smsDown: false,
}));

vi.mock("@/lib/server/notify/emailProvider", () => ({
  getEmailProvider: () => ({
    send: async (msg: { to: string; text: string }) => {
      // Simulates SendGrid refusing, e.g. "Maximum credits exceeded".
      if (sent.emailDown) throw new Error("451 Authentication failed: Maximum credits exceeded");
      sent.emails.push({ to: msg.to, text: msg.text });
    },
  }),
}));

vi.mock("@/lib/server/notify/smsProvider", () => ({
  getSmsProvider: () => ({
    send: async (to: string, text: string) => {
      // Simulates Twilio refusing, e.g. a trial account texting an unverified number.
      if (sent.smsDown) throw new Error("21608 unverified number");
      sent.sms.push({ to, text });
    },
  }),
}));

const EMAIL = "Asha.Rao@example.in";
const PHONE = "+919876543210";

beforeEach(async () => {
  // Most tests here exercise texting, so switch texted codes on; the
  // "texts switched off" block below turns them off again.
  vi.stubEnv("AUTH_CODES_BY_SMS", "true");
  await resetDb();
  loginIpLimiter.resetKey("direct");
  sent.emails.length = 0;
  sent.sms.length = 0;
  sent.emailDown = false;
  sent.smsDown = false;
  // An account with both an email and a phone, so either channel can be used.
  await request().post("/auth/signup").send({ email: EMAIL, phone: PHONE, password: "originalpw1", displayName: "Asha", role: "learner" });
  sent.emails.length = 0; // forget the signup verification message
  sent.sms.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** The newest code of a kind, read from the database the way the user would read it from their inbox. */
async function latestCode(purpose: "login" | "password_reset") {
  const row = await prisma.authCode.findFirst({ where: { purpose }, orderBy: { createdAt: "desc" } });
  return row?.code as string;
}

/** Asks for a sign-in code as `identifier`; returns the raw reply. */
async function askForCode(identifier: string) {
  loginIdentifierLimiter.resetKey(identifier.trim().toLowerCase());
  return request().post("/auth/login/request-code").send({ identifier });
}

/** Asks for a sign-in code as `identifier`, expects it to be sent, and returns the code that was created. */
async function requestLoginCode(identifier: string) {
  const res = await askForCode(identifier);
  expect(res.status).toBe(200);
  return latestCode("login");
}

describe("one-time code delivery", () => {
  it("emails the code when the person typed their email", async () => {
    const code = await requestLoginCode(EMAIL);
    expect(sent.emails).toEqual([{ to: EMAIL, text: expect.stringContaining(code) }]);
    expect(sent.sms).toEqual([]);
  });

  it("texts the code when the person typed their phone number", async () => {
    const code = await requestLoginCode(PHONE);
    expect(sent.sms).toEqual([{ to: PHONE, text: expect.stringContaining(code) }]);
    expect(sent.emails).toEqual([]);
  });

  it("falls back to SMS when the email service is down", async () => {
    sent.emailDown = true;
    const code = await requestLoginCode(EMAIL);
    expect(sent.sms).toEqual([{ to: PHONE, text: expect.stringContaining(code) }]);
    const row = await prisma.authCode.findUnique({ where: { code } });
    expect(row?.channel).toBe("phone"); // records where the code really went
  });

  it("falls back to email when the SMS service is down", async () => {
    sent.smsDown = true;
    const code = await requestLoginCode(PHONE);
    expect(sent.emails).toEqual([{ to: EMAIL, text: expect.stringContaining(code) }]);
  });

  it("tells the person where the code went, masked", async () => {
    expect((await askForCode(EMAIL)).body).toEqual({ channel: "email", sentTo: "A•••@example.in", fellBack: false });
    expect((await askForCode(PHONE)).body).toEqual({ channel: "phone", sentTo: "+91 •••••• 3210", fellBack: false });
  });

  it("says when it had to use the other channel (e.g. a trial SMS account can't text this number)", async () => {
    sent.smsDown = true;
    const res = await askForCode(PHONE);
    expect(res.body).toEqual({ channel: "email", sentTo: "A•••@example.in", fellBack: true });
  });

  it("says so when both services are down, instead of pretending it sent a code", async () => {
    sent.emailDown = true;
    sent.smsDown = true;
    const res = await askForCode(EMAIL);
    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/couldn't send a code/);
    expect(sent.emails).toEqual([]);
    expect(sent.sms).toEqual([]);
    expect(await prisma.authCode.count()).toBe(0); // the unsendable code was thrown away
  });

  it("the fallback code signs the person in", async () => {
    sent.emailDown = true;
    const code = await requestLoginCode(EMAIL);
    const res = await request().post("/auth/login/verify-code").send({ identifier: EMAIL, code });
    expect(res.status).toBe(200);
  });

  it("password-reset codes fall back the same way", async () => {
    sent.emailDown = true;
    loginIdentifierLimiter.resetKey(EMAIL.toLowerCase());
    const res = await request().post("/auth/password/forgot").send({ identifier: EMAIL });
    expect(res.status).toBe(200);
    expect(res.body.fellBack).toBe(true);
    const code = await latestCode("password_reset");
    expect(sent.sms).toEqual([{ to: PHONE, text: expect.stringContaining(code) }]);
  });
});

describe("finding the account from what the person typed", () => {
  it.each([
    ["the email in different capitals", "asha.rao@EXAMPLE.in"],
    ["the email with stray spaces", "  Asha.Rao@example.in "],
    ["a 10-digit Indian mobile number", "9876543210"],
    ["the number with spaces", "98765 43210"],
    ["the number with a leading 0", "09876543210"],
    ["the number with 91 but no +", "919876543210"],
    ["the number with 0091", "00919876543210"],
    ["the number with + and dashes", "+91-98765-43210"],
  ])("sends a code for %s", async (_label, typed) => {
    const code = await requestLoginCode(typed);
    expect(code).toBeTruthy();
    const res = await request().post("/auth/login/verify-code").send({ identifier: typed, code });
    expect(res.status).toBe(200);
  });

  it("password login also accepts a phone number typed without +91", async () => {
    const res = await request().post("/auth/login").send({ identifier: "98765 43210", password: "originalpw1" });
    expect(res.status).toBe(200);
  });

  it("says plainly that no account uses an unknown number, and sends nothing", async () => {
    const res = await askForCode("9123456789");
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/No .* account uses that email or phone number/);
    expect(await prisma.authCode.count()).toBe(0);
    expect(sent.sms).toEqual([]);
  });
});

describe("while texted codes are switched off (the default)", () => {
  beforeEach(() => {
    // Default production setting: the Twilio trial can't reach most numbers.
    vi.stubEnv("AUTH_CODES_BY_SMS", "");
  });

  it("emails the code even when the person typed their phone number", async () => {
    const res = await askForCode(PHONE);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ channel: "email", sentTo: "A•••@example.in", fellBack: false });
    expect(sent.sms).toEqual([]);
    expect(sent.emails).toHaveLength(1);
  });

  it("never texts, and says so, when the email service is down", async () => {
    sent.emailDown = true;
    const res = await askForCode(EMAIL);
    expect(res.status).toBe(503);
    expect(sent.sms).toEqual([]);
  });

  it("tells a phone-only account to use its password", async () => {
    loginIpLimiter.resetKey("direct");
    await request().post("/auth/signup").send({ phone: "+919123400000", password: "phoneonly1", displayName: "Ravi", role: "learner" });
    sent.sms.length = 0;
    const res = await askForCode("9123400000");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/sent by email for now.*no email address.*password/);
    expect(sent.sms).toEqual([]);
    expect(await prisma.authCode.count()).toBe(0);
  });
});

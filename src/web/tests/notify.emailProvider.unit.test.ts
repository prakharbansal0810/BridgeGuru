// Tests which email service the app picks from its settings, and how it
// connects to it. The mail library is replaced with a recorder, so nothing is
// ever really sent: we only check the connection details and the sender.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Every mail-server connection the app opened, and every email it handed over. */
const mail = vi.hoisted(() => ({
  transports: [] as Record<string, unknown>[],
  sent: [] as Record<string, unknown>[],
}));

vi.mock("nodemailer", () => {
  const createTransport = (options: Record<string, unknown>) => {
    mail.transports.push(options);
    return { sendMail: async (message: Record<string, unknown>) => { mail.sent.push(message); } };
  };
  return { default: { createTransport }, createTransport };
});

import { getEmailProvider } from "@/lib/server/notify/emailProvider";

const SETTINGS = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SENDGRID_API_KEY", "SENDGRID_FROM_EMAIL"];
let saved: Record<string, string | undefined>;

beforeEach(() => {
  // Start every test with no email settings at all, then restore them afterwards.
  saved = Object.fromEntries(SETTINGS.map((k) => [k, process.env[k]]));
  for (const k of SETTINGS) delete process.env[k];
  mail.transports.length = 0;
  mail.sent.length = 0;
});

afterEach(() => {
  for (const k of SETTINGS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

/** Sends one test email through whichever service the app chose. */
async function sendOne() {
  await getEmailProvider().send({ to: "learner@example.in", subject: "Your code", text: "123456" });
}

describe("choosing the email service", () => {
  it("uses Gmail (or any mail server) when the SMTP settings are filled in", async () => {
    Object.assign(process.env, { SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "465", SMTP_USER: "club@gmail.com", SMTP_PASS: "abcdefghijklmnop", SMTP_FROM: "BridgeGuru <club@gmail.com>" });
    await sendOne();
    expect(mail.transports).toEqual([{ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: "club@gmail.com", pass: "abcdefghijklmnop" } }]);
    expect(mail.sent[0]).toMatchObject({ to: "learner@example.in", from: "BridgeGuru <club@gmail.com>", text: "123456" });
  });

  it("prefers the SMTP settings over SendGrid when both are present", async () => {
    Object.assign(process.env, { SMTP_HOST: "smtp.gmail.com", SMTP_USER: "club@gmail.com", SMTP_PASS: "pw", SENDGRID_API_KEY: "SG.key", SENDGRID_FROM_EMAIL: "old@gmail.com" });
    await sendOne();
    expect(mail.transports[0]).toMatchObject({ host: "smtp.gmail.com" });
  });

  it("accepts the app password with the spaces Google shows it with", async () => {
    Object.assign(process.env, { SMTP_HOST: "smtp.gmail.com", SMTP_USER: "club@gmail.com", SMTP_PASS: "abcd efgh ijkl mnop" });
    await sendOne();
    expect(mail.transports[0]).toMatchObject({ auth: { pass: "abcdefghijklmnop" } });
  });

  it("sends from the login address and uses port 587 when those aren't given", async () => {
    Object.assign(process.env, { SMTP_HOST: "smtp.example.com", SMTP_USER: "club@example.com", SMTP_PASS: "pw" });
    await sendOne();
    expect(mail.transports[0]).toMatchObject({ port: 587, secure: false });
    expect(mail.sent[0]).toMatchObject({ from: "club@example.com" });
  });

  it("falls back to SendGrid when SMTP isn't configured", async () => {
    Object.assign(process.env, { SENDGRID_API_KEY: "SG.key", SENDGRID_FROM_EMAIL: "old@gmail.com" });
    await sendOne();
    expect(mail.transports[0]).toMatchObject({ host: "smtp.sendgrid.net", auth: { user: "apikey", pass: "SG.key" } });
  });

  it("only logs (sends nothing) when no email service is configured", async () => {
    await sendOne();
    expect(mail.transports).toEqual([]);
    expect(mail.sent).toEqual([]);
  });
});

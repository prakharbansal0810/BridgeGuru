import { describe, expect, it } from "vitest";

// Regression test for a real incident: @prisma/client auto-loads the real
// src/web/.env.local as a side effect of `new PrismaClient()`, which happens
// before tests/setup.ts's own dotenv override gets a chance to run for any
// key that override doesn't explicitly list. That let a real SendGrid API
// key leak into a test run, which then made a genuine network call and
// hung for ~10 minutes on a connection timeout. .env.test now blanks these
// keys explicitly (not just omits them) — this test is what would have
// caught it immediately instead of after a very confusing debugging session.
describe("provider env isolation", () => {
  it("never has real email/SMS provider credentials during tests", () => {
    expect(process.env.SENDGRID_API_KEY).toBeFalsy();
    expect(process.env.SENDGRID_FROM_EMAIL).toBeFalsy();
    expect(process.env.TWILIO_ACCOUNT_SID).toBeFalsy();
    expect(process.env.TWILIO_AUTH_TOKEN).toBeFalsy();
    expect(process.env.TWILIO_FROM_NUMBER).toBeFalsy();
  });

  it("is pointed at the test database, never the dev one", () => {
    expect(process.env.DATABASE_URL).toContain("bridgeguru_test");
  });
});

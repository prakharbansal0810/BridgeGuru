import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { resetDb } from "./helpers/resetDb";

const app = createApp();

beforeEach(async () => {
  await resetDb();
});

async function extractTokenFor(email: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const row = await prisma.verificationToken.findFirstOrThrow({ where: { userId: user.id } });
  return row.token;
}

async function extractTokenForPhone(phone: string): Promise<string> {
  const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
  const row = await prisma.verificationToken.findFirstOrThrow({ where: { userId: user.id } });
  return row.token;
}

describe("GET /auth/verify", () => {
  it("issues a verification token at signup", async () => {
    await request(app).post("/auth/signup").send({
      email: "verifyme@example.in",
      password: "password1",
      displayName: "Verify Me",
      role: "learner",
    });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: "verifyme@example.in" } });
    expect(user.emailVerifiedAt).toBeNull();

    const tokenCount = await prisma.verificationToken.count({ where: { userId: user.id, channel: "email" } });
    expect(tokenCount).toBe(1);
  });

  it("marks the account verified on a valid token", async () => {
    await request(app).post("/auth/signup").send({
      email: "verify2@example.in",
      password: "password1",
      displayName: "Verify Two",
      role: "learner",
    });
    const token = await extractTokenFor("verify2@example.in");

    const res = await request(app).get("/auth/verify").query({ token });
    expect(res.status).toBe(200);
    expect(res.body.verified).toBe("email");

    const user = await prisma.user.findUniqueOrThrow({ where: { email: "verify2@example.in" } });
    expect(user.emailVerifiedAt).not.toBeNull();
  });

  it("rejects reusing an already-consumed token", async () => {
    await request(app).post("/auth/signup").send({
      email: "verify3@example.in",
      password: "password1",
      displayName: "Verify Three",
      role: "learner",
    });
    const token = await extractTokenFor("verify3@example.in");

    await request(app).get("/auth/verify").query({ token });
    const secondAttempt = await request(app).get("/auth/verify").query({ token });

    expect(secondAttempt.status).toBe(400);
    expect(secondAttempt.body.error).toMatch(/already been used/);
  });

  it("rejects an unknown token", async () => {
    const res = await request(app).get("/auth/verify").query({ token: "not-a-real-token" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Invalid verification code or link/);
  });

  it("rejects an expired token", async () => {
    await request(app).post("/auth/signup").send({
      email: "verify4@example.in",
      password: "password1",
      displayName: "Verify Four",
      role: "learner",
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "verify4@example.in" } });
    await prisma.verificationToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const token = await extractTokenFor("verify4@example.in");

    const res = await request(app).get("/auth/verify").query({ token });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/expired/);
  });

  it("issues a 6-digit numeric code (not a hex link-token) for phone signup", async () => {
    await request(app).post("/auth/signup").send({
      phone: "+919876500001",
      password: "password1",
      displayName: "Phone Verify",
      role: "learner",
    });

    const token = await extractTokenForPhone("+919876500001");
    expect(token).toMatch(/^\d{6}$/);
  });

  it("marks phoneVerifiedAt (not emailVerifiedAt) when a phone code is consumed", async () => {
    await request(app).post("/auth/signup").send({
      phone: "+919876500002",
      password: "password1",
      displayName: "Phone Verify Two",
      role: "learner",
    });
    const token = await extractTokenForPhone("+919876500002");

    const res = await request(app).get("/auth/verify").query({ token });
    expect(res.status).toBe(200);
    expect(res.body.verified).toBe("phone");

    const user = await prisma.user.findUniqueOrThrow({ where: { phone: "+919876500002" } });
    expect(user.phoneVerifiedAt).not.toBeNull();
    expect(user.emailVerifiedAt).toBeNull();
  });

  it("phone codes expire much sooner than email links (10 minutes, not 24 hours)", async () => {
    await request(app).post("/auth/signup").send({
      phone: "+919876500003",
      password: "password1",
      displayName: "Phone Verify Three",
      role: "learner",
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: "+919876500003" } });
    const row = await prisma.verificationToken.findFirstOrThrow({ where: { userId: user.id } });

    const minutesUntilExpiry = (row.expiresAt.getTime() - row.createdAt.getTime()) / 60000;
    expect(minutesUntilExpiry).toBeCloseTo(10, 0);
  });
});

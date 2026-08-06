import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";

const app = createApp();
let cookie: string;

beforeEach(async () => {
  await resetDb();
  const res = await request(app).post("/auth/signup").send({
    email: "sessionuser@example.in",
    password: "password1",
    displayName: "Session User",
    role: "learner",
  });
  cookie = getSessionCookie(res);
});

describe("GET /auth/me", () => {
  it("returns the signed-in user", async () => {
    const res = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("sessionuser@example.in");
    expect(res.body.user.children).toEqual([]);
    expect(res.body.user.guardian).toBeNull();
  });

  it("rejects a request with no session cookie", async () => {
    const res = await request(app).get("/auth/me");
    expect(res.status).toBe(401);
  });

  it("rejects a request with a garbage cookie value", async () => {
    const res = await request(app).get("/auth/me").set("Cookie", "bos_session=not-a-real-session-id");
    expect(res.status).toBe(401);
  });
});

describe("POST /auth/logout", () => {
  it("deletes the session row and subsequent /me returns 401", async () => {
    const before = await prisma.session.count();
    expect(before).toBe(1);

    const logoutRes = await request(app).post("/auth/logout").set("Cookie", cookie);
    expect(logoutRes.status).toBe(204);

    const after = await prisma.session.count();
    expect(after).toBe(0);

    const meRes = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(meRes.status).toBe(401);
  });
});

describe("session expiry", () => {
  it("rejects and reaps a session past its absolute expiresAt", async () => {
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

    const res = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(res.status).toBe(401);

    const remaining = await prisma.session.count();
    expect(remaining).toBe(0);
  });

  it("rejects and reaps a session idle past SESSION_IDLE_TIMEOUT_DAYS even if not absolutely expired", async () => {
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await prisma.session.updateMany({ data: { lastSeenAt: eightDaysAgo } });

    const res = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(res.status).toBe(401);

    const remaining = await prisma.session.count();
    expect(remaining).toBe(0);
  });

  it("keeps a session alive when neither absolute nor idle limit has passed", async () => {
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await prisma.session.updateMany({ data: { lastSeenAt: oneDayAgo } });

    const res = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(res.status).toBe(200);
  });
});

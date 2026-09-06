import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { resetDb } from "./helpers/resetDb";
import { prisma } from "@/lib/server/db";
import { hashCredential } from "@/lib/server/identity/password";

// The rate limiters are module-level singletons (lib/server/rateLimit.ts),
// so what actually resets the counters between tests is calling
// .resetKey() on each limiter, exposed via the same module. Stage B: the
// test harness's constructed NextRequest carries no x-forwarded-for header,
// so clientIp() (lib/server/rateLimit.ts) falls back to the single shared
// "direct" bucket key instead of a real per-socket loopback address —
// there's only one key to reset now, not the three loopback spellings
// supertest's real socket used to produce.
import {
  loginIdentifierLimiter,
  loginIpLimiter,
  signupIpLimiter,
  verifyIdentifierLimiter,
  verifyLimiter,
} from "@/lib/server/rateLimit";

beforeEach(async () => {
  await resetDb();
  loginIpLimiter.resetKey("direct");
  loginIdentifierLimiter.resetKey("ratelimit@example.in");
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
  verifyIdentifierLimiter.resetKey("codeguess@example.in");
});

describe("login rate limiting", () => {
  // Each attempt uses a *different* identifier on purpose: the per-IP limit
  // (40/min) is now looser than the per-identifier one (10/hour), so reusing a
  // single identifier would trip the identifier limiter first and this test
  // would no longer be exercising the IP bucket it names.
  it("allows 40 attempts per minute per IP, then 429s with a clear message", async () => {
    for (let i = 0; i < 40; i++) {
      const res = await request()
        .post("/auth/login")
        .send({ identifier: `ratelimit${i}@example.in`, password: "wrongpassword" });
      expect(res.status).toBe(404); // account doesn't exist, but that's not what we're testing here
    }

    const fortyFirst = await request()
      .post("/auth/login")
      .send({ identifier: "ratelimit40@example.in", password: "wrongpassword" });

    expect(fortyFirst.status).toBe(429);
    expect(fortyFirst.body.error).toMatch(/Too many attempts/);
    expect(fortyFirst.body.retryAfterSeconds).toBeGreaterThan(0);
  });

  // The security-carrying limit: unaffected by a pilot cohort sharing one NAT,
  // and tighter than the per-IP bucket above by design.
  it("allows 10 attempts per hour on one identifier, then 429s", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await request()
        .post("/auth/login")
        .send({ identifier: "ratelimit@example.in", password: "wrongpassword" });
      expect(res.status).toBe(404);
    }

    const eleventh = await request()
      .post("/auth/login")
      .send({ identifier: "ratelimit@example.in", password: "wrongpassword" });
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error).toMatch(/on this account/);
  });

  it("exempts seeded demo accounts from login throttling", async () => {
    await prisma.user.create({
      data: {
        email: "seeded-demo@demo.local",
        displayName: "Seeded Demo",
        isDemo: true,
        credentialHash: await hashCredential("demopass123"),
        roles: { create: { role: "learner" } },
      },
    });

    // Well past both limits (5/min per IP, 10/hour per identifier) with a
    // wrong password — every one is a plain 401, never a 429.
    for (let i = 0; i < 14; i++) {
      const res = await request()
        .post("/auth/login")
        .send({ identifier: "seeded-demo@demo.local", password: "wrongpassword" });
      expect(res.status).toBe(401);
    }

    const ok = await request()
      .post("/auth/login")
      .send({ identifier: "seeded-demo@demo.local", password: "demopass123" });
    expect(ok.status).toBe(200);
  });
});

describe("signup rate limiting", () => {
  it("allows 60 signups per hour per IP, then 429s", async () => {
    for (let i = 0; i < 60; i++) {
      const res = await request()
        .post("/auth/signup")
        .send({
          email: `bulk${i}@example.in`,
          password: "password1",
          displayName: `Bulk ${i}`,
          role: "learner",
        });
      expect(res.status).toBe(201);
    }

    const past = await request().post("/auth/signup").send({
      email: "bulk60@example.in",
      password: "password1",
      displayName: "Bulk 60",
      role: "learner",
    });

    expect(past.status).toBe(429);
  });
});

describe("verify rate limiting", () => {
  it("allows 60 attempts per 15 minutes per IP, then 429s", async () => {
    for (let i = 0; i < 60; i++) {
      const res = await request().get("/auth/verify").query({ token: "guess" + i });
      expect(res.status).toBe(400); // invalid token, but that's not what we're testing here
    }

    const sixtyFirst = await request().get("/auth/verify").query({ token: "guess60" });
    expect(sixtyFirst.status).toBe(429);
  });

  // The per-IP buckets above are sized for a shared NAT and so cannot be what
  // bounds guessing a 6-digit code for a known account — this per-identifier
  // limit is. Without it, /login/verify-code and /password/reset were guarded
  // only by an IP bucket, which a distributed attacker simply steps around.
  it("allows 10 code attempts per identifier on verify-code, then 429s", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await request()
        .post("/auth/login/verify-code")
        .send({ identifier: "codeguess@example.in", code: String(100000 + i) });
      expect(res.status).toBe(400); // invalid code — deliberately indistinguishable from "no such user"
    }

    const eleventh = await request()
      .post("/auth/login/verify-code")
      .send({ identifier: "codeguess@example.in", code: "999999" });
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error).toMatch(/on this account/);
  });
});

// RATE_LIMITS_DISABLED is the pilot kill switch (see docs/deploy/DEPLOY.md).
// It short-circuits RateLimiter.check() itself, so it covers every limiter in
// lib/server/rateLimit.ts at once rather than needing a per-limiter exemption.
describe("RATE_LIMITS_DISABLED (pilot kill switch)", () => {
  afterEach(() => {
    delete process.env.RATE_LIMITS_DISABLED;
  });

  it("lets login attempts past the per-IP limit when disabled", async () => {
    await prisma.user.create({
      data: {
        email: "burst@example.in",
        displayName: "Burst",
        credentialHash: await hashCredential("password1"),
      },
    });

    process.env.RATE_LIMITS_DISABLED = "true";
    // loginIpLimiter is 5/minute — well past it, and all must succeed.
    for (let i = 0; i < 12; i++) {
      const res = await request().post("/auth/login").send({ identifier: "burst@example.in", password: "password1" });
      expect(res.status).toBe(200);
    }
  });

  it("still throttles when unset", async () => {
    await prisma.user.create({
      data: {
        email: "throttled@example.in",
        displayName: "Throttled",
        credentialHash: await hashCredential("password1"),
      },
    });

    delete process.env.RATE_LIMITS_DISABLED;
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const res = await request().post("/auth/login").send({ identifier: "throttled@example.in", password: "password1" });
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
  });

  // Fails safe in the wrong direction on purpose: an unrecognised value must
  // not silently strip brute-force protection off a production deployment.
  it("ignores any value other than the exact string 'true'", async () => {
    await prisma.user.create({
      data: {
        email: "typo@example.in",
        displayName: "Typo",
        credentialHash: await hashCredential("password1"),
      },
    });

    process.env.RATE_LIMITS_DISABLED = "TRUE";
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const res = await request().post("/auth/login").send({ identifier: "typo@example.in", password: "password1" });
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { resetDb } from "./helpers/resetDb";

// A fresh app per test in this file specifically — the rate limiters are
// module-level singletons (src/middleware/rateLimit.ts), so reusing one app
// across tests here would let one test's attempts count toward another's
// budget. vitest gives each *file* an isolated module registry, but not
// each *test* — so re-importing isn't an option either; a fresh app object
// still shares the same imported limiter instances within one file. What
// actually resets the counters between tests is calling .resetKey() on each
// limiter, exposed via the same middleware module.
import { loginIdentifierLimiter, loginIpLimiter, signupIpLimiter, verifyLimiter } from "../src/middleware/rateLimit";

const app = createApp();

beforeEach(async () => {
  await resetDb();
  loginIpLimiter.resetKey("::ffff:127.0.0.1");
  loginIpLimiter.resetKey("127.0.0.1");
  loginIpLimiter.resetKey("::1");
  loginIdentifierLimiter.resetKey("ratelimit@example.in");
  signupIpLimiter.resetKey("::ffff:127.0.0.1");
  signupIpLimiter.resetKey("127.0.0.1");
  signupIpLimiter.resetKey("::1");
  verifyLimiter.resetKey("::ffff:127.0.0.1");
  verifyLimiter.resetKey("127.0.0.1");
  verifyLimiter.resetKey("::1");
});

describe("login rate limiting", () => {
  it("allows 5 attempts per minute per IP, then 429s with a clear message", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post("/auth/login")
        .send({ identifier: "ratelimit@example.in", password: "wrongpassword" });
      expect(res.status).toBe(404); // account doesn't exist, but that's not what we're testing here
    }

    const sixth = await request(app)
      .post("/auth/login")
      .send({ identifier: "ratelimit@example.in", password: "wrongpassword" });

    expect(sixth.status).toBe(429);
    expect(sixth.body.error).toMatch(/Too many attempts/);
    expect(sixth.body.retryAfterSeconds).toBeGreaterThan(0);
  });
});

describe("signup rate limiting", () => {
  it("allows 10 signups per hour per IP, then 429s", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await request(app)
        .post("/auth/signup")
        .send({
          email: `bulk${i}@example.in`,
          password: "password1",
          displayName: `Bulk ${i}`,
          role: "learner",
        });
      expect(res.status).toBe(201);
    }

    const eleventh = await request(app).post("/auth/signup").send({
      email: "bulk11@example.in",
      password: "password1",
      displayName: "Bulk 11",
      role: "learner",
    });

    expect(eleventh.status).toBe(429);
  });
});

describe("verify rate limiting", () => {
  it("allows 20 attempts per 15 minutes per IP, then 429s", async () => {
    for (let i = 0; i < 20; i++) {
      const res = await request(app).get("/auth/verify").query({ token: "guess" + i });
      expect(res.status).toBe(400); // invalid token, but that's not what we're testing here
    }

    const twentyFirst = await request(app).get("/auth/verify").query({ token: "guess20" });
    expect(twentyFirst.status).toBe(429);
  });
});

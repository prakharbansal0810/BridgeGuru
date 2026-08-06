import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
// Every route this file exercises sits behind loginIpLimiter (5/min) —
// several tests call more than 5 of them in a row, so reset its key between
// tests the same way auth.rateLimit.test.ts does for testing the limiter
// itself; here it's just so it doesn't interfere with unrelated tests.
import { loginIpLimiter } from "../src/middleware/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";

const app = createApp();

beforeEach(async () => {
  await resetDb();
  loginIpLimiter.resetKey("::ffff:127.0.0.1");
  loginIpLimiter.resetKey("127.0.0.1");
  loginIpLimiter.resetKey("::1");
  await request(app).post("/auth/signup").send({
    email: "otpuser@example.in",
    password: "originalpw1",
    displayName: "OTP User",
    role: "learner",
  });
});

/** The stub email provider logs the code to stdout — read it back from the DB instead, same as verification tests do. */
async function latestAuthCode(purpose: "login" | "password_reset") {
  const row = await prisma.authCode.findFirst({ where: { purpose }, orderBy: { createdAt: "desc" } });
  return row?.code as string;
}

describe("POST /auth/login/request-code + verify-code", () => {
  it("signs in with a valid code and no password", async () => {
    const reqRes = await request(app).post("/auth/login/request-code").send({ identifier: "otpuser@example.in" });
    expect(reqRes.status).toBe(204);

    const code = await latestAuthCode("login");
    const verifyRes = await request(app).post("/auth/login/verify-code").send({ identifier: "otpuser@example.in", code });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.user.email).toBe("otpuser@example.in");
    expect(getSessionCookie(verifyRes)).toMatch(/bos_session=/);
  });

  it("204s even for an unknown identifier (enumeration-safe)", async () => {
    const res = await request(app).post("/auth/login/request-code").send({ identifier: "nobody@example.in" });
    expect(res.status).toBe(204);
    expect(await prisma.authCode.count()).toBe(0); // nothing was even generated
  });

  it("rejects a wrong code", async () => {
    await request(app).post("/auth/login/request-code").send({ identifier: "otpuser@example.in" });
    const res = await request(app).post("/auth/login/verify-code").send({ identifier: "otpuser@example.in", code: "000000" });
    expect(res.status).toBe(400);
  });

  it("rejects reusing an already-consumed code", async () => {
    await request(app).post("/auth/login/request-code").send({ identifier: "otpuser@example.in" });
    const code = await latestAuthCode("login");
    await request(app).post("/auth/login/verify-code").send({ identifier: "otpuser@example.in", code });

    const second = await request(app).post("/auth/login/verify-code").send({ identifier: "otpuser@example.in", code });
    expect(second.status).toBe(400);
  });

  it("a login code cannot be used as a password-reset code", async () => {
    await request(app).post("/auth/login/request-code").send({ identifier: "otpuser@example.in" });
    const code = await latestAuthCode("login");
    const res = await request(app)
      .post("/auth/password/reset")
      .send({ identifier: "otpuser@example.in", code, newPassword: "newpassword1" });
    expect(res.status).toBe(400);
  });
});

describe("POST /auth/password/forgot + reset", () => {
  it("resets the password and the new one works", async () => {
    const reqRes = await request(app).post("/auth/password/forgot").send({ identifier: "otpuser@example.in" });
    expect(reqRes.status).toBe(204);

    const code = await latestAuthCode("password_reset");
    const resetRes = await request(app)
      .post("/auth/password/reset")
      .send({ identifier: "otpuser@example.in", code, newPassword: "brandnewpw1" });
    expect(resetRes.status).toBe(204);

    const oldLogin = await request(app).post("/auth/login").send({ identifier: "otpuser@example.in", password: "originalpw1" });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post("/auth/login").send({ identifier: "otpuser@example.in", password: "brandnewpw1" });
    expect(newLogin.status).toBe(200);
  });

  it("revokes existing sessions on reset", async () => {
    const loginRes = await request(app).post("/auth/login").send({ identifier: "otpuser@example.in", password: "originalpw1" });
    const cookie = getSessionCookie(loginRes);

    await request(app).post("/auth/password/forgot").send({ identifier: "otpuser@example.in" });
    const code = await latestAuthCode("password_reset");
    await request(app).post("/auth/password/reset").send({ identifier: "otpuser@example.in", code, newPassword: "brandnewpw1" });

    const meRes = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(meRes.status).toBe(401);
  });

  it("204s even for an unknown identifier (enumeration-safe)", async () => {
    const res = await request(app).post("/auth/password/forgot").send({ identifier: "nobody@example.in" });
    expect(res.status).toBe(204);
    expect(await prisma.authCode.count()).toBe(0);
  });

  it("rejects an expired-looking mismatched code", async () => {
    const res = await request(app)
      .post("/auth/password/reset")
      .send({ identifier: "otpuser@example.in", code: "999999", newPassword: "brandnewpw1" });
    expect(res.status).toBe(400);
  });
});

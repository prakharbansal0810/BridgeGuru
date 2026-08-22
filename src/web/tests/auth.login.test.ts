import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { resetDb } from "./helpers/resetDb";
import { BRAND_NAME } from "@/lib/brand";

beforeEach(async () => {
  await resetDb();
  await request().post("/auth/signup").send({
    email: "loginuser@example.in",
    password: "correctpw1",
    displayName: "Login User",
    role: "learner",
  });
});

describe("POST /auth/login", () => {
  it("logs in with correct credentials", async () => {
    const res = await request()
      .post("/auth/login")
      .send({ identifier: "loginuser@example.in", password: "correctpw1" });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("loginuser@example.in");
    expect(res.headers["set-cookie"]?.[0]).toMatch(/bos_session=/);
  });

  it("rejects a wrong password, naming it specifically", async () => {
    const res = await request()
      .post("/auth/login")
      .send({ identifier: "loginuser@example.in", password: "wrongpassword" });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Incorrect password");
  });

  it("rejects a nonexistent identifier with a distinct 404, naming it specifically", async () => {
    // No longer enumeration-safe — deliberately, on direct user request
    // (see service.ts login()'s comment for the full reasoning and the
    // rate-limiting mitigations that stay in place instead).
    const res = await request()
      .post("/auth/login")
      .send({ identifier: "nobody-here@example.in", password: "whatever1" });

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(new RegExp(`No ${BRAND_NAME} account found`));
  });

  it("rejects login for a suspended account", async () => {
    await prisma.user.update({
      where: { email: "loginuser@example.in" },
      data: { status: "suspended" },
    });

    const res = await request()
      .post("/auth/login")
      .send({ identifier: "loginuser@example.in", password: "correctpw1" });

    expect(res.status).toBe(403);
  });
});

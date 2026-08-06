import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { hashCredential } from "../src/modules/identity/password";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";

const app = createApp();

async function signupAdmin() {
  await prisma.user.create({
    data: {
      email: "region-admin@example.in",
      displayName: "Admin",
      credentialHash: await hashCredential("adminpass1"),
      roles: { create: { role: "admin" } },
    },
  });
  const res = await request(app).post("/auth/login").send({ identifier: "region-admin@example.in", password: "adminpass1" });
  return getSessionCookie(res);
}

beforeEach(async () => {
  await resetDb();
});

describe("admin region management", () => {
  it("creates a region with provider and seeker fees", async () => {
    const adminCookie = await signupAdmin();

    const res = await request(app)
      .post("/admin/regions")
      .set("Cookie", adminCookie)
      .send({ code: "nz", name: "New Zealand", sym: "NZ$", tz: 12, providerFee: 15, seekerFee: 8 });

    expect(res.status).toBe(201);
    expect(res.body.region.code).toBe("NZ"); // uppercased

    const fees = await prisma.fee.findMany({ where: { regionCode: "NZ" } });
    expect(fees).toHaveLength(2);
    expect(fees.find((f) => f.feeType === "provider")?.amount).toBe(15);
    expect(fees.find((f) => f.feeType === "seeker")?.amount).toBe(8);
  });

  it("refuses to create a region that already exists", async () => {
    const adminCookie = await signupAdmin();
    await prisma.region.create({ data: { code: "FR", name: "France", sym: "€", tz: 1 } });

    const res = await request(app)
      .post("/admin/regions")
      .set("Cookie", adminCookie)
      .send({ code: "FR", name: "France Dup", sym: "x", tz: 1, providerFee: 1, seekerFee: 1 });

    expect(res.status).toBe(409);
  });

  it("updates fees for an existing region", async () => {
    const adminCookie = await signupAdmin();
    await prisma.region.create({ data: { code: "DE", name: "Germany", sym: "€", tz: 1 } });
    await prisma.fee.create({ data: { regionCode: "DE", feeType: "provider", amount: 10 } });
    await prisma.fee.create({ data: { regionCode: "DE", feeType: "seeker", amount: 5 } });

    const res = await request(app)
      .patch("/admin/regions/DE/fees")
      .set("Cookie", adminCookie)
      .send({ providerFee: 20, seekerFee: 12 });

    expect(res.status).toBe(204);
    const fees = await prisma.fee.findMany({ where: { regionCode: "DE" } });
    expect(fees.find((f) => f.feeType === "provider")?.amount).toBe(20);
    expect(fees.find((f) => f.feeType === "seeker")?.amount).toBe(12);
  });

  it("404s updating fees for a region that doesn't exist", async () => {
    const adminCookie = await signupAdmin();
    const res = await request(app)
      .patch("/admin/regions/ZZ/fees")
      .set("Cookie", adminCookie)
      .send({ providerFee: 1, seekerFee: 1 });
    expect(res.status).toBe(404);
  });

  it("a non-admin cannot create regions", async () => {
    const signup = await request(app).post("/auth/signup").send({
      email: "notadmin@example.in",
      password: "password1",
      displayName: "Not Admin",
      role: "learner",
    });
    const cookie = getSessionCookie(signup);

    const res = await request(app)
      .post("/admin/regions")
      .set("Cookie", cookie)
      .send({ code: "XX", name: "X", sym: "x", tz: 0, providerFee: 1, seekerFee: 1 });
    expect(res.status).toBe(403);
  });
});

describe("GET /regions (public)", () => {
  it("lists regions with fees, no sign-in required", async () => {
    const adminCookie = await signupAdmin();
    await request(app)
      .post("/admin/regions")
      .set("Cookie", adminCookie)
      .send({ code: "SG", name: "Singapore", sym: "S$", tz: 8, providerFee: 13, seekerFee: 7 });

    const res = await request(app).get("/regions"); // no .set("Cookie", ...) at all
    expect(res.status).toBe(200);
    expect(res.body.regions).toHaveLength(1);
    expect(res.body.regions[0].code).toBe("SG");
    expect(res.body.regions[0].fees).toHaveLength(2);
  });
});

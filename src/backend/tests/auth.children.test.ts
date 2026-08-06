import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";

const app = createApp();
let cookie: string;
let guardianId: string;

beforeEach(async () => {
  await resetDb();
  const res = await request(app).post("/auth/signup").send({
    email: "guardian@example.in",
    password: "password1",
    displayName: "A Guardian",
    role: "learner",
  });
  cookie = getSessionCookie(res);
  guardianId = res.body.user.id;
});

describe("POST /auth/children", () => {
  it("creates a child account with a server-generated username and PIN", async () => {
    const res = await request(app).post("/auth/children").set("Cookie", cookie).send({ name: "Ananya" });

    expect(res.status).toBe(201);
    expect(res.body.child.username).toMatch(/^ananya\d{3}$/);
    expect(res.body.child.pin).toMatch(/^\d{6}$/);
    expect(res.body.child.name).toBe("Ananya");
  });

  it("requires authentication", async () => {
    const res = await request(app).post("/auth/children").send({ name: "Ananya" });
    expect(res.status).toBe(401);
  });

  it("writes a Guardianship row and both ConsentRecord rows", async () => {
    const res = await request(app).post("/auth/children").set("Cookie", cookie).send({ name: "Ananya" });
    const childId = res.body.child.id as string;

    const guardianship = await prisma.guardianship.findUnique({
      where: { childId },
      include: { consents: true },
    });

    expect(guardianship?.guardianId).toBe(guardianId);
    expect(guardianship?.relationship).toBe("Parent");
    expect(guardianship?.consents).toHaveLength(2);
    expect(guardianship?.consents.every((c) => c.granted)).toBe(true);
    expect(guardianship?.consents.map((c) => c.consentType).sort()).toEqual(["account", "data_processing"]);
  });

  it("lets the child log in with their generated username and PIN", async () => {
    const created = await request(app).post("/auth/children").set("Cookie", cookie).send({ name: "Ananya" });

    const loginRes = await request(app)
      .post("/auth/login")
      .send({ identifier: created.body.child.username, password: created.body.child.pin });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.displayName).toBe("Ananya");
    expect(loginRes.body.user.roles).toEqual(["learner"]);
  });

  it("shows up in the guardian's /me response, and the guardian shows up in the child's", async () => {
    const created = await request(app).post("/auth/children").set("Cookie", cookie).send({ name: "Ananya" });

    const guardianMe = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(guardianMe.body.user.children).toEqual([
      { id: created.body.child.id, name: "Ananya", username: created.body.child.username },
    ]);

    const childLogin = await request(app)
      .post("/auth/login")
      .send({ identifier: created.body.child.username, password: created.body.child.pin });
    const childCookie = getSessionCookie(childLogin);

    const childMe = await request(app).get("/auth/me").set("Cookie", childCookie);
    expect(childMe.body.user.guardian).toEqual({ id: guardianId, name: "A Guardian" });
  });
});

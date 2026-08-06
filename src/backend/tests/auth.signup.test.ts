import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { resetDb } from "./helpers/resetDb";

const app = createApp();

beforeEach(async () => {
  await resetDb();
});

describe("POST /auth/signup", () => {
  it("creates an adult account and issues a session cookie", async () => {
    const res = await request(app).post("/auth/signup").send({
      email: "signup1@example.in",
      password: "password1",
      displayName: "Signup One",
      role: "learner",
    });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe("signup1@example.in");
    expect(res.body.user.roles).toEqual(["learner"]);
    expect(res.body.user.emailVerified).toBe(false);
    expect(res.body.user.phoneVerified).toBe(false);
    expect(res.headers["set-cookie"]?.[0]).toMatch(/bos_session=/);
  });

  it("rejects a password under 8 characters", async () => {
    const res = await request(app).post("/auth/signup").send({
      email: "signup2@example.in",
      password: "short1",
      displayName: "Signup Two",
      role: "learner",
    });

    expect(res.status).toBe(400);
    expect(res.body.details.fieldErrors.password).toBeDefined();
  });

  it("rejects a duplicate email with 409", async () => {
    await request(app).post("/auth/signup").send({
      email: "signup3@example.in",
      password: "password1",
      displayName: "First",
      role: "learner",
    });

    const res = await request(app).post("/auth/signup").send({
      email: "signup3@example.in",
      password: "password2",
      displayName: "Second",
      role: "instructor",
    });

    expect(res.status).toBe(409);
  });

  it("rejects signup with neither email nor phone", async () => {
    const res = await request(app).post("/auth/signup").send({
      password: "password1",
      displayName: "No Contact",
      role: "learner",
    });

    expect(res.status).toBe(400);
  });

  it("rejects an invalid role (admin is never self-served)", async () => {
    const res = await request(app).post("/auth/signup").send({
      email: "signup4@example.in",
      password: "password1",
      displayName: "Wannabe Admin",
      role: "admin",
    });

    expect(res.status).toBe(400);
  });

  it("accepts a valid E.164 phone number", async () => {
    const res = await request(app).post("/auth/signup").send({
      phone: "+919876543210",
      password: "password1",
      displayName: "Phone Signup",
      role: "learner",
    });

    expect(res.status).toBe(201);
    expect(res.body.user.phone).toBe("+919876543210");
  });

  it("rejects a phone number not in E.164 format", async () => {
    const res = await request(app).post("/auth/signup").send({
      phone: "9876543210", // missing leading + and country code
      password: "password1",
      displayName: "Bad Phone",
      role: "learner",
    });

    expect(res.status).toBe(400);
    expect(res.body.details.fieldErrors.phone).toBeDefined();
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { QUIZ_QUESTIONS } from "@/lib/server/learnerQuiz/questions";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";

async function signup(email: string, role: "learner" | "instructor" = "learner") {
  const res = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: "Test User",
    role,
  });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

/** Every answer correct — the highest-scoring submission. */
function allCorrectAnswers(): Record<string, number> {
  return Object.fromEntries(QUIZ_QUESTIONS.map((q) => [q.id, q.correctIndex]));
}

/** Every answer wrong (shift by one, wrapping) — the lowest-scoring submission. */
function allWrongAnswers(): Record<string, number> {
  return Object.fromEntries(QUIZ_QUESTIONS.map((q) => [q.id, (q.correctIndex + 1) % q.options.length]));
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("GET /learner-quiz", () => {
  it("returns questions without the answer key", async () => {
    const { cookie } = await signup("quiz-a1@example.in");
    const res = await request().get("/learner-quiz").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.questions.length).toBe(QUIZ_QUESTIONS.length);
    for (const q of res.body.questions) {
      expect(q).not.toHaveProperty("correctIndex");
      expect(Array.isArray(q.options)).toBe(true);
    }
  });

  it("requires the learner role", async () => {
    const { cookie } = await signup("quiz-a2@example.in", "instructor");
    const res = await request().get("/learner-quiz").set("Cookie", cookie);
    expect(res.status).toBe(403);
  });

  it("requires authentication", async () => {
    const res = await request().get("/learner-quiz");
    expect(res.status).toBe(401);
  });
});

describe("POST /learner-quiz", () => {
  it("grades a perfect submission as competitive and records it on the account", async () => {
    const { cookie, userId } = await signup("quiz-b1@example.in");
    const res = await request().post("/learner-quiz").set("Cookie", cookie).send({ answers: allCorrectAnswers() });
    expect(res.status).toBe(200);
    expect(res.body.score).toBe(QUIZ_QUESTIONS.length);
    expect(res.body.level).toBe("competitive");

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.learnerLevel).toBe("competitive");
    expect(user.learnerLevelAssessedAt).not.toBeNull();
  });

  it("grades a fully-wrong submission as beginner", async () => {
    const { cookie } = await signup("quiz-b2@example.in");
    const res = await request().post("/learner-quiz").set("Cookie", cookie).send({ answers: allWrongAnswers() });
    expect(res.status).toBe(200);
    expect(res.body.score).toBe(0);
    expect(res.body.level).toBe("beginner");
  });

  it("grades a partial submission without erroring", async () => {
    const { cookie } = await signup("quiz-b3@example.in");
    const res = await request().post("/learner-quiz").set("Cookie", cookie).send({ answers: {} });
    expect(res.status).toBe(200);
    expect(res.body.score).toBe(0);
  });

  it("retaking overwrites the previous result", async () => {
    const { cookie, userId } = await signup("quiz-b4@example.in");
    await request().post("/learner-quiz").set("Cookie", cookie).send({ answers: allWrongAnswers() });
    await request().post("/learner-quiz").set("Cookie", cookie).send({ answers: allCorrectAnswers() });

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.learnerLevel).toBe("competitive");
  });

  it("requires the learner role", async () => {
    const { cookie } = await signup("quiz-b5@example.in", "instructor");
    const res = await request().post("/learner-quiz").set("Cookie", cookie).send({ answers: {} });
    expect(res.status).toBe(403);
  });
});

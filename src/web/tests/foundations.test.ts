import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";
import { REVIEWED_CONCEPTS, foundationQuizPassMark } from "@/lib/server/content/foundations";

async function signup(email: string, role: "learner" | "instructor") {
  const response = await request().post("/auth/signup").send({ email, password: "password1", displayName: email, role });
  return { cookie: getSessionCookie(response), userId: response.body.user.id as string };
}

beforeEach(async () => { await resetDb(); signupIpLimiter.resetKey("direct"); });

describe("reviewed foundations", () => {
  it("serves a two-module anonymous preview without exposing answer keys or instructor guidance", async () => {
    const response = await request().get("/foundations");
    expect(response.status).toBe(200);
    expect(response.body.concepts).toHaveLength(2);
    expect(response.body.access).toEqual({ preview: true, previewCount: 2, totalCount: REVIEWED_CONCEPTS.length });
    expect(response.body.concepts[0].versionId).toMatch(/-v1$/);
    expect(response.body.concepts[0]).not.toHaveProperty("instructorNote");
    expect(response.body.concepts[0].knowledgeCheck).not.toHaveProperty("correctIndex");
  });

  it("serves every reviewed foundation to any signed-in user", async () => {
    const instructor = await signup("foundation-instructor@example.in", "instructor");
    const response = await request().get("/foundations").set("Cookie", instructor.cookie);
    expect(response.status).toBe(200);
    expect(response.body.concepts).toHaveLength(REVIEWED_CONCEPTS.length);
    expect(response.body.access.preview).toBe(false);
  });

  it("checks anonymous answers without creating learner progress", async () => {
    const response = await request().post("/foundations").send({ conceptVersionId: "partnership-objective-v1", selectedIndex: 1 });
    expect(response.status).toBe(200);
    expect(response.body.correct).toBe(true);
    expect(response.body.progress).toBeNull();
    expect(await prisma.foundationProgress.count()).toBe(0);
  });

  it("persists completion against the exact reviewed version for learners", async () => {
    const learner = await signup("foundation-learner@example.in", "learner");
    const answer = await request().post("/foundations").set("Cookie", learner.cookie).send({ conceptVersionId: "auction-contract-v1", selectedIndex: 1 });
    expect(answer.body.correct).toBe(true);
    const refreshed = await request().get("/foundations").set("Cookie", learner.cookie);
    expect(refreshed.body.progress).toEqual([expect.objectContaining({ conceptVersionId: "auction-contract-v1" })]);
  });

  it("serves do-it interactions for first-session concepts, answer key stripped", async () => {
    const instructor = await signup("foundation-interactions@example.in", "instructor");
    const { concepts } = (await request().get("/foundations").set("Cookie", instructor.cookie)).body;
    const followSuit = concepts.find((c: { versionId: string }) => c.versionId === "tricks-following-v1");
    expect(followSuit.interaction.mode).toBe("trick_winner");
    expect(followSuit.interaction.trick).toHaveLength(4);
    expect(followSuit.interaction).not.toHaveProperty("correctIndex");
    expect(followSuit.interaction).not.toHaveProperty("explanation");
    const finesse = concepts.find((c: { versionId: string }) => c.versionId === "finesse-v1");
    expect(finesse.interaction.mode).toBe("play_card");
    expect(finesse.interaction.hand).toHaveLength(3);
    expect(finesse.interaction).not.toHaveProperty("correct");
    expect(finesse.interaction).not.toHaveProperty("legalWrong");
    expect(finesse.interaction).not.toHaveProperty("illegal");
  });

  it("grades a trick_winner pick by index and bounds it", async () => {
    const instructor = await signup("foundation-grading-tw@example.in", "instructor");
    // tricks-following: the ♥K (index 1) wins a no-trump heart trick
    const right = await request().post("/foundations").set("Cookie", instructor.cookie).send({ conceptVersionId: "tricks-following-v1", selectedIndex: 1 });
    expect(right.body.correct).toBe(true);
    const wrong = await request().post("/foundations").set("Cookie", instructor.cookie).send({ conceptVersionId: "tricks-following-v1", selectedIndex: 2 });
    expect(wrong.body.correct).toBe(false);
    const outOfRange = await request().post("/foundations").set("Cookie", instructor.cookie).send({ conceptVersionId: "tricks-following-v1", selectedIndex: 4 });
    expect(outOfRange.status).toBe(400);
  });

  it("grades a play_card check with three outcomes: taught, legal-but-wrong, illegal", async () => {
    const instructor = await signup("foundation-grading-pc@example.in", "instructor");
    // finesse hand is [♠A, ♠Q, ♠3]; the queen (index 1) is the finesse
    const taught = await request().post("/foundations").set("Cookie", instructor.cookie).send({ conceptVersionId: "finesse-v1", selectedIndex: 1 });
    expect(taught.body).toMatchObject({ correct: true, legal: true });
    const legalWrong = await request().post("/foundations").set("Cookie", instructor.cookie).send({ conceptVersionId: "finesse-v1", selectedIndex: 0 });
    expect(legalWrong.body).toMatchObject({ correct: false, legal: true });
    // trumps hand is [♠2, ♥A, ♦K], a club is led; playing a non-trump while void is legal, ♠2 (index 0) is taught
    const ruff = await request().post("/foundations").set("Cookie", instructor.cookie).send({ conceptVersionId: "trumps-v1", selectedIndex: 0 });
    expect(ruff.body).toMatchObject({ correct: true, legal: true });
    // opening-leads has no led card — any of the four diamonds is legal, the ♦Q (index 0) is taught
    const wrongLead = await request().post("/foundations").set("Cookie", instructor.cookie).send({ conceptVersionId: "opening-leads-v1", selectedIndex: 3 });
    expect(wrongLead.body).toMatchObject({ correct: false, legal: true });
    const outOfRange = await request().post("/foundations").set("Cookie", instructor.cookie).send({ conceptVersionId: "finesse-v1", selectedIndex: 3 });
    expect(outOfRange.status).toBe(400);
  });

  it("blocks anonymous grading outside the two-module preview", async () => {
    const check = await request().post("/foundations").send({ conceptVersionId: "tricks-following-v1", selectedIndex: 1 });
    expect(check.status).toBe(403);

    const concept = REVIEWED_CONCEPTS.find((item) => item.versionId === "tricks-following-v1")!;
    const quiz = await request().post("/foundations/quiz").send({
      conceptVersionId: concept.versionId,
      answers: concept.quiz!.map((question) => question.correctIndex),
    });
    expect(quiz.status).toBe(403);
  });
});

describe("foundation concept depth: snippets + quiz", () => {
  it("every concept has read-first snippets and a multi-question quiz, with valid answer keys", () => {
    for (const c of REVIEWED_CONCEPTS) {
      expect(c.snippets?.length, `${c.versionId} snippets`).toBeGreaterThanOrEqual(2);
      for (const s of c.snippets ?? []) {
        expect(s.heading.length).toBeGreaterThan(2);
        expect(s.body.length).toBeGreaterThan(120); // "meaty", not one-liners
      }
      expect(c.quiz?.length, `${c.versionId} quiz`).toBeGreaterThanOrEqual(3);
      for (const q of c.quiz ?? []) {
        expect(q.options.length).toBeGreaterThanOrEqual(2);
        expect(q.correctIndex, `${c.versionId}: "${q.question}"`).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThan(q.options.length);
        expect(q.explanation.length).toBeGreaterThan(10);
      }
    }
  });

  it("the correct answer isn't always in the same slot across a concept's quiz", () => {
    for (const c of REVIEWED_CONCEPTS) {
      const idxs = new Set((c.quiz ?? []).map((q) => q.correctIndex));
      if ((c.quiz?.length ?? 0) >= 3) expect(idxs.size, `${c.versionId} answer spread`).toBeGreaterThan(1);
    }
  });

  it("does not leak quiz answer keys in the public feed", async () => {
    const { concepts } = (await request().get("/foundations")).body;
    const withQuiz = concepts.find((x: { quiz?: unknown[] }) => x.quiz?.length);
    expect(withQuiz.quiz[0]).not.toHaveProperty("correctIndex");
    expect(withQuiz.quiz[0]).not.toHaveProperty("explanation");
    expect(withQuiz.snippets[0]).toHaveProperty("body"); // snippets are teaching text, sent whole
  });

  it("grades a quiz, passes on enough right, and records completion for a learner", async () => {
    const concept = REVIEWED_CONCEPTS.find((c) => (c.quiz?.length ?? 0) >= 3)!;
    const learner = await signup("foundation-quiz@example.in", "learner");

    // all correct → passed + progress
    const allRight = concept.quiz!.map((q) => q.correctIndex);
    const good = await request().post("/foundations/quiz").set("Cookie", learner.cookie)
      .send({ conceptVersionId: concept.versionId, answers: allRight });
    expect(good.status).toBe(200);
    expect(good.body.result.passed).toBe(true);
    expect(good.body.result.score).toBe(concept.quiz!.length);
    expect(good.body.result.passMark).toBe(foundationQuizPassMark(concept.quiz!.length));
    expect(good.body.progress.completedAt).not.toBeNull();

    // all wrong → not passed
    const allWrong = concept.quiz!.map((q) => (q.correctIndex === 0 ? 1 : 0));
    const bad = await request().post("/foundations/quiz")
      .send({ conceptVersionId: concept.versionId, answers: allWrong });
    expect(bad.body.result.passed).toBe(false);
    expect(bad.body.progress).toBeNull(); // anonymous

    // wrong number of answers → 400
    const short = await request().post("/foundations/quiz")
      .send({ conceptVersionId: concept.versionId, answers: [0] });
    expect(short.status).toBe(400);
  });
});

describe("private instructor concept annotations", () => {
  it("keeps different instructors' notes and overlays isolated over the same shared version", async () => {
    const first = await signup("annotation-first@example.in", "instructor");
    signupIpLimiter.resetKey("direct");
    const second = await signup("annotation-second@example.in", "instructor");
    const conceptVersionId = "auction-contract-v1";

    await request().put("/instructor-annotations").set("Cookie", first.cookie).send({ conceptVersionId, note: "Teach with a staircase analogy", overlays: [{ sceneId: "auction", type: "arrow", payload: { direction: "up" } }] });
    await request().put("/instructor-annotations").set("Cookie", second.cookie).send({ conceptVersionId, note: "Teach through target-trick arithmetic", overlays: [{ sceneId: "contract", type: "highlight", payload: { value: "six plus level" } }] });

    const firstView = await request().get("/instructor-annotations").set("Cookie", first.cookie);
    const secondView = await request().get("/instructor-annotations").set("Cookie", second.cookie);
    expect(firstView.body.annotations).toHaveLength(1);
    expect(secondView.body.annotations).toHaveLength(1);
    expect(firstView.body.annotations[0].note).toContain("staircase");
    expect(secondView.body.annotations[0].note).toContain("target-trick");
  });
});

// The concept→video pairing is the one thing here that can break silently:
// a wrong-but-plausible video plays under the wrong title and nothing errors.
// These assertions make that a CI failure instead.
describe("foundation videos", () => {
  const videoDir = path.resolve(__dirname, "../public/foundations");

  it("gives every concept a video whose file actually exists", () => {
    for (const concept of REVIEWED_CONCEPTS) {
      expect(concept.video, `${concept.id} has no video`).toBeTruthy();
      const file = path.join(videoDir, `${concept.video}.mp4`);
      expect(fs.existsSync(file), `${concept.id} → ${concept.video}.mp4 is missing`).toBe(true);
    }
  });

  it("pairs each concept with a distinct video", () => {
    const used = REVIEWED_CONCEPTS.map((c) => c.video);
    expect(new Set(used).size, "two concepts share one video").toBe(used.length);
  });

  // Guards the ordering that made the mapping correct in the first place. If
  // the arc is reordered without updating `video`, this fails loudly rather
  // than quietly showing chapter 7 under concept 9.
  it("keeps videos in arc order — concept N maps to chapter-N", () => {
    REVIEWED_CONCEPTS.forEach((concept, index) => {
      expect(concept.video, `${concept.id} is at position ${index + 1}`).toBe(
        `chapter-${String(index + 1).padStart(2, "0")}`
      );
    });
  });

  // The <video poster> attribute points at these; a missing one is a silent
  // 404 and a black box before playback rather than a visible error.
  it("has a poster frame for every video", () => {
    for (const concept of REVIEWED_CONCEPTS) {
      const poster = path.join(videoDir, `${concept.video}.jpg`);
      expect(fs.existsSync(poster), `${concept.id} → ${concept.video}.jpg is missing`).toBe(true);
    }
  });

  it("ships no video file that no concept references", () => {
    const onDisk = fs.readdirSync(videoDir).filter((f) => f.endsWith(".mp4")).map((f) => f.replace(/\.mp4$/, ""));
    const referenced = new Set(REVIEWED_CONCEPTS.map((c) => c.video));
    expect(onDisk.filter((f) => !referenced.has(f)), "orphaned video files").toEqual([]);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";

async function signup(email: string) {
  const response = await request().post("/auth/signup").send({ email, password: "password1", displayName: email, role: "instructor" });
  return getSessionCookie(response);
}

async function createAnimation(cookie: string, conceptVersionId = "auction-contract-v1", teachingAngle = "Teach the contract as a target-trick staircase") {
  return request().post("/animation-studio").set("Cookie", cookie).send({ conceptVersionId, teachingAngle });
}

beforeEach(async () => { await resetDb(); signupIpLimiter.resetKey("direct"); });

describe("instructor animation studio", () => {
  it("generates a short editable scene document grounded in one reviewed version", async () => {
    const cookie = await signup("animation-generate@example.in");
    const response = await createAnimation(cookie);
    expect(response.status).toBe(201);
    expect(response.body.conceptVersionId).toBe("auction-contract-v1");
    expect(response.body.revision.revisionNumber).toBe(1);
    expect(response.body.revision.document.schemaVersion).toBe(1);
    expect(response.body.revision.document.scenes).toHaveLength(5);
    expect(response.body.revision.document.scenes.some((scene: { type: string }) => scene.type === "auction")).toBe(true);
    expect(response.body.revision.document.teachingAngle).toContain("staircase");
  });

  it("falls back to the concept's own worked example, not an off-topic stock card scene, when there is no hand-authored visual", async () => {
    const cookie = await signup("animation-fallback@example.in");
    // trumps-v1 has no concept-specific visualScene case.
    const response = await createAnimation(cookie, "trumps-v1", "Deal a few ruffs at the table and ask 'can this player follow?' first");
    expect(response.status).toBe(201);
    const scenes = response.body.revision.document.scenes as { type: string; heading: string; body: string; items: string[] }[];
    expect(scenes).toHaveLength(5);
    // No scene should carry the old stock "Entries are resources" card scene.
    expect(scenes.some((s) => s.heading === "Entries are resources")).toBe(false);
    expect(scenes.every((s) => !s.items.includes("Established winner"))).toBe(true);
    // The visual slot is a prose scene drawn from the reviewed concept's example.
    expect(scenes[1].type).toBe("explain");
    expect(scenes[1].heading).toBe("A worked example");
    expect(scenes[1].body).toContain("ruff");
  });

  it("keeps different instructors' animation interpretations isolated over the same source", async () => {
    const first = await signup("animation-first@example.in");
    signupIpLimiter.resetKey("direct");
    const second = await signup("animation-second@example.in");
    const firstDraft = await createAnimation(first, "auction-contract-v1", "Use a staircase analogy");
    await createAnimation(second, "auction-contract-v1", "Use target-trick arithmetic");

    expect((await request().get(`/animation-studio/${firstDraft.body.id}`).set("Cookie", second)).status).toBe(404);
    const firstList = await request().get("/animation-studio").set("Cookie", first);
    const secondList = await request().get("/animation-studio").set("Cookie", second);
    expect(firstList.body.drafts).toHaveLength(1);
    expect(secondList.body.drafts).toHaveLength(1);
    expect(firstList.body.drafts[0].teachingAngle).toContain("staircase");
    expect(secondList.body.drafts[0].teachingAngle).toContain("arithmetic");
  });

  it("creates immutable revisions and requires a fresh readiness decision after an edit", async () => {
    const cookie = await signup("animation-revisions@example.in");
    const created = await createAnimation(cookie);
    const ready = await request().post(`/animation-studio/${created.body.id}/status`).set("Cookie", cookie).send({ status: "ready" });
    expect(ready.body.status).toBe("ready");
    const document = structuredClone(created.body.revision.document);
    document.scenes[1].annotation = "Pause here and ask for the learner's prediction.";
    const revised = await request().patch(`/animation-studio/${created.body.id}`).set("Cookie", cookie).send({ document, note: "Added my pause" });
    expect(revised.status).toBe(200);
    expect(revised.body.status).toBe("draft");
    expect(revised.body.revision.revisionNumber).toBe(2);
    expect(await prisma.animationRevision.count({ where: { animationDraftId: created.body.id } })).toBe(2);
  });

  it("allows only the owner's untampered ready revision to be attached to the matching lesson concept", async () => {
    const owner = await signup("animation-attach-owner@example.in");
    const lesson = await request().post("/instructor-lessons").set("Cookie", owner).send({ level: "beginner", objective: "Explain the auction contract and roles", durationMinutes: 30 });
    const conceptVersionId = lesson.body.revision.document.sections[0].conceptVersionId as string;
    const animation = await createAnimation(owner, conceptVersionId);
    await request().post(`/animation-studio/${animation.body.id}/status`).set("Cookie", owner).send({ status: "ready" });
    const attachment = { draftId: animation.body.id, revisionId: animation.body.revision.id, revisionNumber: 1, document: animation.body.revision.document };
    lesson.body.revision.document.sections[0].animation = attachment;
    expect((await request().patch(`/instructor-lessons/${lesson.body.id}`).set("Cookie", owner).send({ document: lesson.body.revision.document })).status).toBe(200);

    const tampered = structuredClone(lesson.body.revision.document);
    tampered.sections[0].animation.document.scenes[0].body = "Unreviewed replacement";
    expect((await request().patch(`/instructor-lessons/${lesson.body.id}`).set("Cookie", owner).send({ document: tampered })).status).toBe(400);

    signupIpLimiter.resetKey("direct");
    const other = await signup("animation-attach-other@example.in");
    const otherLesson = await request().post("/instructor-lessons").set("Cookie", other).send({ level: "beginner", objective: "Explain the auction contract and roles", durationMinutes: 30 });
    otherLesson.body.revision.document.sections[0].animation = attachment;
    expect((await request().patch(`/instructor-lessons/${otherLesson.body.id}`).set("Cookie", other).send({ document: otherLesson.body.revision.document })).status).toBe(400);
  });
});

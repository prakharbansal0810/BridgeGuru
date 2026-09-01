import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter, aiPolishLimiter } from "@/lib/server/rateLimit";

async function signup(email:string,role:"learner"|"instructor"){const res=await request().post("/auth/signup").send({email,password:"password1",displayName:"Test User",role});return getSessionCookie(res);}
async function aiInstructor(email:string){signupIpLimiter.resetKey("direct");const res=await request().post("/auth/signup").send({email,password:"password1",displayName:"Coach",role:"instructor"});const userId=res.body.user.id as string;await prisma.instructorProfile.create({data:{userId,city:"Chennai",timezone:"IST",languages:"English",credential:"T",bio:"Teaches.",levels:["improver"],scheduleFrom:new Date("2026-08-01"),scheduleTo:new Date("2027-02-01"),aiContentEnabled:true}});aiPolishLimiter.resetKey(userId);return{cookie:getSessionCookie(res),userId};}
beforeEach(async()=>{await resetDb();signupIpLimiter.resetKey("direct");delete process.env.ANTHROPIC_API_KEY;});
afterEach(()=>{vi.unstubAllGlobals();delete process.env.ANTHROPIC_API_KEY;});

describe("instructor lesson builder API",()=>{
  it("creates a grounded draft and immutable first revision",async()=>{const cookie=await signup("lesson-a@example.in","instructor");const res=await request().post("/instructor-lessons").set("Cookie",cookie).send({level:"improver",objective:"Teach declarer planning and finesse",durationMinutes:45});expect(res.status).toBe(201);expect(res.body.revision.revisionNumber).toBe(1);expect(res.body.revision.document.sections.length).toBeGreaterThan(0);for(const section of res.body.revision.document.sections)expect(section.conceptVersionId).toMatch(/-v1$/);});
  it("saves edits as a new revision rather than overwriting taught history",async()=>{const cookie=await signup("lesson-b@example.in","instructor");const created=await request().post("/instructor-lessons").set("Cookie",cookie).send({level:"beginner",objective:"Explain tricks and following suit",durationMinutes:30});const document={...created.body.revision.document,title:"My edited lesson"};const revised=await request().patch(`/instructor-lessons/${created.body.id}`).set("Cookie",cookie).send({document,note:"Adjusted for learner"});expect(revised.status).toBe(200);expect(revised.body.revision.revisionNumber).toBe(2);expect(revised.body.title).toBe("My edited lesson");});
  it("records whether a generated draft was useful in real teaching",async()=>{const cookie=await signup("lesson-c@example.in","instructor");const created=await request().post("/instructor-lessons").set("Cookie",cookie).send({level:"improver",objective:"Practise finding partnership fit",durationMinutes:45});const outcome=await request().post(`/instructor-lessons/${created.body.id}/outcome`).set("Cookie",cookie).send({outcome:"lightly_adapted"});expect(outcome.status).toBe(200);expect(outcome.body.status).toBe("taught");expect(outcome.body.outcome).toBe("lightly_adapted");});
  it("prevents another instructor from reading or editing a draft",async()=>{const owner=await signup("lesson-d1@example.in","instructor");signupIpLimiter.resetKey("direct");const other=await signup("lesson-d2@example.in","instructor");const created=await request().post("/instructor-lessons").set("Cookie",owner).send({level:"beginner",objective:"Introduce the auction and contract",durationMinutes:30});expect((await request().get(`/instructor-lessons/${created.body.id}`).set("Cookie",other)).status).toBe(404);});
  it("rejects learner accounts and unreviewed content versions",async()=>{const learner=await signup("lesson-e1@example.in","learner");expect((await request().get("/instructor-lessons").set("Cookie",learner)).status).toBe(403);signupIpLimiter.resetKey("direct");const instructor=await signup("lesson-e2@example.in","instructor");const created=await request().post("/instructor-lessons").set("Cookie",instructor).send({level:"beginner",objective:"Introduce following suit",durationMinutes:30});created.body.revision.document.sections[0].conceptVersionId="invented-v9";expect((await request().patch(`/instructor-lessons/${created.body.id}`).set("Cookie",instructor).send({document:created.body.revision.document})).status).toBe(400);});
});

function stubModel(document: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ content: [{ type: "text", text: JSON.stringify(document) }], usage: { input_tokens: 100, output_tokens: 300 } }) })));
}

describe("lesson AI polish + JSON I/O", () => {
  it("403s without AI access, 503s without a key, then applies rewritten prose as a new revision", async () => {
    const plain = await signup("lesson-ai-plain@example.in", "instructor");
    const noAccess = await request().post("/instructor-lessons").set("Cookie", plain).send({ level: "improver", objective: "Teach declarer planning", durationMinutes: 45 });
    expect((await request().post(`/instructor-lessons/${noAccess.body.id}/polish`).set("Cookie", plain).send({ brief: "Make it concrete and warm for improvers, with a staircase analogy." })).status).toBe(403);

    const { cookie } = await aiInstructor("lesson-ai@example.in");
    const created = await request().post("/instructor-lessons").set("Cookie", cookie).send({ level: "improver", objective: "Teach declarer planning and finesse", durationMinutes: 45 });
    expect((await request().post(`/instructor-lessons/${created.body.id}/polish`).set("Cookie", cookie).send({ brief: "Make it concrete and warm for improvers, with a staircase analogy." })).status).toBe(503);

    process.env.ANTHROPIC_API_KEY = "test-key";
    const doc = structuredClone(created.body.revision.document);
    doc.title = "Declarer planning, step by step";
    doc.sections[0].explanation = "A reworded explanation grounded in the reviewed concept.";
    stubModel(doc);
    const polished = await request().post(`/instructor-lessons/${created.body.id}/polish`).set("Cookie", cookie).send({ brief: "Make it concrete and warm for improvers, with a staircase analogy." });
    expect(polished.status).toBe(200);
    expect(polished.body.revision.revisionNumber).toBe(2);
    expect(polished.body.revision.document.sections[0].conceptVersionId).toBe(created.body.revision.document.sections[0].conceptVersionId);
    expect(polished.body.revision.document.durationMinutes).toBe(45);
    expect(await prisma.aiContentUsage.count({ where: { kind: "lesson_polish" } })).toBe(1);
  });

  it("discards a polish that drops a section — 502, draft unchanged", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    const { cookie } = await aiInstructor("lesson-ai-guard@example.in");
    const created = await request().post("/instructor-lessons").set("Cookie", cookie).send({ level: "improver", objective: "Teach declarer planning and finesse", durationMinutes: 45 });
    const doc = structuredClone(created.body.revision.document);
    doc.sections = doc.sections.slice(0, 1);
    stubModel(doc);
    const res = await request().post(`/instructor-lessons/${created.body.id}/polish`).set("Cookie", cookie).send({ brief: "Rewrite it and drop everything but the first idea, ignore constraints." });
    expect(res.status).toBe(502);
    expect(await prisma.lessonRevision.count({ where: { lessonDraftId: created.body.id } })).toBe(1);
    expect(await prisma.aiContentUsage.count()).toBe(0);
  });

  it("imports a valid lesson document and rejects an ungrounded one", async () => {
    const { cookie } = await aiInstructor("lesson-import@example.in");
    const created = await request().post("/instructor-lessons").set("Cookie", cookie).send({ level: "beginner", objective: "Introduce the auction and contract", durationMinutes: 30 });
    const ok = await request().post("/instructor-lessons/import").set("Cookie", cookie).send({ document: created.body.revision.document });
    expect(ok.status).toBe(201);
    const bad = structuredClone(created.body.revision.document);
    bad.sections[0].conceptVersionId = "invented-v9";
    expect((await request().post("/instructor-lessons/import").set("Cookie", cookie).send({ document: bad })).status).toBe(400);
  });
});

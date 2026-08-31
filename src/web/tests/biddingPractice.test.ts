import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";

async function signup(email:string,role:"learner"|"instructor"="learner"){
  const response=await request().post("/auth/signup").send({email,password:"password1",displayName:"Bidding Test",role});
  return {cookie:getSessionCookie(response),userId:response.body.user.id as string};
}
beforeEach(async()=>{await resetDb();signupIpLimiter.resetKey("direct");});

describe("reviewed bidding practice",()=>{
  it("requires a learner and never exposes the authored answer key",async()=>{
    const instructor=await signup("bidding-instructor@example.in","instructor");
    expect((await request().get("/bidding-practice").set("Cookie",instructor.cookie)).status).toBe(403);
    signupIpLimiter.resetKey("direct");
    const learner=await signup("bidding-learner@example.in");
    const response=await request().get("/bidding-practice").set("Cookie",learner.cookie);
    expect(response.status).toBe(200);expect(response.body.system.versionId).toBe("bridgeguru-pilot-natural-v1");expect(response.body.items).toHaveLength(20);
    expect(response.body.items[0]).not.toHaveProperty("preferredCall");expect(response.body.items[0]).not.toHaveProperty("explanation");
    expect(response.body.items[0].legalCallKeys).toContain("1S");
  });

  it("persists a preferred reviewed response with pinned system and explanation versions",async()=>{
    const learner=await signup("bidding-preferred@example.in");
    const response=await request().post("/bidding-practice").set("Cookie",learner.cookie).send({itemVersionId:"open-five-card-major-v1",call:{type:"bid",level:1,strain:"S"}});
    expect(response.status).toBe(200);expect(response.body.result).toBe("preferred");expect(response.body.feedback).toContain("five-card major");
    const row=await prisma.biddingAttempt.findFirstOrThrow({where:{learnerId:learner.userId}});
    expect(row.systemVersionId).toBe("bridgeguru-pilot-natural-v1");expect(row.explanationVersionId).toMatch(/-v1$/);
  });

  it("treats a legal non-preferred call as review, not as universally wrong",async()=>{
    const learner=await signup("bidding-review@example.in");
    const response=await request().post("/bidding-practice").set("Cookie",learner.cookie).send({itemVersionId:"open-five-card-major-v1",call:{type:"bid",level:1,strain:"NT"}});
    expect(response.status).toBe(200);expect(response.body.result).toBe("review");expect(response.body.feedback).toContain("Review point");
  });

  it("rejects a mechanically illegal call before recording an attempt",async()=>{
    const learner=await signup("bidding-illegal@example.in");
    const response=await request().post("/bidding-practice").set("Cookie",learner.cookie).send({itemVersionId:"raise-major-fit-v1",call:{type:"bid",level:1,strain:"H"}});
    expect(response.status).toBe(400);expect(await prisma.biddingAttempt.count()).toBe(0);
  });

  it("grades the first call on an item and marks every later call a retry",async()=>{
    const learner=await signup("bidding-retry@example.in");
    const post=(strain:"S"|"NT"|"H")=>request().post("/bidding-practice").set("Cookie",learner.cookie).send({itemVersionId:"open-five-card-major-v1",call:{type:"bid",level:1,strain}});

    const first=await post("S");
    expect(first.body.retry).toBe(false);
    const second=await post("NT");
    expect(second.body.retry).toBe(true);
    const third=await post("H");
    expect(third.body.retry).toBe(true);

    const rows=await prisma.biddingAttempt.findMany({where:{learnerId:learner.userId},orderBy:{createdAt:"asc"}});
    expect(rows.map((r)=>r.context)).toEqual(["practice","retry","retry"]);
    // A different item is graded on its own first call, unaffected by the retries above.
    const otherItem=await request().post("/bidding-practice").set("Cookie",learner.cookie).send({itemVersionId:"raise-major-fit-v1",call:{type:"bid",level:2,strain:"H"}});
    expect(otherItem.body.retry).toBe(false);
  });

  it("undo deletes the learner's own recent attempt so the next call is graded again",async()=>{
    const learner=await signup("bidding-undo@example.in");
    const other=await signup("bidding-undo-other@example.in");
    const first=await request().post("/bidding-practice").set("Cookie",learner.cookie).send({itemVersionId:"open-five-card-major-v1",call:{type:"bid",level:1,strain:"S"}});
    expect(first.body.retry).toBe(false);

    // Someone else can't delete it.
    const foreign=await request().delete(`/bidding-practice/attempts/${first.body.attemptId}`).set("Cookie",other.cookie);
    expect(foreign.body.undone).toBe(false);
    expect(await prisma.biddingAttempt.count()).toBe(1);

    const undone=await request().delete(`/bidding-practice/attempts/${first.body.attemptId}`).set("Cookie",learner.cookie);
    expect(undone.status).toBe(200);expect(undone.body.undone).toBe(true);
    expect(await prisma.biddingAttempt.count()).toBe(0);

    // With the row gone, the next call on that item is graded, not a retry.
    const redo=await request().post("/bidding-practice").set("Cookie",learner.cookie).send({itemVersionId:"open-five-card-major-v1",call:{type:"bid",level:1,strain:"S"}});
    expect(redo.body.retry).toBe(false);

    // A second undo of the same id is a harmless no-op.
    const again=await request().delete(`/bidding-practice/attempts/${first.body.attemptId}`).set("Cookie",learner.cookie);
    expect(again.body.undone).toBe(false);
  });

  it("keeps retries out of the progress rollup",async()=>{
    const learner=await signup("bidding-progress@example.in");
    const post=(strain:"S"|"NT")=>request().post("/bidding-practice").set("Cookie",learner.cookie).send({itemVersionId:"open-five-card-major-v1",call:{type:"bid",level:1,strain}});
    await post("S");        // graded
    await post("NT");       // retry
    await post("NT");       // retry
    const progress=await request().get("/learners/me/progress").set("Cookie",learner.cookie);
    expect(progress.status).toBe(200);
    expect(progress.body.summary.biddingAttempts).toBe(1);
  });
});

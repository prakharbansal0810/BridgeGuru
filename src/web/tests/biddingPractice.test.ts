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
});

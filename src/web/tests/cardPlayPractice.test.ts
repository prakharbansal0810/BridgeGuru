import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { request } from "./helpers/testRequest";

async function signup(email:string,role:"learner"|"instructor"){
  const response=await request().post("/auth/signup").send({email,password:"password1",displayName:email.split("@")[0],role});
  return{cookie:getSessionCookie(response),userId:response.body.user.id as string};
}

async function setupAssignment(objective="Finesse and honour placement"){
  const instructor=await signup("practice-instructor@example.in","instructor");
  const learner=await signup("practice-learner@example.in","learner");
  await prisma.instructorProfile.create({data:{userId:instructor.userId,city:"Chennai",timezone:"IST",languages:"English",credential:"Test instructor",bio:"Teaches declarer play.",levels:["improver"],scheduleFrom:new Date("2026-08-01"),scheduleTo:new Date("2027-02-01"),slots:[{day:"Mon",start:18,end:19,fmt:"1to1",cap:1,enrolled:1}],rates:[{region:"IN",one:1000,grp:0}]}});
  const booking=await prisma.booking.create({data:{learnerId:learner.userId,instructorId:instructor.userId,slotIndices:[0],format:"1to1",perWeek:1,termMonths:1,totalSessions:4,paymentMethod:"Test",region:"IN",startDate:new Date("2026-08-24"),status:"active"}});
  const lesson=await request().post("/instructor-lessons").set("Cookie",instructor.cookie).send({level:"improver",objective,durationMinutes:30});
  if(objective.includes("Finesse"))expect(lesson.body.revision.document.practice).toEqual(expect.arrayContaining([expect.objectContaining({dealVersionId:"finesse-basic-v1",conceptVersionId:"finesse-v1"})]));
  const assigned=await request().post(`/instructor-lessons/${lesson.body.id}/assign`).set("Cookie",instructor.cookie).send({bookingId:booking.id,slotIndex:0,occurrenceDate:"2026-08-24"});
  return{instructor,learner,lesson,assigned,booking};
}

beforeEach(async()=>{await resetDb();signupIpLimiter.resetKey("direct");});

describe("instructor-assigned card-play practice",()=>{
  it("pins a reviewed deal to a lesson assignment and scopes it to that learner",async()=>{
    const{instructor,learner,assigned}=await setupAssignment();
    expect(assigned.status).toBe(201);
    expect(assigned.body.practiceAssignments.length).toBeGreaterThanOrEqual(1);
    const practiceId=assigned.body.practiceAssignments.find((item:{dealVersionId:string})=>item.dealVersionId==="finesse-basic-v1").id as string;
    const learnerList=await request().get("/learners/me/lessons").set("Cookie",learner.cookie);
    expect(learnerList.body.assignments[0].practiceAssignments).toEqual(expect.arrayContaining([expect.objectContaining({id:practiceId,status:"assigned",dealVersionId:"finesse-basic-v1"})]));
    expect((await request().get(`/practice-assignments/${practiceId}`).set("Cookie",instructor.cookie)).status).toBe(403);
    signupIpLimiter.resetKey("direct");
    const outsider=await signup("practice-outsider@example.in","learner");
    expect((await request().get(`/practice-assignments/${practiceId}`).set("Cookie",outsider.cookie)).status).toBe(404);
  });

  it("plays the assigned deal through the shared legal engine and records decision evidence",async()=>{
    const{instructor,learner,assigned}=await setupAssignment();
    const practiceId=assigned.body.practiceAssignments.find((item:{dealVersionId:string})=>item.dealVersionId==="finesse-basic-v1").id as string;
    let state=(await request().post(`/practice-assignments/${practiceId}`).set("Cookie",learner.cookie)).body;
    expect(state.status).toBe("in_progress");
    expect(state.hands.E).toBeUndefined();
    let learnerDecisions=0;
    while(state.status==="in_progress"){
      expect(["N","S"]).toContain(state.turn);
      const legal=new Set(state.legalCardKeys as string[]);
      const card=(state.hands[state.turn] as Array<{suit:string;rank:number}>).find(item=>legal.has(`${item.suit}${item.rank}`));
      expect(card).toBeTruthy();
      const response=await request().post(`/practice-assignments/${practiceId}/play`).set("Cookie",learner.cookie).send({hand:state.turn==="N"?"dummy":"declarer",card});
      expect(response.status).toBe(200);
      state=response.body;
      learnerDecisions+=1;
      expect(learnerDecisions).toBeLessThanOrEqual(26);
    }
    expect(state.status).toBe("completed");
    expect(state.tricks).toHaveLength(13);
    expect(state.hands.E).toHaveLength(13);
    expect(["correct","incorrect","not_reached"]).toContain(state.decisionPointStatus);
    const instructorList=await request().get("/instructor-lessons/assignments").set("Cookie",instructor.cookie);
    expect(instructorList.body.assignments[0]).toMatchObject({practiceAssigned:assigned.body.practiceAssignments.length,practiceCompleted:1});
    const progress=await request().get("/learners/me/progress").set("Cookie",learner.cookie);
    const finesse=progress.body.concepts.find((concept:{versionId:string})=>concept.versionId==="finesse-v1");
    expect(finesse.evidence.practiceAttempts).toBe(1);
    expect(finesse.status).toBe(state.decisionPointStatus==="correct"?"demonstrated":"needs_review");
  });

  it("does not replace the pinned lesson revision after its practice has started",async()=>{
    const{instructor,learner,lesson,assigned,booking}=await setupAssignment();
    const practiceId=assigned.body.practiceAssignments.find((item:{dealVersionId:string})=>item.dealVersionId==="finesse-basic-v1").id as string;
    expect((await request().post(`/practice-assignments/${practiceId}`).set("Cookie",learner.cookie)).status).toBe(200);
    const changed={...lesson.body.revision.document,title:"A later interpretation of the finesse"};
    expect((await request().patch(`/instructor-lessons/${lesson.body.id}`).set("Cookie",instructor.cookie).send({document:changed,note:"Later revision"})).status).toBe(200);
    const replacement=await request().post(`/instructor-lessons/${lesson.body.id}/assign`).set("Cookie",instructor.cookie).send({bookingId:booking.id,slotIndex:0,occurrenceDate:"2026-08-24"});
    expect(replacement.status).toBe(409);
  });

  it("presents guided defence as two learner-controlled seats and exposes dummy after the lead",async()=>{
    const{learner,assigned}=await setupAssignment("Elementary defence signals");
    const practice=assigned.body.practiceAssignments.find((item:{dealVersionId:string})=>item.dealVersionId==="defensive-signal-basic-v1");
    expect(practice).toBeTruthy();
    let state=(await request().post(`/practice-assignments/${practice.id}`).set("Cookie",learner.cookie)).body;
    expect(state).toMatchObject({perspective:"guided_defence",contract:"3NT by East",turn:"S"});
    expect(state.exposedDummy).toBeUndefined();
    state=(await request().post(`/practice-assignments/${practice.id}/play`).set("Cookie",learner.cookie).send({seat:"S",card:{suit:"S",rank:14}})).body;
    expect(state.turn).toBe("N");expect(state.exposedDummy.seat).toBe("W");expect(state.exposedDummy.cards).toHaveLength(12);
    state=(await request().post(`/practice-assignments/${practice.id}/play`).set("Cookie",learner.cookie).send({seat:"N",card:{suit:"S",rank:9}})).body;
    expect(state.decisionPointStatus).toBe("correct");
  });
});

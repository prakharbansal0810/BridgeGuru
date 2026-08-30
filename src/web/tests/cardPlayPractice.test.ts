import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter } from "@/lib/server/rateLimit";
import { getPracticeDealAnalysis } from "@/lib/server/practice/cardPlayPractice";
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

async function completePractice(practiceId:string,learnerCookie:string){
  let state=(await request().post(`/practice-assignments/${practiceId}`).set("Cookie",learnerCookie)).body;
  while(state.status==="in_progress"){
    const legal=new Set(state.legalCardKeys as string[]);
    const card=(state.hands[state.turn] as Array<{suit:string;rank:number}>).find(item=>legal.has(`${item.suit}${item.rank}`));
    expect(card).toBeTruthy();
    state=(await request().post(`/practice-assignments/${practiceId}/play`).set("Cookie",learnerCookie).send({seat:state.turn,card})).body;
  }
  return state;
}

beforeEach(async()=>{await resetDb();signupIpLimiter.resetKey("direct");});

describe("instructor-assigned card-play practice",()=>{
  it("gates an integrated deal behind its reviewed auction and preserves the lesson-scoped attempt",async()=>{
    const{instructor,learner,lesson,booking}=await setupAssignment("Declarer planning before the first card");
    const document=lesson.body.revision.document;
    document.practice=document.practice.map((item:{dealVersionId:string})=>item.dealVersionId==="declarer-plan-winners-v1"?{...item,title:"Accept game, then make the plan",journeyVersionId:"accept-game-and-plan-v1",biddingItemVersionId:"balanced-rebid-game-v1"}:item);
    await request().patch(`/instructor-lessons/${lesson.body.id}`).set("Cookie",instructor.cookie).send({document});
    const assigned=await request().post(`/instructor-lessons/${lesson.body.id}/assign`).set("Cookie",instructor.cookie).send({bookingId:booking.id,slotIndex:0,occurrenceDate:"2026-08-24"});
    const practice=assigned.body.practiceAssignments.find((item:{dealVersionId:string})=>item.dealVersionId==="declarer-plan-winners-v1");
    expect(practice).toMatchObject({journeyVersionId:"accept-game-and-plan-v1",biddingItemVersionId:"balanced-rebid-game-v1",biddingStatus:"pending"});
    const before=await request().get(`/practice-assignments/${practice.id}`).set("Cookie",learner.cookie);
    expect(before.body.journey).toMatchObject({stage:"bidding",versionId:"accept-game-and-plan-v1",item:{versionId:"balanced-rebid-game-v1"}});
    expect(before.body.journey.item).not.toHaveProperty("preferredCall");
    expect((await request().post(`/practice-assignments/${practice.id}`).set("Cookie",learner.cookie)).status).toBe(409);

    const bid=await request().post(`/practice-assignments/${practice.id}/bid`).set("Cookie",learner.cookie).send({call:{type:"bid",level:3,strain:"NT"}});
    expect(bid.status).toBe(200);
    expect(bid.body.journey).toMatchObject({stage:"card_play",evaluation:{result:"preferred",selectedContractLabel:"3NT by S",reviewedContractLabel:"3NT by S",contractsMatch:true}});
    const attempt=await prisma.biddingAttempt.findUniqueOrThrow({where:{practiceAssignmentId:practice.id}});
    expect(attempt).toMatchObject({learnerId:learner.userId,itemVersionId:"balanced-rebid-game-v1",context:"lesson"});
    const started=await request().post(`/practice-assignments/${practice.id}`).set("Cookie",learner.cookie);
    expect(started.body).toMatchObject({status:"in_progress",journey:{stage:"card_play"}});
  });

  it("shows the learner's actual contract when a reviewed journey call leads elsewhere",async()=>{
    const{instructor,learner,lesson,booking}=await setupAssignment("Declarer planning before the first card");
    const document=lesson.body.revision.document;
    document.practice=document.practice.map((item:{dealVersionId:string})=>item.dealVersionId==="declarer-plan-winners-v1"?{...item,title:"Accept game, then make the plan",journeyVersionId:"accept-game-and-plan-v1",biddingItemVersionId:"balanced-rebid-game-v1"}:item);
    await request().patch(`/instructor-lessons/${lesson.body.id}`).set("Cookie",instructor.cookie).send({document});
    const assigned=await request().post(`/instructor-lessons/${lesson.body.id}/assign`).set("Cookie",instructor.cookie).send({bookingId:booking.id,slotIndex:0,occurrenceDate:"2026-08-24"});
    const practice=assigned.body.practiceAssignments.find((item:{dealVersionId:string})=>item.dealVersionId==="declarer-plan-winners-v1");
    const bid=await request().post(`/practice-assignments/${practice.id}/bid`).set("Cookie",learner.cookie).send({call:{type:"pass"}});
    expect(bid.body.journey.evaluation).toMatchObject({result:"review",selectedContractLabel:"2NT by S",reviewedContractLabel:"3NT by S",contractsMatch:false});
    expect(bid.body.contract).toBe("3NT by South");
  });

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

  it("keeps instructor notes private while publishing an owned practice review",async()=>{
    const{instructor,learner,assigned}=await setupAssignment();
    const practiceId=assigned.body.practiceAssignments.find((item:{dealVersionId:string})=>item.dealVersionId==="finesse-basic-v1").id as string;
    const reviewPath=`/instructor-lessons/practice-assignments/${practiceId}/review`;

    const before=await request().get(reviewPath).set("Cookie",instructor.cookie);
    expect(before.status).toBe(200);
    expect(before.body).toMatchObject({learnerName:"practice-learner",practice:{assignmentId:practiceId,status:"assigned"},review:null});
    expect((await request().patch(reviewPath).set("Cookie",instructor.cookie).send({status:"reviewed",privateNote:"not yet",learnerFeedback:"not yet"})).status).toBe(409);

    const completed=await completePractice(practiceId,learner.cookie);
    expect(completed.status).toBe("completed");
    signupIpLimiter.resetKey("direct");
    const outsider=await signup("review-outsider@example.in","instructor");
    expect((await request().get(reviewPath).set("Cookie",outsider.cookie)).status).toBe(404);
    expect((await request().get(reviewPath).set("Cookie",learner.cookie)).status).toBe(403);

    const privateNote="Privately revisit the losing finesse sequence.";
    const learnerFeedback="Good plan. Next time, pause before committing the queen.";
    const saved=await request().patch(reviewPath).set("Cookie",instructor.cookie).send({status:"follow_up",privateNote,learnerFeedback});
    expect(saved.status).toBe(200);
    expect(saved.body.review).toMatchObject({status:"follow_up",privateNote,learnerFeedback});

    const learnerPractice=await request().get(`/practice-assignments/${practiceId}`).set("Cookie",learner.cookie);
    expect(learnerPractice.body.instructorReview).toMatchObject({status:"follow_up",learnerFeedback});
    expect(JSON.stringify(learnerPractice.body)).not.toContain(privateNote);
    const learnerLessons=await request().get("/learners/me/lessons").set("Cookie",learner.cookie);
    const learnerSummary=learnerLessons.body.assignments[0].practiceAssignments.find((item:{id:string})=>item.id===practiceId);
    expect(learnerSummary).toMatchObject({reviewStatus:"follow_up",instructorFeedback:learnerFeedback});
    expect(JSON.stringify(learnerLessons.body)).not.toContain(privateNote);

    const instructorAssignments=await request().get("/instructor-lessons/assignments").set("Cookie",instructor.cookie);
    expect(instructorAssignments.body.assignments[0]).toMatchObject({practiceReviewed:1,practiceAssignments:expect.arrayContaining([expect.objectContaining({id:practiceId,reviewStatus:"follow_up"})])});
    expect(await prisma.instructorPracticeReview.findUnique({where:{practiceAssignmentId:practiceId}})).toMatchObject({status:"follow_up",privateNote,learnerFeedback});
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

  it("exposes a cached double-dummy analysis of the learner's play for the improvement engine",async()=>{
    const{learner,assigned}=await setupAssignment();
    const practiceId=assigned.body.practiceAssignments.find((item:{dealVersionId:string})=>item.dealVersionId==="finesse-basic-v1").id as string;
    const completed=await completePractice(practiceId,learner.cookie);
    expect(completed.status).toBe("completed");

    const first=await getPracticeDealAnalysis(learner.userId,practiceId);
    expect(Array.isArray(first.plays)).toBe(true);
    expect(first.plays.length).toBeGreaterThan(0);
    for(const play of first.plays)expect(["N","S"]).toContain(play.seat);
    expect(typeof first.totalTricksLost).toBe("number");

    const row=await prisma.cardPlayPracticeAssignment.findUniqueOrThrow({where:{id:practiceId}});
    expect(row.dealAnalysis).not.toBeNull();
    // second call is served from the cached column, not re-solved
    expect(await getPracticeDealAnalysis(learner.userId,practiceId)).toEqual(first);
  });
});

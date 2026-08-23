import {describe,expect,it} from "vitest";
import {projectConceptStatus,type ConceptEvidence} from "@/lib/server/learning/progress";

function evidence(overrides:Partial<ConceptEvidence>={}):ConceptEvidence{return{foundationCompleted:false,assignedLessons:0,completedLessons:0,biddingAttempts:0,successfulBiddingDecisions:0,reviewBiddingDecisions:0,practiceAttempts:1,successfulPracticeDecisions:1,reviewPracticeDecisions:0,instructorReviewedPractice:1,instructorFollowUps:0,placementEvidence:"none",...overrides};}

describe("instructor-aware concept projection",()=>{
  it("treats an unresolved instructor follow-up as authoritative over a correct deal decision",()=>{
    expect(projectConceptStatus(evidence({instructorFollowUps:1}),[],["correct"])).toBe("needs_review");
  });

  it("returns to demonstrated when the instructor clears follow-up and the decision evidence is positive",()=>{
    expect(projectConceptStatus(evidence(),[],["correct"])).toBe("demonstrated");
  });
});

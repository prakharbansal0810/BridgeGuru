import { describe, expect, it } from "vitest";
import { findReviewedConcepts, REVIEWED_CONCEPTS } from "@/lib/server/content/foundations";
import { generateGroundedLesson, validateGrounding } from "@/lib/server/content/lessonBuilder";
import { BRAND_NAME } from "@/lib/brand";

describe("grounded lesson generation",()=>{
  it("publishes a connected, versioned foundation path",()=>{expect(REVIEWED_CONCEPTS).toHaveLength(19);const versions=new Set(REVIEWED_CONCEPTS.map(item=>item.versionId));for(const [index,concept] of REVIEWED_CONCEPTS.entries()){expect(concept.prerequisiteVersionIds.every(version=>versions.has(version))).toBe(true);expect(concept.nextConceptVersionIds.every(version=>versions.has(version))).toBe(true);expect(concept.prerequisiteVersionIds).toEqual(index?[REVIEWED_CONCEPTS[index-1].versionId]:[]);expect(concept.nextConceptVersionIds).toEqual(index<REVIEWED_CONCEPTS.length-1?[REVIEWED_CONCEPTS[index+1].versionId]:[]);}});
  it("selects reviewed concepts relevant to level and objective",()=>{const results=findReviewedConcepts("improver","declarer planning and finesse",3);expect(results.map(item=>item.id)).toContain("declarer-plan");expect(results.map(item=>item.id)).toContain("finesse");expect(results.every(item=>item.level!=="competitive")).toBe(true);});
  it("pins every generated section to a reviewed immutable version",()=>{const lesson=generateGroundedLesson("improver","declarer planning and finesse",45);const approved=new Set(REVIEWED_CONCEPTS.map(item=>item.versionId));expect(lesson.sections.length).toBeGreaterThan(0);expect(lesson.sections.every(section=>approved.has(section.conceptVersionId))).toBe(true);expect(()=>validateGrounding(lesson)).not.toThrow();});
  it("rejects an instructor revision containing an unknown source version",()=>{const lesson=generateGroundedLesson("beginner","following suit",30);lesson.sections[0].conceptVersionId="unreviewed-v1";expect(()=>validateGrounding(lesson)).toThrow(new RegExp(`reviewed ${BRAND_NAME} content`));});
  it("uses fewer sections for a focused short session",()=>{expect(generateGroundedLesson("beginner","tricks",30).sections).toHaveLength(2);expect(generateGroundedLesson("improver","play",60).sections).toHaveLength(3);});

  it("generates a real teaching arc, not just a stack of concept cards",()=>{
    const lesson=generateGroundedLesson("improver","declarer planning and the finesse",45);
    const kinds=lesson.agenda.map(p=>p.kind);
    expect(kinds[0]).toBe("warm_up");
    expect(kinds).toContain("teach");
    expect(kinds).toContain("demonstrate");
    expect(kinds.slice(-2)).toEqual(["checkpoint","assign"]);
    // one teach phase per concept section
    expect(kinds.filter(k=>k==="teach")).toHaveLength(lesson.sections.length);
    // every phase carries real prose and a time box
    for(const phase of lesson.agenda){expect(phase.detail.length).toBeGreaterThan(20);expect(phase.minutes).toBeGreaterThan(0);}
    // the demonstration is a reviewed deal for one of the lesson's concepts, with talking points
    expect(lesson.demonstration).toBeTruthy();
    expect(lesson.sections.some(s=>s.conceptVersionId===lesson.demonstration!.conceptVersionId)).toBe(true);
    expect(lesson.demonstration!.talkingPoints.length).toBeGreaterThanOrEqual(2);
    // checkpoints are the concepts' own check questions
    expect(lesson.checkpoints).toHaveLength(lesson.sections.length);
    expect(lesson.checkpoints.every(q=>q.trim().endsWith("?"))).toBe(true);
    expect(()=>validateGrounding(lesson)).not.toThrow();
    // roughly fills the session
    const planned=lesson.agenda.reduce((n,p)=>n+p.minutes,0);
    expect(planned).toBeGreaterThanOrEqual(lesson.durationMinutes-10);
    expect(planned).toBeLessThanOrEqual(lesson.durationMinutes+10);
  });

  it("rejects a revision whose demonstration is not a reviewed deal for a lesson concept",()=>{
    const lesson=generateGroundedLesson("improver","declarer planning and the finesse",45);
    lesson.demonstration={dealVersionId:"not-a-real-deal-v1",conceptVersionId:"finesse-v1",title:"x",contractLabel:"3NT",talkingPoints:["a","b"]};
    expect(()=>validateGrounding(lesson)).toThrow(/demonstration must cite a reviewed deal/);
  });

  it("still builds a valid arc when a lesson's concepts have no demonstration deal",()=>{
    // Force a section set with no practice deal by hand-editing a generated draft.
    const lesson=generateGroundedLesson("beginner","tricks",30);
    lesson.sections=lesson.sections.map(s=>({...s,conceptVersionId:"scoring-orientation-v1",title:"Scoring orientation"}));
    lesson.demonstration=undefined;
    lesson.checkpoints=["What decides the score?"];
    lesson.practice=[];
    lesson.agenda=lesson.agenda.filter(p=>p.kind!=="demonstrate");
    expect(lesson.agenda.some(p=>p.kind==="demonstrate")).toBe(false);
    expect(lesson.agenda[0].kind).toBe("warm_up");
    expect(()=>validateGrounding(lesson)).not.toThrow();
  });
});

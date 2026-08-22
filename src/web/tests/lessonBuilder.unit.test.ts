import { describe, expect, it } from "vitest";
import { findReviewedConcepts, REVIEWED_CONCEPTS } from "@/lib/server/content/foundations";
import { generateGroundedLesson, validateGrounding } from "@/lib/server/content/lessonBuilder";
import { BRAND_NAME } from "@/lib/brand";

describe("grounded lesson generation",()=>{
  it("selects reviewed concepts relevant to level and objective",()=>{const results=findReviewedConcepts("improver","declarer planning and finesse",3);expect(results.map(item=>item.id)).toContain("declarer-plan");expect(results.map(item=>item.id)).toContain("finesse");expect(results.every(item=>item.level!=="competitive")).toBe(true);});
  it("pins every generated section to a reviewed immutable version",()=>{const lesson=generateGroundedLesson("improver","declarer planning and finesse",45);const approved=new Set(REVIEWED_CONCEPTS.map(item=>item.versionId));expect(lesson.sections.length).toBeGreaterThan(0);expect(lesson.sections.every(section=>approved.has(section.conceptVersionId))).toBe(true);expect(()=>validateGrounding(lesson)).not.toThrow();});
  it("rejects an instructor revision containing an unknown source version",()=>{const lesson=generateGroundedLesson("beginner","following suit",30);lesson.sections[0].conceptVersionId="unreviewed-v1";expect(()=>validateGrounding(lesson)).toThrow(new RegExp(`reviewed ${BRAND_NAME} content`));});
  it("uses fewer sections for a focused short session",()=>{expect(generateGroundedLesson("beginner","tricks",30).sections).toHaveLength(2);expect(generateGroundedLesson("improver","play",60).sections).toHaveLength(3);});
});

import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getLessonDraft, reviseLessonDraft } from "@/lib/server/content/lessonBuilder";

const animationScene=z.object({id:z.string().min(1).max(80),type:z.enum(["title","table","cards","auction","explain","prompt"]),durationSeconds:z.number().int().min(2).max(20),heading:z.string().min(1).max(160),body:z.string().min(1).max(1000),annotation:z.string().max(1000),items:z.array(z.string().max(100)).max(13),focusSeat:z.enum(["N","E","S","W"]).optional()});
const animationDocument=z.object({schemaVersion:z.literal(1),conceptVersionId:z.string(),title:z.string().min(1).max(160),teachingAngle:z.string().min(3).max(500),scenes:z.array(animationScene).min(3).max(10)});
const animation=z.object({draftId:z.string(),revisionId:z.string(),revisionNumber:z.number().int().positive(),document:animationDocument});
const section=z.object({conceptVersionId:z.string(),title:z.string().min(1),objective:z.string().min(1),explanation:z.string().min(1),activity:z.string().min(1),misconception:z.string().min(1),instructorNote:z.string().min(1),minutes:z.number().int().min(1).max(120),animation:animation.optional()});
const phase=z.object({kind:z.enum(["warm_up","teach","demonstrate","checkpoint","assign"]),title:z.string().min(1).max(160),minutes:z.number().int().min(0).max(120),detail:z.string().min(1).max(2000)});
const demonstration=z.object({dealVersionId:z.string().min(1).max(100),conceptVersionId:z.string().min(1).max(100),title:z.string().min(1).max(180),contractLabel:z.string().min(1).max(60),talkingPoints:z.array(z.string().min(1).max(1000)).max(8)});
const practice=z.object({dealVersionId:z.string().min(1).max(100),conceptVersionId:z.string().min(1).max(100),title:z.string().min(1).max(180),instruction:z.string().min(1).max(1000),journeyVersionId:z.string().min(1).max(100).optional(),biddingItemVersionId:z.string().min(1).max(100).optional()});
const document=z.object({title:z.string().min(1).max(180),learnerLevel:z.enum(["beginner","improver","competitive"]),objective:z.string().min(1).max(300),durationMinutes:z.number().int().min(20).max(120),agenda:z.array(phase).min(1).max(12),sections:z.array(section).min(1).max(6),demonstration:demonstration.optional(),checkpoints:z.array(z.string().min(1).max(500)).max(10),followUp:z.array(z.string().min(1)).max(10),practice:z.array(practice).max(4).optional()});
export const GET=withRoute<{id:string}>(async(req,ctx)=>{const session=await requireRole(req,"instructor");return NextResponse.json(await getLessonDraft(session.user.id,(await ctx.params).id));});
export const PATCH=withRoute<{id:string}>(async(req,ctx)=>{const session=await requireRole(req,"instructor");const input=z.object({document,note:z.string().max(300).optional()}).parse(await req.json());return NextResponse.json(await reviseLessonDraft(session.user.id,(await ctx.params).id,input.document,input.note));});

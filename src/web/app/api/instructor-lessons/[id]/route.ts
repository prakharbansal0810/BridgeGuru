import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getLessonDraft, reviseLessonDraft } from "@/lib/server/content/lessonBuilder";

const section=z.object({conceptVersionId:z.string(),title:z.string().min(1),objective:z.string().min(1),explanation:z.string().min(1),activity:z.string().min(1),misconception:z.string().min(1),instructorNote:z.string().min(1),minutes:z.number().int().min(1).max(120)});
const document=z.object({title:z.string().min(1).max(180),learnerLevel:z.enum(["beginner","improver","competitive"]),objective:z.string().min(1).max(300),durationMinutes:z.number().int().min(20).max(120),sections:z.array(section).min(1).max(6),followUp:z.array(z.string().min(1)).max(10)});
export const GET=withRoute<{id:string}>(async(req,ctx)=>{const session=await requireRole(req,"instructor");return NextResponse.json(await getLessonDraft(session.user.id,(await ctx.params).id));});
export const PATCH=withRoute<{id:string}>(async(req,ctx)=>{const session=await requireRole(req,"instructor");const input=z.object({document,note:z.string().max(300).optional()}).parse(await req.json());return NextResponse.json(await reviseLessonDraft(session.user.id,(await ctx.params).id,input.document,input.note));});

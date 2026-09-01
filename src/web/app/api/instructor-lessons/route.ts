import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { createLessonDraft, listLessonDrafts } from "@/lib/server/content/lessonBuilder";
import { instructorAiEnabled } from "@/lib/server/content/aiPolish";

const createSchema=z.object({level:z.enum(["beginner","improver","competitive"]),objective:z.string().trim().min(5).max(160),durationMinutes:z.number().int().min(20).max(120)});
export const GET=withRoute(async(req:NextRequest)=>{const session=await requireRole(req,"instructor");const[drafts,aiEnabled]=await Promise.all([listLessonDrafts(session.user.id),instructorAiEnabled(session.user.id)]);return NextResponse.json({drafts,aiEnabled});});
export const POST=withRoute(async(req:NextRequest)=>{const session=await requireRole(req,"instructor");const input=createSchema.parse(await req.json());return NextResponse.json(await createLessonDraft(session.user.id,input),{status:201});});

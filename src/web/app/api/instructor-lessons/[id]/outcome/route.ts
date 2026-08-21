import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { recordLessonOutcome } from "@/lib/server/content/lessonBuilder";

const schema=z.object({outcome:z.enum(["used","lightly_adapted","substantially_rewritten","rejected"])});
export const POST=withRoute<{id:string}>(async(req,ctx)=>{const session=await requireRole(req,"instructor");const {outcome}=schema.parse(await req.json());return NextResponse.json(await recordLessonOutcome(session.user.id,(await ctx.params).id,outcome));});

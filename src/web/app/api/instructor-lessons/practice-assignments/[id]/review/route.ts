import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getInstructorPracticeReview, saveInstructorPracticeReview } from "@/lib/server/practice/cardPlayPractice";

const reviewSchema=z.object({
  status:z.enum(["reviewed","follow_up"]),
  privateNote:z.string().max(4000).optional(),
  learnerFeedback:z.string().max(2000).optional(),
});

export const GET=withRoute<{id:string}>(async(req,ctx)=>{
  const session=await requireRole(req,"instructor");
  return NextResponse.json(await getInstructorPracticeReview(session.user.id,(await ctx.params).id));
});

export const PATCH=withRoute<{id:string}>(async(req,ctx)=>{
  const session=await requireRole(req,"instructor");
  const input=reviewSchema.parse(await req.json());
  return NextResponse.json(await saveInstructorPracticeReview(session.user.id,(await ctx.params).id,input));
});

import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { submitCardPlayPracticeBid } from "@/lib/server/practice/cardPlayPractice";

const callSchema=z.discriminatedUnion("type",[
  z.object({type:z.literal("pass")}),z.object({type:z.literal("double")}),z.object({type:z.literal("redouble")}),
  z.object({type:z.literal("bid"),level:z.union([z.literal(1),z.literal(2),z.literal(3),z.literal(4),z.literal(5),z.literal(6),z.literal(7)]),strain:z.enum(["C","D","H","S","NT"])})
]);

export const POST=withRoute<{id:string}>(async(req,ctx)=>{
  const session=await requireRole(req,"learner");
  const input=z.object({call:callSchema}).parse(await req.json());
  return NextResponse.json(await submitCardPlayPracticeBid(session.user.id,(await ctx.params).id,input.call));
});

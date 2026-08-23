import { NextResponse } from "next/server";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { getCardPlayPractice, startCardPlayPractice } from "@/lib/server/practice/cardPlayPractice";

export const GET = withRoute<{id:string}>(async (req,ctx) => {
  const session = await requireRole(req,"learner");
  return NextResponse.json(await getCardPlayPractice(session.user.id,(await ctx.params).id));
});

export const POST = withRoute<{id:string}>(async (req,ctx) => {
  const session = await requireRole(req,"learner");
  return NextResponse.json(await startCardPlayPractice(session.user.id,(await ctx.params).id));
});

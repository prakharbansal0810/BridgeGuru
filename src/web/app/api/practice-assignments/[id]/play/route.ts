import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { playCardPlayPractice } from "@/lib/server/practice/cardPlayPractice";
import type { Rank } from "@/lib/server/bridge/types";

const schema=z.object({hand:z.enum(["declarer","dummy"]),card:z.object({suit:z.enum(["S","H","D","C"]),rank:z.number().int().min(2).max(14)})});

export const POST=withRoute<{id:string}>(async(req,ctx)=>{
  const session=await requireRole(req,"learner");
  const input=schema.parse(await req.json());
  return NextResponse.json(await playCardPlayPractice(session.user.id,(await ctx.params).id,input.hand,{...input.card,rank:input.card.rank as Rank}));
});

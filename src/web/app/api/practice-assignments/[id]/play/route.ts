import { NextResponse } from "next/server";
import { z } from "zod";
import { withRoute } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { playCardPlayPractice } from "@/lib/server/practice/cardPlayPractice";
import type { Rank } from "@/lib/server/bridge/types";

const card=z.object({suit:z.enum(["S","H","D","C"]),rank:z.number().int().min(2).max(14)});
const schema=z.union([z.object({seat:z.enum(["N","S"]),card}),z.object({hand:z.enum(["declarer","dummy"]),card})]);

export const POST=withRoute<{id:string}>(async(req,ctx)=>{
  const session=await requireRole(req,"learner");
  const input=schema.parse(await req.json());
  const controlled="seat" in input?input.seat:input.hand;
  return NextResponse.json(await playCardPlayPractice(session.user.id,(await ctx.params).id,controlled,{...input.card,rank:input.card.rank as Rank}));
});

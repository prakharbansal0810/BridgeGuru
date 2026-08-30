import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withRoute, HttpError } from "@/lib/server/http";
import { requireRole } from "@/lib/server/session";
import { dealPlayLimiter } from "@/lib/server/rateLimit";
import { buildDealPlay } from "@/lib/server/content/dealStudio";

const seat = z.enum(["N", "E", "S", "W"]);
const bodySchema = z.object({
  hands: z.object({
    N: z.array(z.string().max(6)).max(13),
    E: z.array(z.string().max(6)).max(13),
    S: z.array(z.string().max(6)).max(13),
    W: z.array(z.string().max(6)).max(13),
  }),
  level: z.number().int().min(1).max(7),
  strain: z.enum(["S", "H", "D", "C", "NT"]),
  declarer: seat,
});

// POST /api/animation-studio/deal-play — validate a full 52-card deal,
// double-dummy-check the contract, and return its optimal play-through.
export const POST = withRoute(async (req: NextRequest) => {
  const session = await requireRole(req, "instructor");
  const limit = dealPlayLimiter.check(session.user.id);
  if (!limit.allowed) throw new HttpError(429, `Too many deal builds. Try again in ${limit.retryAfterSeconds} seconds.`);
  const input = bodySchema.parse(await req.json());
  return NextResponse.json(await buildDealPlay(input));
});

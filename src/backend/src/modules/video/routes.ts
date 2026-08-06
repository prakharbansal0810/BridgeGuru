// HTTP layer for Milestone 3: minting video-room access for one class
// occurrence. Just parameter plumbing + auth — every real decision
// (is this occurrence real, is this caller allowed into it) happens in
// roomAccess.ts's resolveJoinAccess.
import { Router } from "express";
import { z } from "zod";
import { asyncHandler, HttpError, requireParam } from "../../middleware/errorHandler";
import { requireAuth } from "../../middleware/session";
import { resolveJoinAccess } from "./roomAccess";

export const videoRouter = Router();

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const joinParamsSchema = z.object({
  slotIndex: z.coerce.number().int().nonnegative(),
  date: z.string().regex(ISO_DATE),
});

// GET /instructors/:userId/occurrences/:slotIndex/:date/join — the single
// endpoint the "Join class" button (wherever it eventually lives in the
// real frontend, replacing the prototype's join-class.html) calls. Returns
// the Jitsi room to embed only if the caller is genuinely part of this
// class — see roomAccess.ts for the full reasoning.
videoRouter.get(
  "/instructors/:userId/occurrences/:slotIndex/:date/join",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const { slotIndex, date } = joinParamsSchema.parse({
      slotIndex: requireParam(req, "slotIndex"),
      date: requireParam(req, "date"),
    });
    const access = await resolveJoinAccess(req.user.id, requireParam(req, "userId"), slotIndex, date);
    res.json(access);
  })
);

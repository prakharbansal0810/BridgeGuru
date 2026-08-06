import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db";
import { asyncHandler, HttpError, requireParam } from "../../middleware/errorHandler";
import { requireAuth, requireRole } from "../../middleware/session";
import { applyAsHost, getHost, getHostApplicationStatus, listHosts } from "./hostService";
import { applyAsInstructor, getInstructor, getInstructorApplicationStatus, listInstructors } from "./instructorService";

// Public marketplace HTTP layer: instructor/host application submission,
// application-status polling for the applicant, and the public (verified-only)
// listing + detail endpoints anyone can browse without signing in. Zod
// schemas below validate the request body shape before it ever reaches
// instructorService.ts/hostService.ts; the services never re-validate.
export const marketplaceRouter = Router();

/** One published availability slot within an instructor's/host's schedule. */
const slotSchema = z.object({
  day: z.string(),
  start: z.number(),
  end: z.number(),
  cap: z.number().int().nonnegative(),
  enrolled: z.number().int().nonnegative().default(0),
  fmt: z.string().optional(), // instructor slots only ("group" | "1to1")
});

/** Fields common to both instructor and host application drafts. */
const draftBaseSchema = z.object({
  city: z.string().min(1),
  timezone: z.string().min(1),
  credential: z.string().default(""),
  bio: z.string().min(1).max(400),
  scheduleFrom: z.string().min(1),
  scheduleTo: z.string().min(1),
  holidays: z.array(z.unknown()).default([]),
  slots: z.array(slotSchema).min(1, "At least one published slot is required"),
  evidence: z.string().min(1),
});

/** draftBaseSchema plus the instructor-only fields (languages, levels, rates shape). */
const instructorApplySchema = draftBaseSchema.extend({
  languages: z.string().min(1),
  levels: z.array(z.enum(["beginner", "improver", "competitive"])).min(1),
  alsoPartner: z.boolean().default(false),
  years: z.number().int().nonnegative().default(0),
  rates: z.array(z.object({ region: z.string(), one: z.number(), grp: z.number() })),
});

/** draftBaseSchema plus the host-only fields (standard, system, modes, rates shape). */
const hostApplySchema = draftBaseSchema.extend({
  standard: z.enum(["improver", "competitive"]),
  system: z.string().min(1),
  modes: z.array(z.enum(["inperson", "online"])).min(1),
  rates: z.array(z.object({ region: z.string(), fee: z.number() })),
});

// POST /instructors/apply — submit a new instructor application. Requires
// both sign-in and the `instructor` role (granted at signup); evidence is
// split out of the draft since it's stored on the application row, not the
// eventual public profile.
marketplaceRouter.post(
  "/instructors/apply",
  requireAuth,
  requireRole("instructor"),
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const { evidence, ...draft } = instructorApplySchema.parse(req.body);
    const application = await applyAsInstructor(req.user.id, draft, evidence);
    res.status(201).json({ application: { id: application.id, status: application.status } });
  })
);

// GET /instructors/me/status — the signed-in instructor applicant checks
// their own application state (none/pending/rejected/verified).
marketplaceRouter.get(
  "/instructors/me/status",
  requireAuth,
  requireRole("instructor"),
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const status = await getInstructorApplicationStatus(req.user.id);
    res.json({ status });
  })
);

// GET /instructors — public listing, no auth required.
// GET /regions — public (no auth): every region with its current fees.
// Registration pages need to show a fee before the visitor has an account
// to authenticate with, so this can't reuse /admin/regions (requireRole
// admin) — it's the same read, just without the write endpoints next to it.
marketplaceRouter.get(
  "/regions",
  asyncHandler(async (_req, res) => {
    const regions = await prisma.region.findMany({ include: { fees: true }, orderBy: { code: "asc" } });
    res.json({ regions });
  })
);

marketplaceRouter.get(
  "/instructors",
  asyncHandler(async (_req, res) => {
    const instructors = await listInstructors();
    res.json({ instructors });
  })
);

// GET /instructors/:userId — public single-profile lookup, no auth required.
marketplaceRouter.get(
  "/instructors/:userId",
  asyncHandler(async (req, res) => {
    const instructor = await getInstructor(requireParam(req, "userId"));
    res.json({ instructor });
  })
);

// Host routes below mirror the instructor routes above exactly — same
// auth/role gating, same evidence-split, same public/private split.
marketplaceRouter.post(
  "/hosts/apply",
  requireAuth,
  requireRole("host"),
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const { evidence, ...draft } = hostApplySchema.parse(req.body);
    const application = await applyAsHost(req.user.id, draft, evidence);
    res.status(201).json({ application: { id: application.id, status: application.status } });
  })
);

marketplaceRouter.get(
  "/hosts/me/status",
  requireAuth,
  requireRole("host"),
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const status = await getHostApplicationStatus(req.user.id);
    res.json({ status });
  })
);

marketplaceRouter.get(
  "/hosts",
  asyncHandler(async (_req, res) => {
    const hosts = await listHosts();
    res.json({ hosts });
  })
);

marketplaceRouter.get(
  "/hosts/:userId",
  asyncHandler(async (req, res) => {
    const host = await getHost(requireParam(req, "userId"));
    res.json({ host });
  })
);

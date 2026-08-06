import { Router } from "express";
import { z } from "zod";
import { asyncHandler, HttpError, requireParam } from "../../middleware/errorHandler";
import { requireAuth, requireRole } from "../../middleware/session";
import {
  approveApplication,
  createRegion,
  listPendingApplications,
  listRegions,
  rejectApplication,
  updateFees,
} from "./service";

// Admin HTTP layer: verification-queue decisions and region/fee CRUD.
// Every route on this router is gated behind requireRole("admin") via the
// router-level middleware immediately below — no individual route repeats
// that check.
export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("admin"));

// GET /admin/verifications — the full pending-review queue, oldest first.
adminRouter.get(
  "/verifications",
  asyncHandler(async (_req, res) => {
    const applications = await listPendingApplications();
    res.json({ applications });
  })
);

// POST /admin/verifications/:id/approve — publishes the applicant's draft
// as a real InstructorProfile/HostProfile row (see admin/service.ts).
adminRouter.post(
  "/verifications/:id/approve",
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const application = await approveApplication(requireParam(req, "id"), req.user.id);
    res.json({ application });
  })
);

const rejectSchema = z.object({ reason: z.string().min(1) });

// POST /admin/verifications/:id/reject — declines the application; no
// profile is ever created. `reason` is required so the applicant has
// something actionable to fix before reapplying.
adminRouter.post(
  "/verifications/:id/reject",
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const { reason } = rejectSchema.parse(req.body);
    const application = await rejectApplication(requireParam(req, "id"), req.user.id, reason);
    res.json({ application });
  })
);

/** Full shape required to create a brand-new region (region + its two initial fees, in one call). */
const regionSchema = z.object({
  code: z.string().min(2).max(3),
  name: z.string().min(1),
  sym: z.string().min(1),
  tz: z.number(),
  providerFee: z.number().nonnegative(),
  seekerFee: z.number().nonnegative(),
});

// GET /admin/regions — every region with its current fees.
adminRouter.get(
  "/regions",
  asyncHandler(async (_req, res) => {
    const regions = await listRegions();
    res.json({ regions });
  })
);

// POST /admin/regions — create a brand-new region; 409s if the code already exists.
adminRouter.post(
  "/regions",
  asyncHandler(async (req, res) => {
    const input = regionSchema.parse(req.body);
    const region = await createRegion(input);
    res.status(201).json({ region });
  })
);

/** Fee-only update payload — narrower than regionSchema since name/sym/tz aren't editable here. */
const feesSchema = z.object({ providerFee: z.number().nonnegative(), seekerFee: z.number().nonnegative() });

// PATCH /admin/regions/:code/fees — adjust an existing region's fees in place.
adminRouter.patch(
  "/regions/:code/fees",
  asyncHandler(async (req, res) => {
    const { providerFee, seekerFee } = feesSchema.parse(req.body);
    await updateFees(requireParam(req, "code"), providerFee, seekerFee);
    res.status(204).send();
  })
);

// HTTP layer for the simulated payment workflow. Zod validation only —
// every real decision (charge succeed/fail, commission math) lives in
// paymentService.ts / paymentProvider.ts.
import { Router } from "express";
import { z } from "zod";
import { asyncHandler, HttpError } from "../../middleware/errorHandler";
import { requireAuth, requireRole } from "../../middleware/session";
import { getHostEarnings, getInstructorEarnings, listPaymentsForPayer, payRegistrationFee } from "./paymentService";

export const paymentsRouter = Router();

const registrationFeeSchema = z.object({
  amount: z.number().positive(),
  region: z.string().min(1),
});

// POST /payments/registration-fee — the "Pay & activate" step at the end
// of every registration flow (learner, seeker, instructor, host). Amount
// is whatever the frontend showed/let the user edit (see register-*.html)
// — not recomputed here; see paymentService.ts for why that's fine at
// simulated-payment stage.
paymentsRouter.post(
  "/payments/registration-fee",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const input = registrationFeeSchema.parse(req.body);
    const payment = await payRegistrationFee(req.user.id, input);
    res.status(201).json({ payment });
  })
);

// GET /payments/me — every payment the signed-in user has made, for a
// simple "my payments" history view.
paymentsRouter.get(
  "/payments/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const payments = await listPaymentsForPayer(req.user.id);
    res.json({ payments });
  })
);

// GET /instructors/me/earnings — real, live-computed earnings ledger,
// replacing the prototype's mock instructor-earnings.html figures.
paymentsRouter.get(
  "/instructors/me/earnings",
  requireAuth,
  requireRole("instructor"),
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const earnings = await getInstructorEarnings(req.user.id);
    res.json({ earnings });
  })
);

// GET /hosts/me/earnings — same, for the host side.
paymentsRouter.get(
  "/hosts/me/earnings",
  requireAuth,
  requireRole("host"),
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const earnings = await getHostEarnings(req.user.id);
    res.json({ earnings });
  })
);

import "server-only";
import { z } from "zod";

// Ported from src/backend/src/modules/marketplace/routes.ts. Validates the
// request body shape before it ever reaches instructorService.ts/
// hostService.ts; the services never re-validate.

/** One published availability slot within an instructor's/host's schedule. */
const slotSchema = z.object({
  day: z.string(),
  start: z.number(),
  end: z.number(),
  cap: z.number().int().nonnegative(),
  enrolled: z.number().int().nonnegative().default(0),
  fmt: z.string().optional(), // instructor slots only ("group" | "1to1")
});

const modeEnum = z.enum(["inperson", "online"]);

/** Fields common to both instructor and host application drafts. */
const draftBaseSchema = z.object({
  city: z.string().min(1),
  // Region code (see Region.code, e.g. "IN") — not free text, so it can be
  // rendered as a country picker sourced from the same GET /api/regions
  // list the rate builder already uses, and so it's guaranteed to be one
  // of the codes admin/regions actually manages.
  country: z.string().min(1).default("IN"),
  timezone: z.string().min(1),
  credential: z.string().default(""),
  bio: z.string().min(1).max(400),
  scheduleFrom: z.string().min(1),
  scheduleTo: z.string().min(1),
  holidays: z.array(z.unknown()).default([]),
  slots: z.array(slotSchema).min(1, "At least one published slot is required"),
  evidence: z.string().min(1),
  // Item-by-item accomplishments/experience — see
  // InstructorProfile.accomplishments' schema comment. Blank rows (an
  // empty add-then-never-filled-in row in the builder UI) are dropped
  // client-side before submit, but filtered again here defensively.
  accomplishments: z.array(z.string().min(1)).default([]),
});

/** draftBaseSchema plus the instructor-only fields (languages, levels, rates shape). */
export const instructorApplySchema = draftBaseSchema
  .extend({
    languages: z.string().min(1),
    levels: z.array(z.enum(["beginner", "improver", "competitive"])).min(1),
    alsoPartner: z.boolean().default(false),
    years: z.number().int().nonnegative().default(0),
    rates: z.array(z.object({ region: z.string(), one: z.number(), grp: z.number() })),
    modes: z.array(modeEnum).min(1).default(["online"]),
    // Required, and non-empty, only when "inperson" is one of `modes` —
    // enforced below via .refine rather than a conditional schema shape,
    // since every other field here doesn't vary by `modes` and a
    // discriminated union would be a lot of duplication for one field.
    offlineLocations: z.array(z.string().min(1)).default([]),
  })
  .refine((d) => !d.modes.includes("inperson") || d.offlineLocations.length > 0, {
    message: "At least one offline location is required when teaching in person",
    path: ["offlineLocations"],
  });

/** draftBaseSchema plus the host-only fields (standard, system, modes, rates shape). */
export const hostApplySchema = draftBaseSchema.extend({
  standard: z.enum(["improver", "competitive"]),
  system: z.string().min(1),
  modes: z.array(modeEnum).min(1),
  rates: z.array(z.object({ region: z.string(), fee: z.number() })),
});

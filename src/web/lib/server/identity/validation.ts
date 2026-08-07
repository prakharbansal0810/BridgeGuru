import "server-only";
import { z } from "zod";

// Shared zod fragments for the auth route handlers — ported from
// src/backend/src/modules/identity/routes.ts's inline constants.

// 8 is the current NIST-guidance floor (composition rules and forced
// rotation are the retired practice, not length itself). 128 is a ceiling,
// not a "recommendation" — it exists only to stop someone posting a
// multi-megabyte string into argon2 as a cheap way to burn server CPU.
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Password must be at most ${PASSWORD_MAX} characters`);

// E.164: a leading +, then 8–15 digits, first digit non-zero — the format
// every SMS provider (Twilio included) requires. No spaces, dashes or
// parens; the frontend is responsible for formatting a local number into
// this before it ever reaches the API.
const E164_PHONE = /^\+[1-9]\d{7,14}$/;

export const adultSignupSchema = z.object({
  email: z.string().email().optional(),
  phone: z.string().regex(E164_PHONE, "Phone must be in E.164 format, e.g. +919876543210").optional(),
  password: passwordSchema,
  displayName: z.string().min(1),
  dob: z.string().min(1).optional(), // any Date-parseable string; loosely validated, parsed in service.ts
  role: z.enum(["learner", "instructor", "host", "seeker"]),
});

export const loginSchema = z.object({
  identifier: z.string().min(1),
  password: z.string().min(1),
});

export const identifierSchema = z.object({ identifier: z.string().min(1) });

export const loginCodeSchema = z.object({ identifier: z.string().min(1), code: z.string().min(1) });

export const resetPasswordSchema = z.object({
  identifier: z.string().min(1),
  code: z.string().min(1),
  newPassword: passwordSchema,
});

export const verifySchema = z.object({ token: z.string().min(1) });

export const childSignupSchema = z.object({
  name: z.string().min(1),
  relationship: z.string().min(1).optional(),
});

export const updateProfileSchema = z.object({
  displayName: z.string().min(1).optional(),
  email: z.string().email().optional(),
  phone: z.string().regex(E164_PHONE, "Phone must be in E.164 format, e.g. +919876543210").optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

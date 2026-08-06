import { Router } from "express";
import { z } from "zod";
import { asyncHandler, HttpError } from "../../middleware/errorHandler";
import { loginIdentifierLimiter, loginIpLimiter, signupIpLimiter, verifyLimiter } from "../../middleware/rateLimit";
import { COOKIE_NAME, requireAuth } from "../../middleware/session";
import { requestLoginCode, requestPasswordReset, resetPassword, verifyLoginCode } from "./authCode";
import {
  getUserWithRoles,
  issueSession,
  login,
  revokeSession,
  signupAdult,
  signupChild,
} from "./service";
import { consumeVerificationToken } from "./verification";

// attachSession is applied globally in app.ts (every router needs
// req.user, not just this one) — not repeated here.
export const authRouter = Router();

const SESSION_TTL_DAYS = Number(process.env.SESSION_TTL_DAYS ?? 30);
const isProd = process.env.NODE_ENV === "production";

function setSessionCookie(res: import("express").Response, sessionId: string) {
  res.cookie(COOKIE_NAME, sessionId, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

// 8 is the current NIST-guidance floor (composition rules and forced
// rotation are the retired practice, not length itself). 128 is a ceiling,
// not a "recommendation" — it exists only to stop someone posting a
// multi-megabyte string into argon2 as a cheap way to burn server CPU.
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

// E.164: a leading +, then 8–15 digits, first digit non-zero — the format
// every SMS provider (Twilio included) requires. No spaces, dashes or
// parens; the frontend is responsible for formatting a local number into
// this before it ever reaches the API.
const E164_PHONE = /^\+[1-9]\d{7,14}$/;

const adultSignupSchema = z.object({
  email: z.string().email().optional(),
  phone: z.string().regex(E164_PHONE, "Phone must be in E.164 format, e.g. +919876543210").optional(),
  password: z
    .string()
    .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`)
    .max(PASSWORD_MAX, `Password must be at most ${PASSWORD_MAX} characters`),
  displayName: z.string().min(1),
  dob: z.string().min(1).optional(), // any Date-parseable string; loosely validated, parsed in service.ts
  role: z.enum(["learner", "instructor", "host", "seeker"]),
});

authRouter.post(
  "/signup",
  signupIpLimiter,
  asyncHandler(async (req, res) => {
    const input = adultSignupSchema.parse(req.body);
    const user = await signupAdult(input);
    const session = await issueSession(user.id);
    setSessionCookie(res, session.id);
    res.status(201).json({ user });
  })
);

const loginSchema = z.object({
  identifier: z.string().min(1),
  password: z.string().min(1),
});

authRouter.post(
  "/login",
  loginIpLimiter,
  loginIdentifierLimiter,
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const user = await login(input);
    const session = await issueSession(user.id);
    setSessionCookie(res, session.id);
    res.json({ user });
  })
);

const identifierSchema = z.object({ identifier: z.string().min(1) });

// POST /auth/login/request-code — "sign in with a one-time code" instead of
// a password. Always 204, regardless of whether the identifier matched an
// account — see authCode.ts's file header for why this stays
// enumeration-safe even though plain /login was deliberately made not to be.
authRouter.post(
  "/login/request-code",
  loginIpLimiter,
  loginIdentifierLimiter,
  asyncHandler(async (req, res) => {
    const input = identifierSchema.parse(req.body);
    await requestLoginCode(input.identifier);
    res.status(204).send();
  })
);

const loginCodeSchema = z.object({ identifier: z.string().min(1), code: z.string().min(1) });

// POST /auth/login/verify-code — the second half of the code above; issues
// a normal session on success, exactly like POST /login does.
authRouter.post(
  "/login/verify-code",
  loginIpLimiter,
  verifyLimiter,
  asyncHandler(async (req, res) => {
    const input = loginCodeSchema.parse(req.body);
    const user = await verifyLoginCode(input.identifier, input.code);
    const session = await issueSession(user.id);
    setSessionCookie(res, session.id);
    res.json({ user });
  })
);

// POST /auth/password/forgot — request a reset code. Always 204; see
// requestPasswordReset's own comment for the enumeration-safety reasoning.
authRouter.post(
  "/password/forgot",
  loginIpLimiter,
  loginIdentifierLimiter,
  asyncHandler(async (req, res) => {
    const input = identifierSchema.parse(req.body);
    await requestPasswordReset(input.identifier);
    res.status(204).send();
  })
);

const resetPasswordSchema = z.object({
  identifier: z.string().min(1),
  code: z.string().min(1),
  newPassword: z
    .string()
    .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`)
    .max(PASSWORD_MAX, `Password must be at most ${PASSWORD_MAX} characters`),
});

// POST /auth/password/reset — consumes the code from /password/forgot and
// sets a new password/PIN in one step. Also revokes every existing session
// for the account (see resetPassword's comment) — the caller here is not
// necessarily signed in on this device, so no session cookie is touched.
authRouter.post(
  "/password/reset",
  loginIpLimiter,
  verifyLimiter,
  asyncHandler(async (req, res) => {
    const input = resetPasswordSchema.parse(req.body);
    await resetPassword(input.identifier, input.code, input.newPassword);
    res.status(204).send();
  })
);

authRouter.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.sessionId) await revokeSession(req.sessionId);
    res.clearCookie(COOKIE_NAME);
    res.status(204).send();
  })
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const user = await getUserWithRoles(req.user.id);
    res.json({ user });
  })
);

const verifySchema = z.object({ token: z.string().min(1) });

// No requireAuth — the token itself is the proof of identity here (the
// same reasoning as a password-reset link), and the person opening the
// verification link may not have an active session on the device they're
// using (e.g. verifying email from a link opened on their phone).
authRouter.get(
  "/verify",
  verifyLimiter,
  asyncHandler(async (req, res) => {
    const input = verifySchema.parse(req.query);
    const result = await consumeVerificationToken(input.token);
    res.json({ verified: result.channel });
  })
);

const childSignupSchema = z.object({
  name: z.string().min(1),
  relationship: z.string().min(1).optional(),
});

authRouter.post(
  "/children",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const input = childSignupSchema.parse(req.body);
    // username/PIN are always server-generated (matches shared/data.js's
    // createChildAccount) — never accepted from the client.
    const child = await signupChild({ guardianId: req.user.id, name: input.name, relationship: input.relationship });
    // Returned once here — the guardian must save them now, same UX
    // contract as renderChildCreated() in register-learner.html.
    res.status(201).json({ child });
  })
);

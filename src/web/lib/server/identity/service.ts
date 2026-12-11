import "server-only";
import { Prisma, Role, User, VerificationChannel } from "@prisma/client";
import { HttpError } from "../http";
import { prisma } from "../db";
import { logger } from "../logger";
import { hashCredential, verifyCredential } from "./password";
import { createVerificationToken, deliverVerification, issueVerificationToken } from "./verification";
import { BRAND_NAME } from "@/lib/brand";

const SESSION_TTL_DAYS = Number(process.env.SESSION_TTL_DAYS ?? 30);

export interface AdultSignupInput {
  email?: string;
  phone?: string;
  password: string;
  displayName: string;
  dob?: string; // ISO date
  role: Exclude<Role, "admin">; // admin is never self-served
}

export interface LoginInput {
  identifier: string; // email, phone, or child username
  password: string;
}

export interface ChildSignupInput {
  guardianId: string;
  name: string;
  relationship?: string;
}

export function toPublicUser(user: User, roles: Role[]) {
  return {
    id: user.id,
    displayName: user.displayName,
    email: user.email,
    phone: user.phone,
    username: user.username,
    dob: user.dob,
    roles,
    createdAt: user.createdAt,
    // Not yet a gate on login/actions — see the schema comment on
    // emailVerifiedAt/phoneVerifiedAt — but real and visible to the client
    // from day one, so the frontend can show "verify your email" banners
    // whenever that becomes worth building.
    emailVerified: user.emailVerifiedAt !== null,
    phoneVerified: user.phoneVerifiedAt !== null,
    // Null until the placement quiz is completed (learnerQuiz/service.ts) —
    // "beginner"|"improver"|"competitive", the same three values used
    // elsewhere in the marketplace (InstructorProfile.levels,
    // HostProfile.standard).
    learnerLevel: user.learnerLevel,
  };
}

/**
 * Register a new adult account (learner/instructor/host/seeker — never
 * admin) with a password, grant the requested role, and kick off email/phone
 * verification. Does not log the account in — callers issue a session
 * themselves (see the route handler) so signup and session-issuance stay separately testable.
 * @throws HttpError 400 if neither email nor phone is given, 409 on a duplicate.
 * @returns the public-shaped user object (see toPublicUser).
 */
export async function signupAdult(input: AdultSignupInput) {
  if (!input.email && !input.phone) {
    throw new HttpError(400, "email or phone is required");
  }
  if (input.email) {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) throw new HttpError(409, "An account with this email already exists");
  }
  if (input.phone) {
    const existing = await prisma.user.findUnique({ where: { phone: input.phone } });
    if (existing) throw new HttpError(409, "An account with this phone number already exists");
  }

  const credentialHash = await hashCredential(input.password);
  const channel = input.email ? "email" : "phone";
  const recipient = input.email ?? input.phone;
  if (!recipient) throw new HttpError(400, "email or phone is required"); // narrows the type below; unreachable given the check above

  // User + role grant + verification token all commit together — the bug
  // this fixes: issuing the token as a separate call after user.create()
  // meant a crash in between left a real account in the database with no
  // successful signup response and no way to prove that to the caller.
  const { user, token } = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email: input.email,
        phone: input.phone,
        displayName: input.displayName,
        dob: input.dob ? new Date(input.dob) : undefined,
        credentialHash,
        roles: { create: { role: input.role } },
      },
      include: { roles: true },
    });
    const verificationToken = await createVerificationToken(tx, created.id, channel);
    return { user: created, token: verificationToken };
  });

  // Delivery happens only after the transaction has committed, and its
  // failure must never fail signup — the account is already real at this
  // point (see verification.ts's comment on the same tradeoff). It DOES
  // need to be logged though — a silently swallowed catch here was a real
  // bug: a real SendGrid failure produced no error anywhere, making it
  // indistinguishable from "delivered fine" until someone checked an inbox
  // that never got anything.
  try {
    await deliverVerification(channel, recipient, token);
  } catch (err) {
    logger.error({ err, userId: user.id, channel }, "Verification delivery failed");
  }

  return toPublicUser(user, user.roles.map((r) => r.role));
}

/**
 * Look up a user by any of the three identifiers a caller might sign in
 * with — email, phone, or a child's username. Shared by login, the OTP
 * login flow, and password-reset (authCode.ts) so the "which of the three
 * columns does this string match" logic lives in exactly one place.
 */
export async function findUserByIdentifier(identifier: string) {
  const typed = identifier.trim();
  return prisma.user.findFirst({
    where: {
      OR: [
        // Email addresses are not case-sensitive in practice, so someone who
        // signed up as "Asha@Example.com" can sign in as "asha@example.com".
        { email: { equals: typed, mode: "insensitive" } },
        // Phones are stored in full international form (+91…); accept the
        // everyday ways people type them too ("98765 43210", "098765-43210").
        { phone: normalizePhone(typed) ?? typed },
        { username: typed.toLowerCase() },
      ],
    },
    include: { roles: true },
  });
}

/**
 * Turns a phone number the way people actually type it into the
 * international form accounts are stored with (e.g. "+919876543210"), so
 * sign-in and one-time codes find the account either way.
 * @param raw what the person typed — spaces, dashes, brackets and dots are ignored
 * @returns the +E.164 number, or null if the text isn't a phone number at all
 *   (an email or a username), in which case callers match it as typed.
 */
export function normalizePhone(raw: string): string | null {
  const compact = raw.trim().replace(/[\s\-().]/g, "");
  // Anything other than digits (with an optional leading +) is not a phone number.
  if (!/^\+?\d+$/.test(compact)) return null;

  let phone = compact;
  if (phone.startsWith("00")) {
    // "00" is the international dialling prefix typed in place of "+".
    phone = "+" + phone.slice(2);
  } else if (!phone.startsWith("+")) {
    // No country code given: the platform serves India, so a 10-digit mobile
    // number (optionally typed with a leading 0) or "91" + 10 digits is Indian.
    if (/^0?\d{10}$/.test(phone)) phone = "+91" + phone.replace(/^0/, "");
    else if (/^91\d{10}$/.test(phone)) phone = "+" + phone;
    else return null;
  }
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

/**
 * True if this login identifier (email / phone / child username) belongs
 * to a seeded demo account (`isDemo`). The login route uses it to exempt
 * the shared pilot logins from rate limiting — they have well-known
 * credentials, so throttling them protects nothing and only locks the
 * pilot group out (worse when a shared reverse-proxy IP collapses every
 * caller into one per-IP bucket). See ADR-004 (pilot mode).
 */
export async function isSeededLoginIdentifier(identifier: string): Promise<boolean> {
  const id = identifier.trim();
  if (!id) return false;
  const user = await prisma.user.findFirst({
    where: {
      isDemo: true,
      OR: [{ email: id }, { phone: id }, { username: id.toLowerCase() }],
    },
    select: { id: true },
  });
  return user !== null;
}

/**
 * Verify credentials for an email, phone, or child-username identifier.
 *
 * Previously enumeration-safe (an unknown identifier and a wrong password
 * returned the exact same 401) — deliberately changed on direct user
 * request to name which one it was, because a real user hitting "incorrect
 * credentials" for an account that was simply never created (e.g. they
 * tried to sign in with a phone number they never actually registered)
 * had no way to tell "you mistyped the password" from "there's nothing to
 * sign into" apart. That is a real, deliberate security trade-off: an
 * attacker can now use this endpoint to test which emails/phones/usernames
 * have accounts. The mitigations that stay in place are the two rate
 * limiters in front of this (loginIpLimiter, loginIdentifierLimiter,
 * see the route handler) — they make bulk enumeration slow, not impossible.
 * If this ever needs to be enumeration-safe again, revert this one function;
 * the new OTP/reset flows below are unaffected either way since they were
 * designed enumeration-safe from the start (see authCode.ts).
 *
 * @throws HttpError 404 if no account matches the identifier at all.
 * @throws HttpError 403 if the account is suspended or deactivated.
 * @throws HttpError 401 if the identifier matches but the password is wrong.
 */
export async function login(input: LoginInput) {
  const user = await findUserByIdentifier(input.identifier);

  if (!user || !user.credentialHash) {
    throw new HttpError(404, `No ${BRAND_NAME} account found for that email, phone number, or username`);
  }
  if (user.status === "suspended") {
    throw new HttpError(403, "This account is suspended");
  }
  if (user.status === "deactivated") {
    throw new HttpError(403, "This account has been deactivated. Contact an admin to reactivate it.");
  }
  const ok = await verifyCredential(user.credentialHash, input.password);
  if (!ok) {
    throw new HttpError(401, "Incorrect password");
  }

  return toPublicUser(user, user.roles.map((r) => r.role));
}

/** Create a new DB-backed session row with an absolute expiry SESSION_TTL_DAYS out. */
export async function issueSession(userId: string) {
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  return prisma.session.create({ data: { userId, expiresAt } });
}

/** Log a session out by deleting its row — instantly invalid everywhere it's used. */
export async function revokeSession(sessionId: string) {
  // Deleting rather than marking revoked — matches the "DB-revocable session"
  // property (ADR-001): a missing row is unambiguously logged out, no status
  // field to forget to check somewhere else in the codebase.
  await prisma.session.delete({ where: { id: sessionId } }).catch(() => undefined);
}

/** Logs a user out everywhere at once — every device, every open tab. */
export async function revokeAllSessions(userId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { userId } });
}

/**
 * Full self-profile for GET /api/auth/me: the public user shape plus this
 * user's children (if a guardian) or guardian (if a child).
 * @throws HttpError 404 if the user no longer exists (e.g. deleted mid-session).
 */
export async function getUserWithRoles(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      roles: true,
      guardianOf: { include: { child: true } },
      childOf: { include: { guardian: true } },
    },
  });
  if (!user) throw new HttpError(404, "User not found");
  return {
    ...toPublicUser(user, user.roles.map((r) => r.role)),
    children: user.guardianOf.map((g) => ({ id: g.child.id, name: g.child.displayName, username: g.child.username })),
    guardian: user.childOf ? { id: user.childOf.guardian.id, name: user.childOf.guardian.displayName } : null,
  };
}

// The endpoint issueVerificationToken's own doc comment was written for
// ("a future 'resend code' endpoint") — re-issues a fresh token for every
// channel the user has a value for but hasn't verified yet. A child account
// (no email/phone, PIN-only) or an already-fully-verified adult both hit
// the "nothing to resend" 400 below rather than silently no-op-ing, so the
// UI has a real error to show instead of a button that does nothing.
export async function resendVerification(userId: string): Promise<{ resent: VerificationChannel[] }> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "User not found");

  const targets: { channel: VerificationChannel; recipient: string }[] = [];
  if (user.email && !user.emailVerifiedAt) targets.push({ channel: "email", recipient: user.email });
  if (user.phone && !user.phoneVerifiedAt) targets.push({ channel: "phone", recipient: user.phone });

  if (targets.length === 0) {
    throw new HttpError(400, "Nothing to verify — you have no unverified email or phone on file.");
  }

  await Promise.all(targets.map((t) => issueVerificationToken(userId, t.channel, t.recipient)));
  return { resent: targets.map((t) => t.channel) };
}

export interface UpdateProfileInput {
  displayName?: string;
  email?: string;
  phone?: string;
}

/**
 * Self-service profile edit (observation from live testing: nothing on the
 * account page was actually editable). `displayName` changes freely — it's
 * just a label, nothing trusts it for anything security-sensitive. Changing
 * `email`/`phone` is different: it re-opens the verification gate on that
 * channel rather than silently accepting an unproven new address/number —
 * a "verified" badge that survives an unverified change would be worse
 * than not having verification at all. Roles are deliberately not editable
 * here (that's the admin-approval application flow, not a profile field).
 * @throws HttpError 404 if the user doesn't exist (shouldn't happen for a
 *   caller with a valid session, but guards Prisma throwing something less
 *   clear if it somehow does).
 * @throws HttpError 409 if the new email/phone belongs to a different account.
 */
export async function updateProfile(userId: string, input: UpdateProfileInput) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "User not found");

  const data: Prisma.UserUpdateInput = {};
  if (input.displayName !== undefined) data.displayName = input.displayName;

  const reverify: { channel: VerificationChannel; recipient: string }[] = [];
  if (input.email !== undefined && input.email !== user.email) {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing && existing.id !== userId) throw new HttpError(409, "An account with this email already exists");
    data.email = input.email;
    data.emailVerifiedAt = null;
    reverify.push({ channel: "email", recipient: input.email });
  }
  if (input.phone !== undefined && input.phone !== user.phone) {
    const existing = await prisma.user.findUnique({ where: { phone: input.phone } });
    if (existing && existing.id !== userId) throw new HttpError(409, "An account with this phone number already exists");
    data.phone = input.phone;
    data.phoneVerifiedAt = null;
    reverify.push({ channel: "phone", recipient: input.phone });
  }

  const updated = await prisma.user.update({ where: { id: userId }, data, include: { roles: true } });
  // Same non-transactional, delivery-failure-swallowed reasoning as
  // resendVerification above — a changed email/phone is already saved
  // either way; a bounced verification send is a "request a new one" gap,
  // not a reason to fail the profile update that already succeeded.
  await Promise.all(reverify.map((r) => issueVerificationToken(userId, r.channel, r.recipient)));

  return toPublicUser(updated, updated.roles.map((r) => r.role));
}

/**
 * Self-service password change for a signed-in user — distinct from the
 * OTP-based forgot/reset flow (authCode.ts), which is for someone who
 * can't sign in at all. Requires the current password so a hijacked,
 * still-logged-in session can't be used to lock the real owner out.
 * @throws HttpError 400 if the current password doesn't match.
 */
export async function changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.credentialHash) throw new HttpError(404, "User not found");

  const ok = await verifyCredential(user.credentialHash, currentPassword);
  if (!ok) throw new HttpError(400, "Current password is incorrect");

  const credentialHash = await hashCredential(newPassword);
  await prisma.user.update({ where: { id: userId }, data: { credentialHash } });
}

/**
 * Self-service account deactivation — a soft delete, not a real
 * `prisma.user.delete`. Direct user request to replace the old hard-delete
 * flow: real deletion isn't a facility this product needs to offer
 * self-service, and losing every booking/payment/message row a person's
 * account touches is a bigger, less reversible action than "I want to stop
 * using this for now." Sets `status: "deactivated"` (blocks future logins,
 * same enforcement point as `suspended` — see login()) and revokes every
 * existing session so it takes effect immediately, not just on next login.
 * There is deliberately no self-service reactivation: getting back in
 * requires an admin explicitly setting the account active again (see
 * admin/service.ts's setUserStatus) — "the proper process", not a toggle.
 * The guardian/children guard is unchanged from the old delete flow: a
 * deactivated guardian is exactly as orphaning for their children as a
 * deleted one would have been.
 * @throws HttpError 409 if this account still has children linked to it.
 */
export async function deactivateUser(userId: string): Promise<void> {
  const guardianships = await prisma.guardianship.count({ where: { guardianId: userId } });
  if (guardianships > 0) {
    throw new HttpError(
      409,
      "This account still has children linked to it. Remove or reassign their guardianship before deactivating it."
    );
  }
  await prisma.user.update({ where: { id: userId }, data: { status: "deactivated" } });
  await revokeAllSessions(userId);
}

// Mirrors createChildAccount in the original prototype's data.js: generates
// a slug-based username and a numeric PIN, both shown to the guardian once
// at creation and never retrievable again (only the hash is stored).
/**
 * Create a child account under a guardian: generates a username + 6-digit
 * PIN (never accepted from the client — see the route handler), links the
 * Guardianship, and records implicit consent.
 * @returns `{ id, username, pin, name }` — the only time the PIN is ever
 *   available in the clear; only its argon2 hash is persisted.
 */
export async function signupChild(input: ChildSignupInput) {
  const slug =
    input.name
      .toLowerCase()
      .replace(/[^a-z]+/g, ".")
      .replace(/^\.+|\.+$/g, "") || "learner";
  const suffix = Math.floor(100 + Math.random() * 900);
  const username = `${slug}${suffix}`;
  const pin = String(Math.floor(100000 + Math.random() * 900000));
  const credentialHash = await hashCredential(pin);

  const child = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        username,
        displayName: input.name,
        credentialHash,
        roles: { create: { role: "learner" } },
      },
    });
    const guardianship = await tx.guardianship.create({
      data: {
        guardianId: input.guardianId,
        childId: created.id,
        relationship: input.relationship ?? "Parent",
      },
    });
    // Consent is implicit in the guardian completing this flow; recorded
    // explicitly here rather than inferred later from the guardianship row.
    await tx.consentRecord.create({
      data: { guardianshipId: guardianship.id, consentType: "account", granted: true },
    });
    await tx.consentRecord.create({
      data: { guardianshipId: guardianship.id, consentType: "data_processing", granted: true },
    });
    return created;
  });

  // pin is returned once, in the clear, for the guardian to save — it is
  // never stored or logged anywhere except as the argon2 hash above.
  return { id: child.id, username, pin, name: input.name };
}

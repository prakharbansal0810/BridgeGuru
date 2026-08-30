import "server-only";
import crypto from "crypto";

// JaaS (Jitsi as a Service, 8x8.vc) integration — the production fix for
// meet.jit.si's "for demo purposes only, disconnects after 5 minutes"
// embedded-call cap (that cap is enforced server-side by meet.jit.si
// itself; no client-side config option removes it). Same provider-
// abstraction shape as lib/server/notify/{emailProvider,smsProvider}.ts:
// without credentials configured, callers fall back to the plain
// meet.jit.si behavior this app already had — local dev and tests never
// need a real JaaS account.
//
// Getting credentials (one-time, done by a human in the JaaS console, not
// something this code can do for you): sign up free at
// https://jaas.8x8.vc/, create an app to get JAAS_APP_ID (looks like
// "vpaas-magic-cookie-xxxxxxxx..."), then generate an API key to get
// JAAS_API_KEY_ID (the key's "kid") and its private key
// (JAAS_PRIVATE_KEY — the full PEM, newlines escaped as \n if set via a
// single-line env var). See .env.local.example.

interface JaasConfig {
  appId: string;
  apiKeyId: string;
  privateKey: string;
}

function getJaasConfig(): JaasConfig | null {
  const appId = process.env.JAAS_APP_ID;
  const apiKeyId = process.env.JAAS_API_KEY_ID;
  const rawKey = process.env.JAAS_PRIVATE_KEY;
  if (!appId || !apiKeyId || !rawKey) return null;
  // Most hosts (Docker Compose env, .env files) can't hold a real
  // multi-line PEM in one variable without escaping — accept \n literally
  // and unescape it, rather than requiring every deployment target to
  // support a multi-line env var.
  return { appId, apiKeyId, privateKey: rawKey.replace(/\\n/g, "\n") };
}

// Hand-rolled RS256 JWT signing (header.payload.signature, base64url,
// via Node's built-in crypto) rather than a new `jsonwebtoken` dependency
// — this is the one thing that library does that a few lines of crypto
// don't already cover, matching this codebase's existing preference for
// small hand-rolled pieces over a dependency for one call site (see
// lib/server/rateLimit.ts's own reasoning for the same tradeoff).
function base64url(input: Buffer | string): string {
  return Buffer.from(input as string).toString("base64url");
}

function signJwtRS256(payload: Record<string, unknown>, config: JaasConfig): string {
  const header = { alg: "RS256", typ: "JWT", kid: config.apiKeyId };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const signature = crypto.sign("RSA-SHA256", Buffer.from(signingInput), config.privateKey);
  return `${signingInput}.${base64url(signature)}`;
}

export interface VideoAccess {
  domain: string;
  /** The room name to hand to JitsiMeetExternalAPI — "<appId>/<room>" for JaaS, just "<room>" otherwise. */
  roomName: string;
  jwt: string | null;
  /**
   * Which video backend this call uses:
   *  - "jaas"        — 8x8 JaaS (JWT auth, no time cap): full production setup.
   *  - "self_hosted" — a Jitsi instance the operator runs (VIDEO_JITSI_DOMAIN): no time cap.
   *  - "public_demo" — meet.jit.si: works, but drops embedded calls after ~5 minutes.
   * The join page warns the user on "public_demo".
   */
  mode: "jaas" | "self_hosted" | "public_demo";
}

/** The fallback (non-JaaS) Jitsi domain: a self-hosted instance if configured, else meet.jit.si. */
function fallbackDomain(): { domain: string; mode: "self_hosted" | "public_demo" } {
  const custom = process.env.VIDEO_JITSI_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (custom && custom !== "meet.jit.si") return { domain: custom, mode: "self_hosted" };
  return { domain: "meet.jit.si", mode: "public_demo" };
}

/**
 * Mints the domain/room/JWT to embed a specific room for a specific
 * caller. Falls back to plain meet.jit.si (no JWT) when JaaS isn't
 * configured — see this module's header comment.
 * @param room - the app's own unguessable internal room name (see
 *   roomAccess.ts's videoRoomName) — never the user-facing display name.
 * @param userName - shown to other participants in the call.
 * @param isModerator - JaaS grants moderator controls (mute others, etc.)
 *   based on this claim; mirrors the same instructor-vs-learner check
 *   roomAccess.ts already made to decide whether to mint a token at all.
 */
export function mintVideoAccess(room: string, userName: string, isModerator: boolean): VideoAccess {
  const config = getJaasConfig();
  if (!config) {
    const { domain, mode } = fallbackDomain();
    return { domain, roomName: room, jwt: null, mode };
  }

  const now = Math.floor(Date.now() / 1000);
  const jwt = signJwtRS256(
    {
      aud: "jitsi",
      iss: "chat",
      sub: config.appId,
      room,
      exp: now + 2 * 60 * 60, // 2 hours — a class is never that long; generous rather than exact
      nbf: now - 10,
      context: {
        user: { name: userName, moderator: isModerator ? "true" : "false" },
        features: { livestreaming: "false", recording: "false", transcription: "false", "outbound-call": "false" },
      },
    },
    config
  );

  return { domain: "8x8.vc", roomName: `${config.appId}/${room}`, jwt, mode: "jaas" };
}

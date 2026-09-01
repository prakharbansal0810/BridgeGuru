import { afterEach, beforeEach, describe, expect, it } from "vitest";
import crypto from "crypto";
import { mintVideoAccess } from "@/lib/server/video/jaasProvider";

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  delete process.env.JAAS_APP_ID;
  delete process.env.JAAS_API_KEY_ID;
  delete process.env.JAAS_PRIVATE_KEY;
  delete process.env.VIDEO_JITSI_DOMAIN;
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("mintVideoAccess", () => {
  it("falls back to meet.jit.si (public_demo) with no jwt when nothing is configured", () => {
    const result = mintVideoAccess("room123", "Alice", true);
    expect(result).toEqual({ domain: "meet.jit.si", roomName: "room123", jwt: null, mode: "public_demo" });
  });

  it("uses a self-hosted Jitsi domain (no time cap) when VIDEO_JITSI_DOMAIN is set", () => {
    process.env.VIDEO_JITSI_DOMAIN = "https://meet.example.org/";
    const result = mintVideoAccess("room123", "Alice", true);
    expect(result).toEqual({ domain: "meet.example.org", roomName: "room123", jwt: null, mode: "self_hosted" });
  });

  it("VIDEO_JITSI_DOMAIN of meet.jit.si is still treated as the public demo", () => {
    process.env.VIDEO_JITSI_DOMAIN = "meet.jit.si";
    expect(mintVideoAccess("room123", "Alice", true).mode).toBe("public_demo");
  });

  it("falls back even if only some of the three JaaS env vars are set", () => {
    process.env.JAAS_APP_ID = "vpaas-magic-cookie-test";
    // JAAS_API_KEY_ID and JAAS_PRIVATE_KEY deliberately left unset.
    const result = mintVideoAccess("room123", "Alice", true);
    expect(result.domain).toBe("meet.jit.si");
    expect(result.jwt).toBeNull();
    expect(result.mode).toBe("public_demo");
  });

  it("mints a verifiable RS256 JWT with the right claims once JaaS is fully configured", () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs1", format: "pem" },
    });
    process.env.JAAS_APP_ID = "vpaas-magic-cookie-test";
    process.env.JAAS_API_KEY_ID = "test-kid";
    process.env.JAAS_PRIVATE_KEY = privateKey;

    const result = mintVideoAccess("room123", "Alice", true);

    expect(result.domain).toBe("8x8.vc");
    // AppID-prefixed — this is what JitsiMeetExternalAPI's roomName option needs for a JaaS tenant.
    expect(result.roomName).toBe("vpaas-magic-cookie-test/room123");
    expect(result.jwt).toBeTruthy();

    const [headerB64, payloadB64, sigB64] = result.jwt!.split(".");
    const header = JSON.parse(Buffer.from(headerB64, "base64url").toString());
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString());

    expect(header).toEqual({ alg: "RS256", typ: "JWT", kid: "test-kid" });
    expect(payload.aud).toBe("jitsi");
    expect(payload.iss).toBe("chat");
    expect(payload.sub).toBe("vpaas-magic-cookie-test");
    // Unprefixed — the JWT's own `room` claim is the app's internal room name, not the AppID-prefixed one.
    expect(payload.room).toBe("room123");
    expect(payload.context.user.name).toBe("Alice");
    expect(payload.context.user.moderator).toBe("true");
    expect(payload.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));

    // The signature actually verifies against the matching public key —
    // proves this isn't just JSON that happens to look like a JWT.
    const signingInput = `${headerB64}.${payloadB64}`;
    const verified = crypto.verify(
      "RSA-SHA256",
      Buffer.from(signingInput),
      publicKey,
      Buffer.from(sigB64, "base64url")
    );
    expect(verified).toBe(true);
  });

  it("sets moderator to false for a non-moderator", () => {
    const { privateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs1", format: "pem" },
    });
    process.env.JAAS_APP_ID = "vpaas-magic-cookie-test";
    process.env.JAAS_API_KEY_ID = "test-kid";
    process.env.JAAS_PRIVATE_KEY = privateKey;

    const result = mintVideoAccess("room123", "Bob", false);
    const payloadB64 = result.jwt!.split(".")[1];
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString());
    expect(payload.context.user.moderator).toBe("false");
  });

  it("unescapes a \\n-escaped private key (for single-line env var storage)", () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs1", format: "pem" },
    });
    process.env.JAAS_APP_ID = "vpaas-magic-cookie-test";
    process.env.JAAS_API_KEY_ID = "test-kid";
    process.env.JAAS_PRIVATE_KEY = privateKey.replace(/\n/g, "\\n");

    const result = mintVideoAccess("room123", "Alice", true);
    const [headerB64, payloadB64, sigB64] = result.jwt!.split(".");
    const signingInput = `${headerB64}.${payloadB64}`;
    const verified = crypto.verify(
      "RSA-SHA256",
      Buffer.from(signingInput),
      publicKey,
      Buffer.from(sigB64, "base64url")
    );
    expect(verified).toBe(true);
  });
});

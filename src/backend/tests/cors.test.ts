import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";

const app = createApp();

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("CORS policy", () => {
  it("sets Access-Control-Allow-Origin for an allowed origin", async () => {
    const res = await request(app)
      .options("/auth/me")
      .set("Origin", "http://localhost:8901")
      .set("Access-Control-Request-Method", "GET");

    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:8901");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("omits Access-Control-Allow-Origin for a disallowed origin", async () => {
    const res = await request(app)
      .options("/auth/me")
      .set("Origin", "http://evil.example.com")
      .set("Access-Control-Request-Method", "GET");

    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("refuses to start in production with CORS_ORIGINS unset", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CORS_ORIGINS", "");

    // createApp() throws synchronously (see app.ts's resolveAllowedOrigins) —
    // isolate the fresh import so we don't disturb the module-level `app`
    // this file's other tests use.
    vi.resetModules();
    const { createApp: createAppFresh } = await import("../src/app");
    expect(() => createAppFresh()).toThrow(/CORS_ORIGINS must be set in production/);
  });
});

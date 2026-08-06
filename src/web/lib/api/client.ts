/**
 * BridgeGuru API — low-level fetch wrapper (Stage A).
 *
 * Ported from src/frontend/screens/shared/api.js. Every call goes straight
 * to the real Express/Prisma backend (src/backend) with
 * `credentials: "include"` so the httpOnly session cookie travels — this
 * layer never touches a token or password after signup/login hands off to
 * that cookie. See docs/founder-book/ADR-002-frontend-nextjs.md: Stage A is
 * "Next.js calls the existing Express API over fetch, same as the legacy
 * frontend did" — this file is that contract, just typed.
 *
 * BASE_URL comes from NEXT_PUBLIC_API_URL (see .env.local.example) rather
 * than the legacy same-host-port-4000 auto-detection, since Next.js already
 * has a standard env-var convention for this.
 */

export const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/** Thrown by request() for any non-2xx response; carries the parsed error body. */
export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, body: unknown) {
    const message =
      body && typeof body === "object" && "error" in body && typeof (body as { error?: unknown }).error === "string"
        ? (body as { error: string }).error
        : `Request failed (${status})`;
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE_URL + path, {
    method,
    credentials: "include",
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null as T; // no-content responses (logout, attendance mark)

  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, json);
  return json as T;
}

export const get = <T>(path: string) => request<T>("GET", path);
export const post = <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {});
export const patch = <T>(path: string, body?: unknown) => request<T>("PATCH", path, body ?? {});

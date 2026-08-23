/**
 * BridgeGuru API — low-level fetch wrapper.
 *
 * Stage B: the API is this same app's Route Handlers (app/api/*, backed by
 * lib/server/*) — same origin, so BASE_URL is just "/api" and
 * `credentials: "include"` (kept for parity/safety) doesn't even need to
 * cross an origin boundary anymore. See
 * docs/founder-book/ADR-002-frontend-nextjs.md.
 */

export const BASE_URL = "/api";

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
export const put = <T>(path: string, body?: unknown) => request<T>("PUT", path, body ?? {});
export const del = <T>(path: string) => request<T>("DELETE", path);

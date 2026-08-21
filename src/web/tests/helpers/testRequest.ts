/**
 * Stage B test harness — replaces supertest+Express with direct Route
 * Handler invocation, per the decided approach: construct a NextRequest,
 * call the exported GET/POST/PATCH function from app/api/**\/route.ts
 * directly (with a Promise<params> matching Next's own ctx shape), and
 * inspect the returned Response. No listening socket, no supertest.
 *
 * The route table below is built once by walking app/api on disk and
 * dynamically importing every route.ts — so it stays in sync with the
 * actual API surface without hand-maintained path strings duplicating
 * Next's own folder-based routing.
 *
 * request(...) mimics just the slice of supertest's fluent API this suite
 * actually uses (.get/.post/.patch/.options, .send, .set, .query, and
 * being awaitable) so ported test files needed no changes beyond their
 * two import lines.
 */
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";

const API_DIR = path.resolve(__dirname, "../../app/api");

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

interface RouteEntry {
  regex: RegExp;
  paramNames: string[];
  handlers: Partial<Record<string, Handler>>;
  /** Per-segment kinds, 0 = static and 1 = dynamic — drives match precedence below. */
  kinds: number[];
}

/**
 * Orders routes the way Next's own router resolves them: at the first
 * segment where two routes differ, a static segment wins over a dynamic
 * one. Without this, `/api/payments/me` could be captured by
 * `/api/payments/[paymentId]` purely because `[` sorts before `m` in
 * readdir order, and the static route would become unreachable — which is
 * exactly what happened when the payment-status route was added.
 */
function byStaticFirst(a: RouteEntry, b: RouteEntry): number {
  const len = Math.min(a.kinds.length, b.kinds.length);
  for (let i = 0; i < len; i++) {
    if (a.kinds[i] !== b.kinds[i]) return a.kinds[i] - b.kinds[i];
  }
  return a.kinds.length - b.kinds.length;
}

function walk(dir: string, urlPrefix: string, out: { file: string; url: string }[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const seg = entry.name;
      const urlSeg = seg.startsWith("[") && seg.endsWith("]") ? `:${seg.slice(1, -1)}` : seg;
      walk(path.join(dir, entry.name), `${urlPrefix}/${urlSeg}`, out);
    } else if (entry.name === "route.ts") {
      out.push({ file: path.join(dir, entry.name), url: urlPrefix || "/" });
    }
  }
}

let routesPromise: Promise<RouteEntry[]> | null = null;

function loadRoutes(): Promise<RouteEntry[]> {
  if (!routesPromise) {
    routesPromise = (async () => {
      const files: { file: string; url: string }[] = [];
      walk(API_DIR, "", files);
      const routes: RouteEntry[] = [];
      for (const { file, url } of files) {
        const mod = await import(file);
        const paramNames: string[] = [];
        const kinds: number[] = [];
        const regexStr = url
          .split("/")
          .map((seg) => {
            if (seg.startsWith(":")) {
              paramNames.push(seg.slice(1));
              kinds.push(1);
              return "([^/]+)";
            }
            kinds.push(0);
            return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          })
          .join("/");
        const handlers: Partial<Record<string, Handler>> = {};
        for (const m of ["GET", "POST", "PATCH", "PUT", "DELETE"]) {
          if (typeof mod[m] === "function") handlers[m] = mod[m];
        }
        routes.push({ regex: new RegExp(`^${regexStr}$`), paramNames, handlers, kinds });
      }
      routes.sort(byStaticFirst);
      return routes;
    })();
  }
  return routesPromise;
}

export interface TestResponse {
  status: number;
  // supertest's Response.body is typed `any` (its shape is whatever each
  // endpoint happens to return) — test files access res.body.whatever
  // freely, matching that, not `unknown`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  headers: Record<string, string | string[]>;
}

async function toTestResponse(res: Response): Promise<TestResponse> {
  const headers: Record<string, string | string[]> = {};
  res.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "set-cookie") headers[key.toLowerCase()] = value;
  });
  const getSetCookie = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const setCookie = typeof getSetCookie === "function" ? getSetCookie.call(res.headers) : [];
  if (setCookie.length) headers["set-cookie"] = setCookie;

  const text = await res.text();
  let body: unknown = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: res.status, body, headers };
}

class TestRequestBuilder implements PromiseLike<TestResponse> {
  private _headers: Record<string, string> = {};
  private _query: Record<string, string> = {};
  private _body: unknown;

  constructor(
    private method: string,
    private urlPath: string
  ) {}

  set(key: string, value: string): this {
    this._headers[key] = value;
    return this;
  }

  send(body: unknown): this {
    this._body = body;
    return this;
  }

  query(q: Record<string, unknown>): this {
    for (const [k, v] of Object.entries(q)) this._query[k] = String(v);
    return this;
  }

  private async execute(): Promise<TestResponse> {
    const routes = await loadRoutes();
    const qs = new URLSearchParams(this._query).toString();
    const url = `http://localhost:3000/api${this.urlPath}${qs ? `?${qs}` : ""}`;

    const headers = new Headers(this._headers);
    let bodyInit: string | undefined;
    if (this._body !== undefined) {
      bodyInit = JSON.stringify(this._body);
      if (!headers.has("content-type")) headers.set("content-type", "application/json");
    }

    const method = this.method.toUpperCase();
    const req = new NextRequest(url, { method, headers, body: bodyInit });

    // OPTIONS has no CORS preflight equivalent post-Stage B (same-origin) —
    // no route ever registers an OPTIONS handler, so this always 404s,
    // matching "no CORS policy to test anymore" rather than a bug.
    for (const route of routes) {
      const match = route.regex.exec(this.urlPath);
      const handler = match && route.handlers[method];
      if (match && handler) {
        const params: Record<string, string> = {};
        route.paramNames.forEach((name, i) => {
          params[name] = decodeURIComponent(match[i + 1]);
        });
        const res = await handler(req, { params: Promise.resolve(params) });
        return toTestResponse(res);
      }
    }
    return { status: 404, body: { error: "Not Found" }, headers: {} };
  }

  then<TResult1 = TestResponse, TResult2 = never>(
    onfulfilled?: ((value: TestResponse) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export function request(_ignored?: unknown) {
  return {
    get: (p: string) => new TestRequestBuilder("GET", p),
    post: (p: string) => new TestRequestBuilder("POST", p),
    patch: (p: string) => new TestRequestBuilder("PATCH", p),
    put: (p: string) => new TestRequestBuilder("PUT", p),
    delete: (p: string) => new TestRequestBuilder("DELETE", p),
    options: (p: string) => new TestRequestBuilder("OPTIONS", p),
  };
}

import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { logger } from "./logger";

// Stage B: the Route Handler equivalent of src/backend's
// middleware/errorHandler.ts + app.ts's pino-http request logging, folded
// into one wrapper since Next.js Route Handlers have no middleware chain
// to hang a separate error handler off of the way Express did.

export class HttpError extends Error {
  status: number;
  // Extra JSON fields merged alongside `error` in the response — e.g. the
  // content filter's {violations, suggested} payload (see
  // messaging/contentFilter.ts) needs to hand structured data back to the
  // client, not just a message string. Optional and empty for every other
  // HttpError site in the codebase.
  extra?: Record<string, unknown>;
  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

type RouteHandler<P> = (req: NextRequest, ctx: { params: Promise<P> }) => Promise<NextResponse>;

/**
 * Wraps a Route Handler with the same error-to-JSON mapping
 * src/backend/src/middleware/errorHandler.ts had (HttpError → its own
 * status/message, ZodError → 400 + flattened details, anything else → a
 * logged 500), plus one structured log line per request — the Route
 * Handler equivalent of pino-http's per-request access log.
 */
export function withRoute<P = Record<string, string>>(handler: RouteHandler<P>): RouteHandler<P> {
  return async (req, ctx) => {
    const start = Date.now();
    let res: NextResponse;
    try {
      res = await handler(req, ctx);
    } catch (err) {
      res = toErrorResponse(err);
    }
    logRequest(req, res.status, start);
    return res;
  };
}

function toErrorResponse(err: unknown): NextResponse {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message, ...(err.extra ?? {}) }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json({ error: "Invalid request", details: err.flatten() }, { status: 400 });
  }
  // An error that reached here is unexpected (every anticipated failure is
  // an HttpError or a ZodError, handled above) — always worth a real error
  // log line, not just the info-level access log below.
  logger.error({ err }, "Unhandled error");
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

function logRequest(req: NextRequest, status: number, start: number): void {
  if (process.env.NODE_ENV === "test") return; // signal-to-noise in `npm test` output, same as app.ts's old NODE_ENV!=="test" guard
  const { pathname } = new URL(req.url);
  if (pathname === "/api/health") return; // uptime checks can be frequent; skip spamming the log at normal volume
  logger.info({ method: req.method, path: pathname, status, responseTime: Date.now() - start }, "request completed");
}

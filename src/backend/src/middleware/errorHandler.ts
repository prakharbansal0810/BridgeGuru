import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { logger } from "../logger";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Centralised error handler — every route's async errors funnel here via the
// asyncHandler wrapper below, so no route repeats its own try/catch boilerplate.
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: "Invalid request", details: err.flatten() });
    return;
  }
  // An error that reached here is unexpected (every anticipated failure is
  // an HttpError or a ZodError, handled above) — always worth a real error
  // log line, not the info-level access log pino-http already wrote for
  // this request.
  logger.error({ err }, "Unhandled error");
  res.status(500).json({ error: "Internal server error" });
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };
}

// req.params values are typed string | undefined under noUncheckedIndexedAccess
// even for a segment the route requires (e.g. "/:id") — Express guarantees
// it's present at runtime if the route matched, but TypeScript can't know
// that from the path string. This is the one-line narrowing every route
// with a path param needs, instead of repeating the same `if (!x) throw`.
export function requireParam(req: Request, name: string): string {
  const value = req.params[name];
  if (!value) throw new HttpError(400, `Missing required URL parameter: ${name}`);
  return value;
}

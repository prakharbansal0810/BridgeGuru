import cookieParser from "cookie-parser";
import cors from "cors";
import express, { Express } from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { logger } from "./logger";
import { errorHandler } from "./middleware/errorHandler";
import { attachSession } from "./middleware/session";
import { adminRouter } from "./modules/admin/routes";
import { bookingRouter } from "./modules/booking/routes";
import { authRouter } from "./modules/identity/routes";
import { marketplaceRouter } from "./modules/marketplace/routes";
import { paymentsRouter } from "./modules/payments/routes";
import { videoRouter } from "./modules/video/routes";

// A credentialed CORS policy (credentials: true) that falls back to
// allow-all is a real hole — any site could ride a visitor's session cookie
// to this API. In production, an empty CORS_ORIGINS is refused outright
// rather than silently defaulting to something permissive; in development,
// it defaults to the prototype's own dev server rather than a wildcard, so
// "forgot to set the env var" fails safe in both environments instead of
// failing open in one of them.
function resolveAllowedOrigins(): string[] {
  const configured = (process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  if (configured.length) return configured;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "CORS_ORIGINS must be set in production — refusing to start with an undefined CORS policy."
    );
  }

  return ["http://localhost:3000", "http://localhost:8901"]; // src/web (Next.js dev) + src/frontend/screens' legacy python http.server
}

export function createApp(): Express {
  const app = express();

  // Standard security headers (X-Content-Type-Options, X-Frame-Options,
  // a conservative default CSP, etc.) — this is an API, not a page-serving
  // server, so most of what helmet sets is belt-and-braces rather than
  // load-bearing; CORS above is what actually gates who can call this API.
  // crossOriginResourcePolicy relaxed to "cross-origin" because the whole
  // point of this API is being called from a different origin (the static
  // frontend) — helmet's default ("same-origin") would block that.
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

  // One structured JSON log line per request (method, path, status, response
  // time) — silenced during automated tests (NODE_ENV=test) purely for
  // signal-to-noise in `npm test` output, and skips /health so uptime
  // checks (which can be frequent) don't spam the log at normal volume.
  if (process.env.NODE_ENV !== "test") {
    app.use(
      pinoHttp({
        logger,
        autoLogging: { ignore: (req) => req.url === "/health" },
      })
    );
  }

  app.use(
    cors({
      origin: resolveAllowedOrigins(),
      credentials: true, // session cookie must ride cross-origin requests from the static prototype
    })
  );
  app.use(express.json());
  app.use(cookieParser());
  // Global: every router below needs req.user, not just /auth.
  app.use(attachSession);

  app.get("/health", (_req, res) => {
    res.json({ ok: true, service: "bridgeos-backend" });
  });

  app.use("/auth", authRouter);
  app.use("/", marketplaceRouter); // /instructors, /hosts
  app.use("/", bookingRouter); // /instructors/:id/bookings, /hosts/:id/bookings, /learners/me/sessions
  app.use("/", videoRouter); // /instructors/:id/occurrences/:slotIndex/:date/join
  app.use("/", paymentsRouter); // /payments/*, /instructors/me/earnings, /hosts/me/earnings
  app.use("/admin", adminRouter);

  // Must be registered last — Express routes errors here by arity (4 args).
  app.use(errorHandler);

  return app;
}

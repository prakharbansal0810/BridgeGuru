import "server-only";
import pino from "pino";

// Structured logging — ported verbatim from src/backend/src/logger.ts. A
// single pino instance, JSON lines in production (the shape any real log
// aggregator expects), pretty-printed and colorized in development.
// LOG_LEVEL is env-configurable (default "info").
const isProd = process.env.NODE_ENV === "production";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  transport: isProd
    ? undefined
    : {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" },
      },
});

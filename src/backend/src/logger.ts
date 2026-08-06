// Milestone 5: structured logging. Every other module that used to call
// console.log/console.error directly now goes through this — a single
// pino instance, JSON lines in production (the shape any real log
// aggregator — CloudWatch, Datadog, a plain `docker logs | jq` — expects),
// pretty-printed and colorized in development for readability at a
// terminal. LOG_LEVEL is env-configurable (default "info") for turning up
// verbosity on a production incident without a redeploy.
import pino from "pino";

const isProd = process.env.NODE_ENV === "production";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  // pino-pretty is a devDependency-shaped concern (it reformats, doesn't
  // change what's logged) — only engaged outside production so prod never
  // pays its formatting cost or depends on it being installed at all.
  transport: isProd
    ? undefined
    : {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" },
      },
});

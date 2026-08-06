import "dotenv/config";
import { createApp } from "./app";
import { logger } from "./logger";

const port = Number(process.env.PORT ?? 4000);
const app = createApp();

const server = app.listen(port, () => {
  logger.info({ port, env: process.env.NODE_ENV ?? "development" }, "bridgeos-backend listening");
});

// A container orchestrator (Docker, Kubernetes, a PaaS) sends SIGTERM to
// ask a process to shut down, then SIGKILLs it after a grace period if it
// hasn't. Without this handler, in-flight requests get dropped mid-response
// on every deploy/restart instead of finishing first — the difference
// between "the class-booking request failed for no reason" and "it just
// took an extra second because a new version was rolling out".
function shutdown(signal: string): void {
  logger.info({ signal }, "Shutting down");
  server.close((err) => {
    if (err) {
      logger.error({ err }, "Error during shutdown");
      process.exit(1);
    }
    process.exit(0);
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

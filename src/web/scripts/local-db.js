// Local PostgreSQL for development, without Docker or Homebrew.
//
// Why this exists: this project's documented path is `docker compose up -d`
// (docker-compose.yml) or a Homebrew-installed Postgres 16. On this
// particular machine neither is reliably available — Docker isn't
// installed, and Homebrew here falls back to compiling from source (slow,
// prone to lock collisions) instead of using prebuilt bottles. This script
// gets a real Postgres 16 running via `embedded-postgres`, which downloads
// an official prebuilt binary directly — the same fix that solved Node.js
// install trouble on this machine (nvm instead of Homebrew, same idea).
//
// This is a real, permanent option, not a hack: same Postgres 16, same
// wire protocol, same credentials as docker-compose.yml. Use whichever of
// the three (Docker / Homebrew / this) is easiest on your machine.
//
// Usage:
//   node scripts/local-db.js start   (default)
//   node scripts/local-db.js stop
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const EmbeddedPostgres = require("embedded-postgres").default;

const dataDir = path.join(__dirname, "..", ".localdb", "pgdata");
const command = process.argv[2] || "start";
// embedded-postgres's own .stop() only works on the exact instance object
// that called .start() — calling it from a freshly constructed instance
// (i.e. a separate `node scripts/local-db.js stop` invocation, which is
// the only way this command is ever actually run) silently no-ops, leaving
// the real server running. pg_ctl reads postmaster.pid from the data
// directory itself, so it works regardless of which process started it —
// found this the hard way when a server survived hours past a "stopped" log line.
function pgCtlPath() {
  const platformDir = fs
    .readdirSync(path.join(__dirname, "..", "node_modules", "@embedded-postgres"))
    .find((d) => !d.startsWith("."));
  return path.join(__dirname, "..", "node_modules", "@embedded-postgres", platformDir, "native", "bin", "pg_ctl");
}

function buildInstance() {
  return new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "bridgeguru",
    password: "bridgeguru_dev",
    port: 5432,
    persistent: true,
  });
}

async function start() {
  fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const alreadyInitialised = fs.existsSync(dataDir) && fs.readdirSync(dataDir).length > 0;
  const pg = buildInstance();

  // initdb refuses to run against a non-empty directory — only the first
  // start on a fresh machine needs it; every later start just boots the
  // existing cluster, preserving whatever data is already there.
  if (!alreadyInitialised) {
    await pg.initialise();
  }
  await pg.start();
  if (!alreadyInitialised) {
    await pg.createDatabase("bridgeguru");
  }
  console.log("Postgres 16 ready on localhost:5432 (db: bridgeguru). Leave this running; Ctrl+C to stop.");
}

async function stop() {
  if (!fs.existsSync(path.join(dataDir, "postmaster.pid"))) {
    console.log("Postgres is not running (no postmaster.pid found).");
    return;
  }
  execFileSync(pgCtlPath(), ["stop", "-D", dataDir, "-m", "fast"], { stdio: "inherit" });
  console.log("Postgres stopped.");
}

(command === "stop" ? stop() : start()).catch((err) => {
  console.error(err);
  process.exit(1);
});

// Vitest setupFiles: runs inside each test worker, before that worker's
// test files are imported — this is what makes process.env.DATABASE_URL
// (and everything else lib/server/db.ts etc. read at import time) point at
// the test database by the time those modules actually load.
import path from "path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(__dirname, "../.env.test"), override: true });

// Last-resort safety net: every helper in this test suite that truncates or
// deletes data checks this too, but asserting it once at worker startup
// means a misconfigured .env.test fails immediately and loudly instead of
// quietly truncating whatever database DATABASE_URL happens to point at.
if (!process.env.DATABASE_URL?.includes("bridgeguru_test")) {
  throw new Error(
    `Refusing to run tests: DATABASE_URL does not look like the test database (${process.env.DATABASE_URL}).`
  );
}

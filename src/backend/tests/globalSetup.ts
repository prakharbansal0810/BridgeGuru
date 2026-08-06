// Vitest globalSetup: runs once, in its own process, before any test file.
// Ensures bridgeos_test exists and has the current schema applied, so
// individual test files can assume a ready, up-to-date database.
import { execSync } from "child_process";
import path from "path";
import dotenv from "dotenv";
import { Client } from "pg";

const envPath = path.resolve(__dirname, "../.env.test");
dotenv.config({ path: envPath });

const TEST_DB_NAME = "bridgeos_test";

function adminConnectionString(): string {
  const url = new URL(process.env.DATABASE_URL as string);
  url.pathname = "/bridgeos"; // connect to the main dev DB just to issue CREATE DATABASE
  return url.toString();
}

export async function setup(): Promise<void> {
  const admin = new Client({ connectionString: adminConnectionString() });
  await admin.connect();
  const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [TEST_DB_NAME]);
  if (rowCount === 0) {
    // Identifiers can't be parameterised — TEST_DB_NAME is a fixed literal
    // above, never user input, so this is safe.
    await admin.query(`CREATE DATABASE ${TEST_DB_NAME}`);
    // eslint-disable-next-line no-console
    console.log(`[tests] created ${TEST_DB_NAME}`);
  }
  await admin.end();

  execSync("npx prisma migrate deploy", {
    cwd: path.resolve(__dirname, ".."),
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
    stdio: "inherit",
  });
}

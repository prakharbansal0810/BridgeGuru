import { prisma } from "@/lib/server/db";

// Truncates every identity table between tests so each test starts from a
// clean slate without needing to track and delete exactly what it created.
// Guarded twice (here and in tests/setup.ts) against ever running outside
// the test database — TRUNCATE has no undo.
export async function resetDb(): Promise<void> {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("bridgeguru_test")) {
    throw new Error(`resetDb() refused to run against non-test DATABASE_URL: ${url}`);
  }
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      cron_runs,
      webhook_events,
      payments,
      attendance,
      bookings,
      host_bookings,
      auth_codes,
      verification_tokens,
      verification_applications,
      instructor_profiles,
      host_profiles,
      consent_records,
      guardianships,
      sessions,
      role_grants,
      users,
      fees,
      regions
    RESTART IDENTITY CASCADE
  `);
}

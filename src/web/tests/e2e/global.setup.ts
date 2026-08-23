import argon2 from "argon2";
import { PrismaClient } from "@prisma/client";
import { setup as prepareTestDatabase } from "../globalSetup";

export const E2E_PASSWORD = "e2e-password-123";
export const E2E_LEARNER_EMAIL = "learner-browser-test@example.invalid";
export const E2E_INSTRUCTOR_EMAIL = "instructor-browser-test@example.invalid";
export const E2E_LEARNER_NAME = "Browser Test Learner";
export const E2E_INSTRUCTOR_NAME = "Browser Test Instructor";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function localDateDaysAgo(days: number): { iso: string; date: Date; weekday: typeof WEEKDAYS[number] } {
  const value = new Date();
  value.setHours(12, 0, 0, 0);
  value.setDate(value.getDate() - days);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  const iso = `${year}-${month}-${day}`;
  return {
    iso,
    date: new Date(`${iso}T12:00:00.000Z`),
    weekday: WEEKDAYS[value.getDay()],
  };
}

export default async function globalSetup(): Promise<void> {
  await prepareTestDatabase();
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (!databaseUrl.includes("bridgeguru_test")) {
    throw new Error(`E2E setup refused to reset a non-test database: ${databaseUrl}`);
  }

  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    await prisma.$executeRawUnsafe("TRUNCATE TABLE users, regions RESTART IDENTITY CASCADE");

    const credentialHash = await argon2.hash(E2E_PASSWORD, { type: argon2.argon2id });
    const [learner, instructor] = await Promise.all([
      prisma.user.create({
        data: {
          email: E2E_LEARNER_EMAIL,
          displayName: E2E_LEARNER_NAME,
          credentialHash,
          emailVerifiedAt: new Date(),
          roles: { create: { role: "learner" } },
        },
      }),
      prisma.user.create({
        data: {
          email: E2E_INSTRUCTOR_EMAIL,
          displayName: E2E_INSTRUCTOR_NAME,
          credentialHash,
          emailVerifiedAt: new Date(),
          roles: { create: { role: "instructor" } },
        },
      }),
    ]);

    const completed = localDateDaysAgo(7);
    await prisma.instructorProfile.create({
      data: {
        userId: instructor.id,
        city: "Chennai",
        timezone: "IST",
        languages: "English",
        credential: "Synthetic browser-test instructor",
        bio: "A deterministic profile used only by the isolated browser suite.",
        levels: ["beginner"],
        scheduleFrom: new Date("2020-01-01T12:00:00.000Z"),
        scheduleTo: new Date("2099-12-31T12:00:00.000Z"),
        slots: [{ day: completed.weekday, start: 9, end: 10, fmt: "1to1", cap: 1, enrolled: 1 }],
        rates: [{ region: "IN", one: 1000, grp: 500 }],
      },
    });
    await prisma.booking.create({
      data: {
        learnerId: learner.id,
        instructorId: instructor.id,
        slotIndices: [0],
        format: "1to1",
        perWeek: 1,
        termMonths: 1,
        totalSessions: 4,
        paymentMethod: "E2E fixture",
        region: "IN",
        startDate: completed.date,
        status: "active",
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}

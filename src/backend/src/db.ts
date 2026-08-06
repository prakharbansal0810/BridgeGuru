import { PrismaClient } from "@prisma/client";

// Single Prisma client for the whole process (Prisma's own recommendation —
// re-instantiating per request exhausts Postgres connections under load).
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});

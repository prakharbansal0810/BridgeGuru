import "server-only";
import { PrismaClient } from "@prisma/client";

// Single Prisma client for the whole process (Prisma's own recommendation —
// re-instantiating per request exhausts Postgres connections under load).
// Ported verbatim from src/backend/src/db.ts.
//
// Next.js dev mode hot-reloads route-handler modules on every save, which
// would otherwise instantiate a fresh PrismaClient (and a fresh connection
// pool) each time — the standard Next.js+Prisma fix is to cache the client
// on `globalThis` in development so hot reload reuses the same instance.
// Production doesn't hot-reload, so it just creates one and never touches
// globalThis.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

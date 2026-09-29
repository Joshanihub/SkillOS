/**
 * SkillOS Labs Inc Platform — Prisma Client Singleton
 *
 * Standard Next.js pattern: reuse the PrismaClient instance
 * across hot-reloads in development to avoid exhausting connections.
 */

import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

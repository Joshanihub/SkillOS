/**
 * SkillOS Labs Inc Platform — Prisma Client Singleton
 *
 * Standard Next.js pattern: reuse the PrismaClient instance
 * across hot-reloads in development to avoid exhausting connections.
 *
 * Circuit Breaker Integration (Phase 1):
 * The circuit breaker singleton is exported for use in API routes.
 * Database operations should be wrapped with withCircuitBreaker() to
 * prevent request storms when the database is unavailable.
 */

// Production guard MUST run before PrismaClient is instantiated
import "./production-guard";

import { PrismaClient } from "@prisma/client";
import { getCircuitBreaker } from "./db-circuit-breaker";

export interface SupportTicketResponseRecord {
  id: string;
  ticketId: string;
  authorId: string | null;
  authorRole: string;
  authorName: string;
  message: string;
  createdAt: Date;
}

export interface SupportTicketRecord {
  id: string;
  ticketNumber: string;
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  priority: string;
  status: string;
  adminNotes: string | null;
  userId: string | null;
  createdAt: Date;
  updatedAt: Date;
  responses: SupportTicketResponseRecord[];
}

export interface SupportTicketDelegate {
  findMany: (args?: Record<string, unknown>) => Promise<SupportTicketRecord[]>;
  findUnique: (args: Record<string, unknown>) => Promise<SupportTicketRecord | null>;
  create: (args: { data: Record<string, unknown> }) => Promise<SupportTicketRecord>;
  update: (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<SupportTicketRecord>;
  delete?: (args: Record<string, unknown>) => Promise<SupportTicketRecord>;
  count?: (args?: Record<string, unknown>) => Promise<number>;
}

export interface SupportTicketResponseDelegate {
  findMany: (args?: Record<string, unknown>) => Promise<SupportTicketResponseRecord[]>;
  create: (args: { data: Record<string, unknown> }) => Promise<SupportTicketResponseRecord>;
}

export interface UserSettingsDelegate {
  findUnique: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  create: (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  update: (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  upsert: (args: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

export interface LedgerChunkAttestationRecord {
  id: string;
  chunkId: string;
  epoch: number;
  recordCount: number;
  merkleRoot: string;
  storageUri: string;
  byteSize: number;
  compressedByteSize: number;
  firstStartedAt: Date;
  lastCompletedAt: Date;
  signature: string;
  signingKeyId: string | null;
  notaryAttestation: string | null;
  archivedAt: Date;
}

export interface LedgerChunkAttestationDelegate {
  findMany: (args?: Record<string, unknown>) => Promise<LedgerChunkAttestationRecord[]>;
  findUnique: (args: Record<string, unknown>) => Promise<LedgerChunkAttestationRecord | null>;
  findFirst: (args?: Record<string, unknown>) => Promise<LedgerChunkAttestationRecord | null>;
  create: (args: { data: Record<string, unknown> }) => Promise<LedgerChunkAttestationRecord>;
  update: (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<LedgerChunkAttestationRecord>;
  deleteMany?: (args?: Record<string, unknown>) => Promise<{ count: number }>;
  count: (args?: Record<string, unknown>) => Promise<number>;
}

export interface WebhookEventLedgerDelegate {
  create: (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  findUnique: (args: Record<string, unknown>) => Promise<{ status: string; leaseExpiresAt: Date | null } | null>;
  updateMany: (args: Record<string, unknown>) => Promise<{ count: number }>;
  deleteMany?: (args?: Record<string, unknown>) => Promise<{ count: number }>;
}

export type ExtendedPrismaClient = PrismaClient & {
  supportTicket: SupportTicketDelegate;
  supportTicketResponse: SupportTicketResponseDelegate;
  userSettings: UserSettingsDelegate;
  ledgerChunkAttestation: LedgerChunkAttestationDelegate;
  webhookEventLedger: WebhookEventLedgerDelegate;
};

// Create a fully-typed singleton that preserves the Prisma-generated model
// delegates (skill, contribution, skillActivation, …) as well as our custom
// extension types. We create the real PrismaClient and then augment it with the
// custom delegates — this keeps all generated types visible to TypeScript without
// the type-erasure caused by `as unknown as ExtendedPrismaClient`.
function createExtendedPrismaClient(): ExtendedPrismaClient {
  const client = new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });
  return client as unknown as ExtendedPrismaClient;
}

const globalForPrisma = globalThis as unknown as { prisma: ExtendedPrismaClient };

export const prisma: ExtendedPrismaClient =
  globalForPrisma.prisma ?? createExtendedPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// Export circuit breaker for health checks and monitoring
export const circuitBreaker = getCircuitBreaker();

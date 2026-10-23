import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";

export const WEBHOOK_PROCESSING_LEASE_MS = 2 * 60 * 1_000;

export type BillingWebhookProvider = "stripe" | "paystack";

export interface WebhookLedgerSnapshot {
  status: string;
  leaseExpiresAt: Date | null;
}

export interface WebhookLedgerClaim {
  provider: BillingWebhookProvider;
  eventId: string;
  claimToken: string;
  leaseExpiresAt: Date;
  now: Date;
}

export interface WebhookLedgerStore {
  createClaim(claim: WebhookLedgerClaim): Promise<boolean>;
  find(provider: BillingWebhookProvider, eventId: string): Promise<WebhookLedgerSnapshot | null>;
  reclaim(claim: WebhookLedgerClaim): Promise<boolean>;
  complete(claim: WebhookLedgerClaim): Promise<boolean>;
  fail(claim: WebhookLedgerClaim, errorCode: string): Promise<boolean>;
}

export type WebhookExecutionResult<ResponseType extends { status: number }> =
  | { kind: "duplicate" }
  | { kind: "in_progress" }
  | { kind: "lease_lost" }
  | { kind: "response"; response: ResponseType };

function isUniqueConstraintError(error: unknown): boolean {
  return Boolean(
    error && typeof error === "object" && "code" in error &&
    (error as { code?: unknown }).code === "P2002",
  );
}

const prismaWebhookLedgerStore: WebhookLedgerStore = {
  async createClaim(claim) {
    try {
      await prisma.webhookEventLedger.create({
        data: {
          provider: claim.provider,
          eventId: claim.eventId,
          status: "PROCESSING",
          attempts: 1,
          leaseToken: claim.claimToken,
          leaseExpiresAt: claim.leaseExpiresAt,
          processedAt: null,
          lastErrorCode: null,
        },
      });
      return true;
    } catch (error) {
      if (isUniqueConstraintError(error)) return false;
      throw error;
    }
  },

  async find(provider, eventId) {
    return prisma.webhookEventLedger.findUnique({
      where: { provider_eventId: { provider, eventId } },
      select: { status: true, leaseExpiresAt: true },
    });
  },

  async reclaim(claim) {
    const result = await prisma.webhookEventLedger.updateMany({
      where: {
        provider: claim.provider,
        eventId: claim.eventId,
        OR: [
          { status: "FAILED" },
          { status: "PROCESSING", leaseExpiresAt: null },
          { status: "PROCESSING", leaseExpiresAt: { lte: claim.now } },
        ],
      },
      data: {
        status: "PROCESSING",
        attempts: { increment: 1 },
        leaseToken: claim.claimToken,
        leaseExpiresAt: claim.leaseExpiresAt,
        processedAt: null,
        lastErrorCode: null,
      },
    });
    return result.count === 1;
  },

  async complete(claim) {
    const result = await prisma.webhookEventLedger.updateMany({
      where: {
        provider: claim.provider,
        eventId: claim.eventId,
        status: "PROCESSING",
        leaseToken: claim.claimToken,
        leaseExpiresAt: { gt: new Date() },
      },
      data: {
        status: "COMPLETED",
        processedAt: new Date(),
        leaseToken: null,
        leaseExpiresAt: null,
        lastErrorCode: null,
      },
    });
    return result.count === 1;
  },

  async fail(claim, errorCode) {
    const result = await prisma.webhookEventLedger.updateMany({
      where: {
        provider: claim.provider,
        eventId: claim.eventId,
        status: "PROCESSING",
        leaseToken: claim.claimToken,
      },
      data: {
        status: "FAILED",
        processedAt: null,
        leaseToken: null,
        leaseExpiresAt: null,
        lastErrorCode: errorCode.slice(0, 100),
      },
    });
    return result.count === 1;
  },
};

function inspectExistingClaim(
  existing: WebhookLedgerSnapshot,
  now: Date,
): "completed" | "busy" | "expired" {
  if (existing.status === "COMPLETED") return "completed";
  if (
    existing.status === "PROCESSING" && existing.leaseExpiresAt !== null &&
    existing.leaseExpiresAt.getTime() > now.getTime()
  ) return "busy";
  return "expired";
}

/**
 * Claims one provider event, runs its handler, and records completion only after
 * a 2xx result. A failed response or thrown handler leaves the event retryable.
 * The database is the source of truth; Redis is deliberately not involved.
 */
export async function runWebhookEvent<ResponseType extends { status: number }>(
  provider: BillingWebhookProvider,
  eventId: string,
  handler: () => Promise<ResponseType>,
  store: WebhookLedgerStore = prismaWebhookLedgerStore,
  now = new Date(),
): Promise<WebhookExecutionResult<ResponseType>> {
  if (!eventId.trim()) throw new TypeError("Webhook event ID must not be empty.");

  const claim: WebhookLedgerClaim = {
    provider,
    eventId,
    claimToken: randomUUID(),
    now,
    leaseExpiresAt: new Date(now.getTime() + WEBHOOK_PROCESSING_LEASE_MS),
  };

  let acquired = await store.createClaim(claim);
  if (!acquired) {
    const existing = await store.find(provider, eventId);
    if (!existing) throw new Error("Webhook ledger row disappeared after a duplicate claim.");

    const disposition = inspectExistingClaim(existing, now);
    if (disposition === "completed") return { kind: "duplicate" };
    if (disposition === "busy") return { kind: "in_progress" };

    acquired = await store.reclaim(claim);
    if (!acquired) {
      const latest = await store.find(provider, eventId);
      if (!latest) throw new Error("Webhook ledger row disappeared while reclaiming a claim.");
      return latest.status === "COMPLETED" ? { kind: "duplicate" } : { kind: "in_progress" };
    }
  }

  try {
    const response = await handler();
    if (response.status < 200 || response.status >= 300) {
      await store.fail(claim, `http_${response.status}`).catch((error: unknown) => {
        console.error("[Webhook Ledger] Failed to release a retryable event claim", {
          provider,
          errorType: error instanceof Error ? error.name : "unknown",
        });
      });
      return { kind: "response", response };
    }

    if (!(await store.complete(claim))) return { kind: "lease_lost" };
    return { kind: "response", response };
  } catch (error) {
    const errorCode = error instanceof Error ? error.name : "unknown_error";
    await store.fail(claim, errorCode).catch((ledgerError: unknown) => {
      console.error("[Webhook Ledger] Failed to release a thrown event claim", {
        provider,
        errorType: ledgerError instanceof Error ? ledgerError.name : "unknown",
      });
    });
    throw error;
  }
}

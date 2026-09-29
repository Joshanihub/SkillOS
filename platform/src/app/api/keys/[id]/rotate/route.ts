/**
 * POST /api/keys/[id]/rotate
 *
 * Rotates an existing API key:
 *   1. Verifies the key belongs to the authenticated user and is active.
 *   2. Atomically revokes the old key and creates a new one with the same
 *      name, scope, and expiry policy — preserving the key's history.
 *   3. Returns the new plaintext key ONCE; it is never stored in the database.
 *
 * Design decisions:
 * - Old key is revoked via `revokedAt = now` rather than hard-deleted, so
 *   audit logs and `lastUsedAt` history are preserved.
 * - The two operations (revoke + create) run inside a Prisma transaction to
 *   prevent a narrow window where both keys are simultaneously valid.
 * - Rate-limit: plan key caps are not re-checked on rotate because the count
 *   stays constant (one revoked, one created in the same transaction).
 * - The new key inherits the same expiry duration from the old key's
 *   remaining days (if the original had a hard expiry).
 *
 * Rate limiting: 5 rotations per user per hour to prevent an attacker from
 * repeatedly cycling a compromised key to invalidate the legitimate owner's copy.
 *
 * 3AM Test: rotation failure leaves the old key intact — the transaction
 * rolls back atomically so the user is never left without a working key.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { randomBytes, createHash } from "crypto";
import { invalidateApiKeyCache } from "@/lib/entitlements";
import { checkRateLimit, createRateLimitExceededResponse, getRateLimitHeaders } from "@/lib/rate-limit";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  // Rate limit: 5 rotations per user per hour
  const rl = checkRateLimit(`key-rotate:${session.user.id}`, { limit: 5, windowMs: 60 * 60 * 1000 });
  if (!rl.success) {
    return createRateLimitExceededResponse(rl);
  }

  const { id } = await params;
  if (!id || typeof id !== "string") {
    return NextResponse.json({ error: "Missing key ID", code: "INVALID_ID" }, { status: 400 });
  }

  // ── 1. Verify ownership and active status ───────────────────────────────
  let existingKey: {
    id: string;
    name: string;
    scope: string;
    keyHash: string;
    keyPrefix: string;
    expiresAt: Date | null;
    createdAt: Date;
  } | null;

  try {
    existingKey = await prisma.apiKey.findFirst({
      where: {
        id,
        userId: session.user.id,
        revokedAt: null,
      },
      select: {
        id: true,
        name: true,
        scope: true,
        keyHash: true,
        keyPrefix: true,
        expiresAt: true,
        createdAt: true,
      },
    });
  } catch {
    console.error("[api-keys/rotate] Unable to read key record.");
    return NextResponse.json(
      { error: "API key service is temporarily unavailable", code: "SERVICE_UNAVAILABLE" },
      { status: 503 }
    );
  }

  if (!existingKey) {
    return NextResponse.json(
      { error: "API key not found or already revoked", code: "KEY_NOT_FOUND" },
      { status: 404 }
    );
  }

  // ── 2. Derive new expiry from the original key's remaining lifetime ──────
  // If the old key had a hard expiry, the new key gets the same duration
  // from now (not the original issue date) — this is the least surprising
  // behaviour for an operator who rotates keys periodically.
  let newExpiresAt: Date | null = null;
  if (existingKey.expiresAt) {
    const originalDurationMs = existingKey.expiresAt.getTime() - existingKey.createdAt.getTime();
    newExpiresAt = new Date(Date.now() + originalDurationMs);
  }

  // ── 3. Generate new key material ─────────────────────────────────────────
  const rawSecret = randomBytes(24).toString("hex");
  const plaintext = `sk-os_${rawSecret}`;
  const keyHash = createHash("sha256").update(plaintext).digest("hex");
  const keyPrefix = plaintext.slice(0, 14);

  // ── 4. Atomic revoke-old + create-new ────────────────────────────────────
  let newKey: { id: string; name: string; keyPrefix: string; scope: string; createdAt: Date };
  try {
    newKey = await prisma.$transaction(async (tx) => {
      // Revoke the old key inside the transaction
      await tx.apiKey.update({
        where: { id: existingKey!.id },
        data: { revokedAt: new Date() },
      });

      // Create the replacement key
      return tx.apiKey.create({
        data: {
          userId: session.user.id,
          name: existingKey!.name,
          keyHash,
          keyPrefix,
          scope: existingKey!.scope,
          expiresAt: newExpiresAt ?? undefined,
        },
        select: { id: true, name: true, keyPrefix: true, scope: true, createdAt: true },
      });
    });
  } catch {
    console.error("[api-keys/rotate] Transaction failed — old key preserved.");
    return NextResponse.json(
      { error: "Key rotation failed. Your existing key remains active.", code: "ROTATION_FAILED" },
      { status: 500 }
    );
  }

  // ── 5. Evict old key from auth cache to force immediate invalidation ──────
  // The cache key is the hash of the old plaintext, which we no longer have.
  // We can only invalidate by key ID — entitlements.invalidateApiKeyCache
  // accepts either the hash or the DB ID depending on which is stored.
  // Best-effort: if cache eviction fails, the old key will expire naturally
  // after the cache TTL (typically 60 s).
  try {
    await invalidateApiKeyCache(existingKey.keyHash);
  } catch {
    console.warn("[api-keys/rotate] Cache eviction for old key failed (non-critical).");
  }

  return NextResponse.json(
    {
      ...newKey,
      plaintext, // Returned ONCE — never stored
      rotatedKeyId: existingKey.id,
      rotatedKeyPrefix: existingKey.keyPrefix,
    },
    {
      status: 201,
      headers: getRateLimitHeaders(rl),
    }
  );
}

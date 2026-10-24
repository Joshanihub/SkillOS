/**
 * POST /api/keys/revoke — Revoke an API key (soft delete via revokedAt).
 *
 * Accepts JSON { keyId } from the dashboard table.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth }   from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { invalidateApiKeyCache } from "@/lib/entitlements";
import { z } from "zod";

const RevokeKeySchema = z.object({ keyId: z.string().cuid() });

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = RevokeKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "A valid key ID is required" }, { status: 400 });
  }
  const { keyId } = parsed.data;

  try {
    const targetKey = await prisma.apiKey.findFirst({
      where: { id: keyId, userId: session.user.id, revokedAt: null },
      select: { id: true, keyHash: true },
    });
    if (!targetKey) {
      return NextResponse.json({ error: "Key not found or already revoked" }, { status: 404 });
    }

    await prisma.apiKey.update({
      where: { id: targetKey.id },
      data: { revokedAt: new Date() },
    });

    const cacheInvalidated = await invalidateApiKeyCache(targetKey.keyHash);
    if (!cacheInvalidated) {
      // With no reachable cache, auth falls back to the database; with a
      // degraded cache, its positive entry remains bounded by the 120s TTL.
      console.warn("[api-keys] Revocation committed; cache eviction was not confirmed.");
    }
  } catch {
    console.error("[api-keys] Unable to revoke API key.");
    return NextResponse.json({ error: "API key service is temporarily unavailable" }, { status: 503 });
  }

  return NextResponse.json({ success: true, revokedAt: new Date().toISOString() });
}

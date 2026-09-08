/**
 * POST /api/keys/revoke — Revoke an API key (soft delete via revokedAt).
 *
 * Accepts: FormData { keyId } (from the dashboard table's revoke form)
 *          or JSON   { keyId }
 */

import { NextRequest, NextResponse } from "next/server";
import { auth }   from "@/lib/auth";
import { prisma } from "@/lib/prisma";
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
    const revoked = await prisma.apiKey.updateMany({
      where: { id: keyId, userId: session.user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) {
      return NextResponse.json({ error: "Key not found or already revoked" }, { status: 404 });
    }
  } catch {
    console.error("[api-keys] Unable to revoke API key.");
    return NextResponse.json({ error: "API key service is temporarily unavailable" }, { status: 503 });
  }

  return NextResponse.json({ success: true, revokedAt: new Date().toISOString() });
}

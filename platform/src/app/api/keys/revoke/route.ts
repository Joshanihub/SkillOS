/**
 * POST /api/keys/revoke — Revoke an API key (soft delete via revokedAt).
 *
 * Accepts: FormData { keyId } (from the dashboard table's revoke form)
 *          or JSON   { keyId }
 */

import { NextRequest, NextResponse } from "next/server";
import { auth }   from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Support both JSON and FormData (the revoke button uses a native form)
  let keyId: string | null = null;

  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await req.json().catch(() => ({}));
    keyId = body.keyId ?? null;
  } else {
    const form = await req.formData().catch(() => null);
    keyId = form?.get("keyId") as string | null;
  }

  if (!keyId) {
    return NextResponse.json({ error: "keyId is required" }, { status: 400 });
  }

  // Verify the key belongs to this user before revoking
  const existing = await prisma.apiKey.findFirst({
    where: { id: keyId, userId: session.user.id, revokedAt: null },
  });

  if (!existing) {
    return NextResponse.json({ error: "Key not found or already revoked" }, { status: 404 });
  }

  await prisma.apiKey.update({
    where: { id: keyId },
    data:  { revokedAt: new Date() },
  });

  // If request came from a form (non-JSON), redirect back to the page
  if (!contentType.includes("application/json")) {
    return NextResponse.redirect(new URL("/dashboard/api-keys", req.url));
  }

  return NextResponse.json({ success: true, revokedAt: new Date().toISOString() });
}

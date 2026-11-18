/**
 * POST /api/keys — Create a new API key for the authenticated user.
 *
 * Request body: { name: string; scope?: "full"|"read_only"; expiresAt?: string }
 * Response:     { id, name, plaintext, keyPrefix, scope, createdAt }
 *               ⚠ plaintext is returned ONCE — it is not stored in the DB.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth }   from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { emitServerFunnelEvent } from "@/lib/analytics";
import { createHash, randomBytes } from "crypto";
import { z } from "zod";
import { API_KEY_LIMITS } from "@/lib/plan-registry";
import { activeApiKeyWhere } from "@/lib/api-key-state";

// Parse expiry shorthand like "30d", "90d", "365d"
function parseExpiry(raw: string | null): Date | null {
  if (!raw) return null;
  const match = raw.match(/^(\d+)d$/);
  if (!match) return null;
  const days = parseInt(match[1], 10);
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

const CreateKeySchema = z.object({
  name:      z.string().trim().min(1).max(64).refine((name) => !/[\u0000-\u001F\u007F]/.test(name), "Key name cannot contain control characters"),
  scope:     z.enum(["full", "read_only"]).default("full"),
  expiresAt: z.enum(["30d", "90d", "365d"]).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = CreateKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  const { name, scope, expiresAt } = parsed.data;
  const plan      = session.user.plan ?? "free";
  const maxKeys   = session.user.founderAccess === true ? API_KEY_LIMITS.enterprise : (API_KEY_LIMITS[plan as keyof typeof API_KEY_LIMITS] ?? API_KEY_LIMITS.free);

  // Check current active key count
  let activeCount: number;
  try {
    activeCount = await prisma.apiKey.count({
      where: activeApiKeyWhere(session.user.id),
    });
  } catch {
    console.error("[api-keys] Unable to read active key count.");
    return NextResponse.json({ error: "API key service is temporarily unavailable" }, { status: 503 });
  }

  if (activeCount >= maxKeys) {
    return NextResponse.json(
      { error: `Your ${plan} plan allows a maximum of ${maxKeys} active API key(s). Revoke an existing key before creating another.` },
      { status: 403 }
    );
  }

  // Generate a cryptographically secure key
  // Format: sk-os_<32 random hex chars>
  const rawSecret  = randomBytes(24).toString("hex");             // 48 hex chars
  const plaintext  = `sk-os_${rawSecret}`;
  const keyHash    = createHash("sha256").update(plaintext).digest("hex");
  const keyPrefix  = plaintext.slice(0, 14);                      // "sk-os_XXXXXXXX"

  const expiry = parseExpiry(expiresAt ?? null);

  let apiKey: { id: string; name: string; keyPrefix: string; scope: string; createdAt: Date };
  try {
    apiKey = await prisma.apiKey.create({
      data: {
        userId: session.user.id,
        name,
        keyHash,
        keyPrefix,
        scope,
        expiresAt: expiry ?? undefined,
      },
      select: { id: true, name: true, keyPrefix: true, scope: true, createdAt: true },
    });
  } catch {
    console.error("[api-keys] Unable to create API key.");
    return NextResponse.json({ error: "API key service is temporarily unavailable" }, { status: 503 });
  }

  // Onboarding is supplementary: an unapplied onboarding migration must never
  // turn a successfully-created, one-time plaintext key into a false failure.
  try {
    // This timestamp represents a real key issuance, not a claimed client install.
    await prisma.onboardingProgress.upsert({
      where: { userId: session.user.id },
      create: { userId: session.user.id, apiKeyCreatedAt: apiKey.createdAt },
      update: { apiKeyCreatedAt: apiKey.createdAt, dismissedAt: null },
    });
  } catch {
    console.error("[api-keys] API key created but onboarding progress was not recorded.");
  }

  // Brief 10: Emit server-side conversion funnel event
  void emitServerFunnelEvent("api_key_created", {
    userId: session.user.id,
    keyId: apiKey.id,
  });

  // Return plaintext exactly once — never stored in DB
  return NextResponse.json({
    ...apiKey,
    plaintext,
  }, { status: 201 });
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let keys;
  try {
    keys = await prisma.apiKey.findMany({
      where: activeApiKeyWhere(session.user.id),
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scope: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });
  } catch {
    console.error("[api-keys] Unable to load API keys.");
    return NextResponse.json({ error: "API key service is temporarily unavailable" }, { status: 503 });
  }

  return NextResponse.json({ keys });
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Policy / Manifest Registry — Phase D, item 4
 *
 * GET  /api/governance/registry           — Public index of published skill manifests
 * GET  /api/governance/registry?id=...    — Single manifest with full provenance
 * POST /api/governance/registry           — Admin: publish a new manifest entry
 *
 * Design:
 *   - Public readable: external agents can verify manifest status before loading a skill
 *   - Publisher provenance: who published, when, from what commit
 *   - Review state: PENDING → APPROVED → DEPRECATED → REVOKED
 *   - Revocation is permanent and immediately reflected (no caching on revoked items)
 *   - "SkillOS Compatible" claim requires APPROVED status in this registry
 */

const REVIEW_STATES = ["PENDING", "APPROVED", "DEPRECATED", "REVOKED"] as const;
type ReviewState = typeof REVIEW_STATES[number];

const querySchema = z.object({
  id: z.string().min(1).max(128).optional(),
  skill: z.string().min(1).max(128).optional(),
  state: z.enum(REVIEW_STATES).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const publishSchema = z.object({
  skillId: z.string().trim().min(1).max(128),
  version: z.string().trim().regex(/^\d+\.\d+\.\d+$/, "Version must be semver"),
  manifestYaml: z.string().trim().min(1).max(50_000),
  commitHash: z.string().trim().regex(/^[0-9a-f]{7,64}$/i).optional(),
  notes: z.string().trim().max(2_000).optional(),
  /**
   * Initial review state.
   * Admin publishing: APPROVED immediately.
   * Community submissions (future): PENDING until admin review.
   */
  state: z.enum(["PENDING", "APPROVED"]).default("PENDING"),
});

// ─── In-memory registry for Phase D (until SkillManifest DB model is added) ──
// [ARCHITECTURE NOTE] This will be replaced with prisma.skillManifest once the
// Prisma model is added in the next schema migration. The shape mirrors the
// planned model exactly, allowing a drop-in swap.

interface RegistryEntry {
  id: string;
  skillId: string;
  version: string;
  manifestYaml: string;
  commitHash?: string;
  publisherUserId: string;
  reviewState: ReviewState;
  reviewedAt?: string;
  reviewedByUserId?: string;
  notes?: string;
  publishedAt: string;
  updatedAt: string;
  /** SHA-256 of the manifest YAML for tamper detection */
  manifestHash: string;
}

// In-memory store (replaced by DB in next migration)
const REGISTRY: RegistryEntry[] = [];

async function sha256Hex(text: string): Promise<string> {
  if (typeof globalThis.crypto !== "undefined") {
    const encoded = new TextEncoder().encode(text);
    const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  // Node.js fallback
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(text).digest("hex");
}

// ─── GET ─────────────────────────────────────────────────────────────────────

export async function GET(request: NextRequest): Promise<NextResponse> {
  const parsedQuery = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsedQuery.success) {
    return NextResponse.json({ error: parsedQuery.error.issues[0]?.message ?? "Invalid query.", code: "INVALID_QUERY" }, { status: 400 });
  }

  const { id, skill, state, page, limit } = parsedQuery.data;

  // Single entry lookup
  if (id) {
    const entry = REGISTRY.find((e) => e.id === id);
    if (!entry) {
      return NextResponse.json({ error: "Manifest not found.", code: "NOT_FOUND" }, { status: 404 });
    }
    const headers = entry.reviewState === "REVOKED"
      ? { "Cache-Control": "no-store" }
      : { "Cache-Control": "public, max-age=300, s-maxage=600" };
    return NextResponse.json({ entry }, { headers });
  }

  // Filtered list
  let filtered = [...REGISTRY];
  if (skill) filtered = filtered.filter((e) => e.skillId === skill);
  if (state) filtered = filtered.filter((e) => e.reviewState === state);

  // Public callers only see APPROVED entries (revoked/pending are hidden)
  let callerRole: string | undefined;
  try {
    const session = await auth();
    callerRole = session?.user?.role;
  } catch { /* public caller */ }

  if (callerRole !== "admin") {
    filtered = filtered.filter((e) => e.reviewState === "APPROVED");
  }

  const total = filtered.length;
  const paginated = filtered.slice((page - 1) * limit, page * limit);

  return NextResponse.json(
    { entries: paginated, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
    { headers: { "Cache-Control": callerRole === "admin" ? "no-store" : "public, max-age=60, s-maxage=300" } },
  );
}

// ─── POST ─────────────────────────────────────────────────────────────────────

export async function POST(request: NextRequest): Promise<NextResponse> {
  let session: { user: { id?: string; role?: string } } | null = null;
  try {
    session = await auth();
  } catch (error) {
    console.error("[governance/registry] Auth failed:", error instanceof Error ? error.message : "unknown");
  }
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Authentication required.", code: "UNAUTHENTICATED" }, { status: 401 });
  }
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN" }, { status: 403 });
  }

  const parsedBody = publishSchema.safeParse(await request.json().catch(() => null));
  if (!parsedBody.success) {
    return NextResponse.json({ error: parsedBody.error.issues[0]?.message ?? "Invalid manifest.", code: "INVALID_BODY" }, { status: 400 });
  }

  const { skillId, version, manifestYaml, commitHash, notes, state } = parsedBody.data;

  // Prevent duplicate version for the same skill
  const existing = REGISTRY.find((e) => e.skillId === skillId && e.version === version);
  if (existing) {
    return NextResponse.json(
      { error: `Manifest for ${skillId}@${version} already exists (id: ${existing.id}).`, code: "DUPLICATE" },
      { status: 409 },
    );
  }

  const now = new Date().toISOString();
  const manifestHash = await sha256Hex(manifestYaml);
  const id = `manifest_${skillId.replace(/[^a-z0-9]/gi, "_")}_${version}_${Date.now()}`;

  const entry: RegistryEntry = {
    id,
    skillId,
    version,
    manifestYaml,
    commitHash,
    publisherUserId: session.user.id,
    reviewState: state === "APPROVED" ? "APPROVED" : "PENDING",
    reviewedAt: state === "APPROVED" ? now : undefined,
    reviewedByUserId: state === "APPROVED" ? session.user.id : undefined,
    notes,
    publishedAt: now,
    updatedAt: now,
    manifestHash,
  };

  REGISTRY.push(entry);

  return NextResponse.json({ entry }, { status: 201 });
}

/**
 * PATCH /api/governance/registry — Update review state of an existing manifest
 */
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  let session: { user: { id?: string; role?: string } } | null = null;
  try {
    session = await auth();
  } catch { /* handled below */ }
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required.", code: "UNAUTHENTICATED" }, { status: 401 });
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN" }, { status: 403 });

  const body = await request.json().catch(() => null) as { id?: string; state?: string; notes?: string } | null;
  if (!body?.id || !body?.state) {
    return NextResponse.json({ error: "id and state are required.", code: "INVALID_BODY" }, { status: 400 });
  }
  if (!REVIEW_STATES.includes(body.state as ReviewState)) {
    return NextResponse.json({ error: `state must be one of: ${REVIEW_STATES.join(", ")}`, code: "INVALID_STATE" }, { status: 400 });
  }

  const entryIdx = REGISTRY.findIndex((e) => e.id === body.id);
  if (entryIdx === -1) {
    return NextResponse.json({ error: "Manifest not found.", code: "NOT_FOUND" }, { status: 404 });
  }

  const now = new Date().toISOString();
  REGISTRY[entryIdx] = {
    ...REGISTRY[entryIdx],
    reviewState: body.state as ReviewState,
    reviewedAt: now,
    reviewedByUserId: session.user.id,
    notes: body.notes ?? REGISTRY[entryIdx].notes,
    updatedAt: now,
  };

  return NextResponse.json({ entry: REGISTRY[entryIdx] });
}

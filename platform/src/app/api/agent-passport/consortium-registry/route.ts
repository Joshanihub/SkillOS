/**
 * /api/agent-passport/consortium-registry
 *
 * Consortium Trustee Registry Settings API (Phase 10-B)
 * ──────────────────────────────────────────────────────
 * Allows authorized consortium administrators to configure enterprise-specific
 * M-of-N kill-switch quorum parameters and trustee rosters.
 *
 * All mutation endpoints require admin authentication.
 * GET (read) returns the effective policy — safe for consortium members to view.
 *
 * ENDPOINTS:
 *   GET    ?consortiumId=<id>      — Fetch the effective policy (falls back to global defaults)
 *   GET    (no consortiumId)       — List all registered consortium policies
 *   POST   action="set"            — Create or fully replace a consortium policy
 *   PATCH  consortiumId + fields   — Partially update (merge) a consortium policy
 *   DELETE consortiumId            — Revert consortium to global defaults
 *   POST   action="enroll_trustee" — Enroll a new trustee into a consortium roster
 *   POST   action="remove_trustee" — Remove a trustee from a consortium roster
 *   POST   action="validate"       — Dry-run validate a policy without persisting
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import {
  getEffectivePolicy,
  getConsortiumPolicy,
  setConsortiumPolicy,
  patchConsortiumPolicy,
  removeConsortiumPolicy,
  listConsortiumPolicies,
  enrollConsortiumTrustee,
  removeConsortiumTrustee,
  validatePolicy,
  DEFAULT_CONSORTIUM_POLICY,
  type ConsortiumPolicyPatch,
} from "@/lib/agent-passport/consortium-registry";

export const dynamic = "force-dynamic";

// ── Zod Schemas ───────────────────────────────────────────────────────────────

const policyFieldsSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  activationThreshold: z.number().int().min(1).max(20).optional(),
  deactivationThreshold: z.number().int().min(1).max(20).optional(),
  totalTrustees: z.number().int().min(1).max(20).optional(),
  trusteeDids: z.array(z.string().min(5)).max(20).optional(),
  activationWindowSeconds: z.number().int().min(60).max(86400).optional(),
  deactivationWindowSeconds: z.number().int().min(60).max(86400).optional(),
  deactivationTimelockSeconds: z.number().int().min(0).max(604800).optional(),
  requireHardwareSigners: z.boolean().optional(),
  requireQuantumResistance: z.boolean().optional(),
  quantumPosture: z.enum(["CLASSICAL", "HYBRID_TRANSITIONAL", "POST_QUANTUM_STRICT"]).optional(),
  minimumPqcParameterSet: z.enum(["ML-DSA-44", "ML-DSA-65", "ML-DSA-87"]).optional(),
});

const setSchema = z
  .object({
    consortiumId: z.string().min(1).max(100),
    name: z.string().min(1).max(100),
    activationThreshold: z.number().int().min(1).max(20),
    deactivationThreshold: z.number().int().min(1).max(20),
    totalTrustees: z.number().int().min(1).max(20),
    trusteeDids: z.array(z.string().min(5)).max(20).default([]),
    activationWindowSeconds: z.number().int().min(60).max(86400).default(3600),
    deactivationWindowSeconds: z.number().int().min(60).max(86400).default(3600),
    deactivationTimelockSeconds: z.number().int().min(0).max(604800).default(0),
    requireHardwareSigners: z.boolean().default(false),
    requireQuantumResistance: z.boolean().default(false),
    quantumPosture: z.enum(["CLASSICAL", "HYBRID_TRANSITIONAL", "POST_QUANTUM_STRICT"]).default("CLASSICAL"),
    minimumPqcParameterSet: z.enum(["ML-DSA-44", "ML-DSA-65", "ML-DSA-87"]).optional(),
  });

const patchSchema = z.object({
  consortiumId: z.string().min(1).max(100),
}).merge(policyFieldsSchema);

const deleteSchema = z.object({
  consortiumId: z.string().min(1).max(100),
});

const enrollTrusteeSchema = z.object({
  consortiumId: z.string().min(1).max(100),
  trustee: z.object({
    did: z.string().min(5),
    name: z.string().min(1).max(100),
    role: z.string().min(1).max(50),
    publicKeyHex: z.string().min(16),
    expiresAt: z.number().int().positive(),
    certFingerprint: z.string().optional(),
    contactEmail: z.string().optional(),
    signerType: z.enum(["ED25519_RAW", "WEBAUTHN_FIDO2", "CLOUD_HSM", "PKCS11", "PQC_MLDSA", "HYBRID_COMPOSITE"]).optional(),
    credentialId: z.string().optional(),
    hsmKeyArn: z.string().optional(),
    requireUserVerification: z.boolean().optional(),
    pqcPublicKeyHex: z.string().optional(),
    quantumSecurityLevel: z.enum(["CLASSICAL", "HYBRID_TRANSITIONAL", "POST_QUANTUM_STRICT"]).optional(),
    algorithm: z.enum([
      "Ed25519",
      "ES256",
      "RS256",
      "ML-DSA-44",
      "ML-DSA-65",
      "ML-DSA-87",
      "HYBRID_ED25519_MLDSA44",
      "HYBRID_ECDSA_MLDSA65",
      "HYBRID_ED25519_MLDSA87"
    ]).optional(),
  }),
});

const removeTrusteeSchema = z.object({
  consortiumId: z.string().min(1).max(100),
  trusteeDid: z.string().min(5),
});

const validateSchema = z.object({
  consortiumId: z.string().min(1).max(100).optional(),
}).merge(policyFieldsSchema);

// ── GET ───────────────────────────────────────────────────────────────────────

/**
 * GET /api/agent-passport/consortium-registry
 * ?consortiumId=<id>   — returns effective policy for that consortium
 * (no params)          — lists all registered policies + global default
 */
export async function GET(req: NextRequest) {
  const consortiumId = req.nextUrl.searchParams.get("consortiumId");

  if (consortiumId) {
    const policy = await getEffectivePolicy(consortiumId);
    const existingPolicy = await getConsortiumPolicy(consortiumId);
    const isCustom = existingPolicy !== null;
    return NextResponse.json({ policy, isCustom, isGlobalDefault: !isCustom });
  }

  const policies = await listConsortiumPolicies();
  return NextResponse.json({
    policies,
    count: policies.length,
    globalDefault: DEFAULT_CONSORTIUM_POLICY,
  });
}

// ── POST ──────────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Unauthorized: Consortium registry management requires administrator access." },
      { status: 403 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const updatedBy = session?.user?.email ?? "admin";

  // ── action: validate (dry-run) ─────────────────────────────────────────────
  if (body.action === "validate") {
    const parsed = validateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input", issues: parsed.error.issues }, { status: 400 });
    }
    const { consortiumId, ...patch } = parsed.data;
    const existing = consortiumId ? (await getConsortiumPolicy(consortiumId) ?? undefined) : undefined;
    const result = validatePolicy(patch as ConsortiumPolicyPatch, existing);
    return NextResponse.json({ ...result, consortiumId });
  }

  // ── action: set (create / replace) ────────────────────────────────────────
  if (body.action === "set") {
    const parsed = setSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid policy", issues: parsed.error.issues }, { status: 400 });
    }
    try {
      const policy = await setConsortiumPolicy({
        ...parsed.data,
        updatedAt: 0,
        updatedBy,
      });
      return NextResponse.json({ success: true, policy }, { status: 201 });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to set consortium policy";
      return NextResponse.json({ error: msg }, { status: 422 });
    }
  }

  // ── action: enroll_trustee ─────────────────────────────────────────────────
  if (body.action === "enroll_trustee") {
    const parsed = enrollTrusteeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid trustee enrollment", issues: parsed.error.issues }, { status: 400 });
    }
    try {
      const result = await enrollConsortiumTrustee({
        consortiumId: parsed.data.consortiumId,
        trustee: parsed.data.trustee,
        updatedBy,
      });
      return NextResponse.json({ success: true, ...result }, { status: 201 });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Trustee enrollment failed";
      return NextResponse.json({ error: msg }, { status: 422 });
    }
  }

  // ── action: remove_trustee ─────────────────────────────────────────────────
  if (body.action === "remove_trustee") {
    const parsed = removeTrusteeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid trustee removal request", issues: parsed.error.issues }, { status: 400 });
    }
    try {
      const result = await removeConsortiumTrustee({
        consortiumId: parsed.data.consortiumId,
        trusteeDid: parsed.data.trusteeDid,
        updatedBy,
      });
      return NextResponse.json({ success: true, ...result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Trustee removal failed";
      return NextResponse.json({ error: msg }, { status: 422 });
    }
  }

  return NextResponse.json(
    { error: "Unknown action. Valid: set | enroll_trustee | remove_trustee | validate" },
    { status: 400 }
  );
}

// ── PATCH ─────────────────────────────────────────────────────────────────────

/**
 * PATCH /api/agent-passport/consortium-registry
 * Partially updates an existing consortium policy (merge semantics).
 */
export async function PATCH(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Unauthorized: Consortium registry management requires administrator access." },
      { status: 403 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid patch payload", issues: parsed.error.issues }, { status: 400 });
  }

  const { consortiumId, ...patch } = parsed.data;

  try {
    const policy = await patchConsortiumPolicy(consortiumId, patch as ConsortiumPolicyPatch, session?.user?.email ?? "admin");
    return NextResponse.json({ success: true, policy });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Policy patch failed";
    return NextResponse.json({ error: msg }, { status: 422 });
  }
}

// ── DELETE ────────────────────────────────────────────────────────────────────

/**
 * DELETE /api/agent-passport/consortium-registry
 * Removes a consortium-specific policy, reverting that tenant to global defaults.
 */
export async function DELETE(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Unauthorized: Consortium registry management requires administrator access." },
      { status: 403 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request", issues: parsed.error.issues }, { status: 400 });
  }

  const removed = await removeConsortiumPolicy(parsed.data.consortiumId);
  if (!removed) {
    return NextResponse.json(
      { error: `No custom policy found for consortiumId "${parsed.data.consortiumId}". It may already be using global defaults.` },
      { status: 404 }
    );
  }

  return NextResponse.json({
    success: true,
    consortiumId: parsed.data.consortiumId,
    message: `Consortium policy removed. "${parsed.data.consortiumId}" will now use the global 2-of-3 default policy.`,
    fallback: DEFAULT_CONSORTIUM_POLICY,
  });
}

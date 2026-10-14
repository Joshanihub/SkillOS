import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import {
  isKillSwitchActive,
  activateKillSwitch,
  proposeKillSwitchConsensus,
  submitKillSwitchConsensusVote,
  proposeKillSwitchDeactivation,
  submitDeactivationConsensusVote,
  deactivateKillSwitch,
  listKillSwitchOrders,
  type KillSwitchOrder,
} from "@/lib/agent-passport/kill-switch";

export const dynamic = "force-dynamic";

const signatureSchema = z.object({
  trusteeId: z.string().min(1),
  signature: z.union([z.string().min(1), z.record(z.any())]),
  timestamp: z.number().optional(),
});

const activateSchema = z.object({
  scope: z.enum(["GLOBAL", "CAPABILITY", "AGENT", "TENANT"]),
  target: z.string().min(1),
  reason: z.string().min(5),
  consensusRequired: z.boolean().optional(),
  threshold: z.number().int().min(1).max(10).optional(),
  signatures: z.array(signatureSchema).optional(),
  tenantId: z.string().optional(),
  consortiumId: z.string().optional(),
});

const proposeSchema = z.object({
  scope: z.enum(["GLOBAL", "CAPABILITY", "AGENT", "TENANT"]),
  target: z.string().min(1),
  reason: z.string().min(5),
  tenantId: z.string().optional(),
  consortiumId: z.string().optional(),
  threshold: z.number().int().min(1).max(10).optional(),
  totalTrustees: z.number().int().min(1).max(10).optional(),
  expiresInSeconds: z.number().int().positive().optional(),
  initialSignature: z.union([z.string(), z.record(z.any())]).optional(),
});

const voteSchema = z.object({
  orderId: z.string().min(1),
  trusteeId: z.string().min(1),
  signature: z.union([z.string().min(1), z.record(z.any())]),
  publicKey: z.string().optional(),
  signatureProof: z.any().optional(),
});

const deactivateSchema = z.object({
  orderId: z.string().min(1),
  reason: z.string().optional(),
  signatures: z.array(signatureSchema).optional(),
});

const voteDeactivationSchema = z.object({
  orderId: z.string().min(1),
  trusteeId: z.string().min(1),
  signature: z.union([z.string().min(1), z.record(z.any())]),
  publicKey: z.string().optional(),
  signatureProof: z.any().optional(),
});

/**
 * GET /api/agent-passport/kill-switch
 *
 * Public/operational endpoint checking if a capability/agent/tenant is frozen,
 * or listing all active, pending activation, and pending deactivation consensus orders.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const capability = searchParams.get("capability");
  const agentId = searchParams.get("agentId") || undefined;
  const tenantId = searchParams.get("tenantId") || undefined;
  const orderId = searchParams.get("orderId") || undefined;

  if (orderId) {
    const orders = listKillSwitchOrders();
    const order = orders.find((o) => o.orderId === orderId);
    if (!order) {
      return NextResponse.json({ error: "Kill switch order not found" }, { status: 404 });
    }
    return NextResponse.json({ order });
  }

  if (capability) {
    const status = isKillSwitchActive({ capability, agentId, tenantId });
    return NextResponse.json(status);
  }

  const allOrders = listKillSwitchOrders();
  const activeCount = allOrders.filter((o) => o.active && o.status !== "PENDING_CONSENSUS").length;
  const pendingConsensusCount = allOrders.filter((o) => o.status === "PENDING_CONSENSUS").length;
  const pendingDeactivationCount = allOrders.filter(
    (o) => o.deactivationProposal?.status === "PENDING_CONSENSUS"
  ).length;

  return NextResponse.json({
    orders: allOrders,
    activeCount,
    pendingConsensusCount,
    pendingDeactivationCount,
  });
}

/**
 * POST /api/agent-passport/kill-switch
 *
 * Admin emergency endpoint to activate, propose, vote, or deactivate a kill switch order.
 * Symmetric Governance: Both activating and deactivating consortium-wide or tenant-wide
 * kill switches mandate 2-of-3 multi-signature consensus to protect against single-operator compromise.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json({ error: "Unauthorized: Emergency administrator access required." }, { status: 403 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Deactivate
  if (body.action === "deactivate") {
    const parsed = deactivateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid deactivation request", issues: parsed.error.issues }, { status: 400 });
    }

    const result = await deactivateKillSwitch(parsed.data.orderId, {
      deactivatedBy: session?.user?.email || "admin",
      reason: parsed.data.reason || "Administrative request to lift emergency freeze",
      signatures: parsed.data.signatures?.map((s) => ({
        trusteeId: s.trusteeId,
        signature: typeof s.signature === "object" ? JSON.stringify(s.signature) : s.signature,
        timestamp: s.timestamp ?? Date.now(),
      })),
    });

    if (result.status === "PENDING_CONSENSUS") {
      return NextResponse.json({
        success: false,
        requiresConsensus: true,
        orderId: parsed.data.orderId,
        proposal: result.proposal,
        message: "Lifting a consortium kill switch mandates 2-of-3 multi-signature consensus. Deactivation proposal initiated in PENDING_CONSENSUS.",
      }, { status: 202 });
    }

    return NextResponse.json({
      success: result.success,
      orderId: parsed.data.orderId,
      order: result.order,
    });
  }

  // Vote on deactivation proposal
  if (body.action === "vote_deactivation") {
    const parsed = voteDeactivationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid deactivation vote request", issues: parsed.error.issues }, { status: 400 });
    }
    try {
      const result = await submitDeactivationConsensusVote({
        orderId: parsed.data.orderId,
        trusteeId: parsed.data.trusteeId,
        signature: (typeof parsed.data.signature === "object" ? parsed.data.signature : parsed.data.signature) as any,
        publicKey: parsed.data.publicKey,
      });
      return NextResponse.json({ success: true, ...result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Deactivation vote submission failed";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  // Explicit proposal for deactivation
  if (body.action === "propose_deactivation") {
    const parsed = deactivateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid deactivation proposal request", issues: parsed.error.issues }, { status: 400 });
    }
    try {
      const proposal = await proposeKillSwitchDeactivation({
        orderId: parsed.data.orderId,
        reason: parsed.data.reason || "Manual deactivation proposal",
        initiatedBy: session?.user?.email || "admin",
      });
      return NextResponse.json({ success: true, proposal }, { status: 202 });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Deactivation proposal failed";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  // Vote on pending activation consensus order
  if (body.action === "vote" || body.action === "sign") {
    const parsed = voteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid vote request", issues: parsed.error.issues }, { status: 400 });
    }
    try {
      const result = await submitKillSwitchConsensusVote({
        orderId: parsed.data.orderId,
        trusteeId: parsed.data.trusteeId,
        signature: (typeof parsed.data.signature === "object" ? parsed.data.signature : parsed.data.signature) as any,
        publicKey: parsed.data.publicKey,
      });
      return NextResponse.json({ success: true, ...result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Vote submission failed";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  // Explicit proposal for 2-of-3 activation consensus
  if (body.action === "propose") {
    const parsed = proposeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid proposal request", issues: parsed.error.issues }, { status: 400 });
    }
    const order = await proposeKillSwitchConsensus({
      scope: parsed.data.scope,
      target: parsed.data.target,
      reason: parsed.data.reason,
      initiatedBy: session?.user?.email || "admin",
      tenantId: parsed.data.tenantId,
      consortiumId: parsed.data.consortiumId,
      threshold: parsed.data.threshold ?? 2,
      totalTrustees: parsed.data.totalTrustees ?? 3,
      expiresInSeconds: parsed.data.expiresInSeconds,
      initialSignature: typeof parsed.data.initialSignature === "object" ? JSON.stringify(parsed.data.initialSignature) : parsed.data.initialSignature,
    });
    return NextResponse.json({ success: true, order }, { status: 202 });
  }

  // Activate
  const parsed = activateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid activation request", issues: parsed.error.issues }, { status: 400 });
  }

  const order = await activateKillSwitch({
    scope: parsed.data.scope,
    target: parsed.data.target,
    reason: parsed.data.reason,
    activatedBy: session?.user?.email || "admin",
    consensusRequired: parsed.data.consensusRequired,
    threshold: parsed.data.threshold,
    signatures: parsed.data.signatures?.map((s) => ({
      trusteeId: s.trusteeId,
      signature: typeof s.signature === "object" ? JSON.stringify(s.signature) : s.signature,
      timestamp: s.timestamp ?? Date.now(),
    })),
    tenantId: parsed.data.tenantId,
    consortiumId: parsed.data.consortiumId,
  });

  const statusCode = order.status === "PENDING_CONSENSUS" ? 202 : 201;

  return NextResponse.json({
    success: true,
    order,
    consensusNotice:
      order.status === "PENDING_CONSENSUS"
        ? `Consortium security policy mandates 2-of-3 multi-signature consensus for ${order.scope} freeze. Order created in PENDING_CONSENSUS.`
        : undefined,
  }, { status: statusCode });
}

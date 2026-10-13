import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import { evaluateQuorum, type QuorumProposal, type QuorumTrustee } from "@/lib/agent-passport/quorum";

export const dynamic = "force-dynamic";

// In-memory proposal store (backed by governance engine)
const proposalStore = new Map<string, QuorumProposal>();

// Registered Governance Trustees Pool
const trusteePool = new Map<string, QuorumTrustee>([
  [
    "trustee-admin-primary",
    {
      trusteeId: "trustee-admin-primary",
      name: "Lead Security Architect",
      publicKey: "3b6a27bcceb6a42d62a3a8d02a6f0d73653215771de243a63ac048a18b59da29",
      role: "Security Officer",
    },
  ],
  [
    "trustee-compliance-lead",
    {
      trusteeId: "trustee-compliance-lead",
      name: "Governance & Compliance Guardian",
      publicKey: "2c7b38cddeb7b53e73b4b9e13b7g1e84764326882ef354b74bd159b29c60eb30",
      role: "Compliance Officer",
    },
  ],
]);

const createProposalSchema = z.object({
  capability: z.string().min(1),
  resource: z.string().min(1),
  intent: z.string().min(5),
  requiredSignatures: z.number().int().min(1).default(2),
  validityMinutes: z.number().int().min(5).max(1440).default(60),
});

const submitSignatureSchema = z.object({
  proposalId: z.string().min(1),
  trusteeId: z.string().min(1),
  signature: z.string().min(1),
});

/**
 * GET /api/agent-passport/quorum
 *
 * Lists active quorum proposals or evaluates a specific proposal with ?proposalId=...
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const proposalId = searchParams.get("proposalId");

  if (proposalId) {
    const proposal = proposalStore.get(proposalId);
    if (!proposal) {
      return NextResponse.json({ error: "Quorum proposal not found" }, { status: 404 });
    }
    const result = await evaluateQuorum(proposal, trusteePool);
    return NextResponse.json(result);
  }

  return NextResponse.json({
    activeProposals: Array.from(proposalStore.values()),
    trusteePoolSize: trusteePool.size,
  });
}

/**
 * POST /api/agent-passport/quorum
 *
 * Creates a new high-consequence Quorum proposal or submits a trustee signature.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json(
      { error: "Unauthorized: Administrator or trustee credentials required." },
      { status: 403 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Action: Submit Signature
  if (body.action === "sign") {
    const parsedSig = submitSignatureSchema.safeParse(body);
    if (!parsedSig.success) {
      return NextResponse.json({ error: "Invalid signature payload", issues: parsedSig.error.issues }, { status: 400 });
    }

    const { proposalId, trusteeId, signature } = parsedSig.data;
    const proposal = proposalStore.get(proposalId);
    if (!proposal) {
      return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
    }

    proposal.signatures.push({
      trusteeId,
      signature,
      timestamp: Math.floor(Date.now() / 1000),
    });

    const evaluation = await evaluateQuorum(proposal, trusteePool);
    return NextResponse.json({
      success: true,
      evaluation,
    });
  }

  // Action: Create Proposal
  const parsed = createProposalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid proposal format", issues: parsed.error.issues }, { status: 400 });
  }

  const { capability, resource, intent, requiredSignatures, validityMinutes } = parsed.data;
  const now = Math.floor(Date.now() / 1000);
  const proposalId = `quorum_${now}_${Math.random().toString(36).slice(2, 8)}`;

  const proposal: QuorumProposal = {
    proposalId,
    capability,
    resource,
    intent,
    requiredSignatures,
    trusteeCount: trusteePool.size,
    signatures: [],
    status: "PENDING",
    expiresAt: now + validityMinutes * 60,
    createdAt: now,
  };

  proposalStore.set(proposalId, proposal);

  return NextResponse.json({
    success: true,
    proposal,
  }, { status: 201 });
}

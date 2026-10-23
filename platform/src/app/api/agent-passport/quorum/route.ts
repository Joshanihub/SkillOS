import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import {
  createDurableQuorumProposal,
  getDurableQuorumProposal,
  listDurableQuorumProposals,
  submitDurableQuorumVote,
} from "@/lib/agent-passport/durable-quorum-store";
import { GovernanceStoreError } from "@/lib/agent-passport/governance-store-shared";

export const dynamic = "force-dynamic";

const noStoreHeaders = { "Cache-Control": "no-store" };

const createProposalSchema = z.object({
  action: z.literal("create").optional(),
  consortiumId: z.string().trim().min(1).max(128),
  capability: z.string().trim().min(1).max(128),
  resource: z.string().trim().min(1).max(512),
  intent: z.string().trim().min(5).max(2_000),
  requiredSignatures: z.number().int().min(1).max(100).optional(),
  validityMinutes: z.number().int().min(5).max(1440).optional(),
}).strict();

const voteSchema = z.object({
  action: z.literal("sign"),
  proposalId: z.string().trim().min(1).max(128),
  trusteeDid: z.string().trim().min(8).max(256).optional(),
  trusteeId: z.string().trim().min(8).max(256).optional(),
  signature: z.string().trim().min(1).max(256),
}).strict().refine((value) => Boolean(value.trusteeDid ?? value.trusteeId), {
  message: "trusteeDid is required.",
  path: ["trusteeDid"],
});

async function currentAdmin(): Promise<{ actor: string } | null> {
  try {
    const session = await auth();
    const user = session?.user as ({ email?: string | null; githubUsername?: string | null } | undefined);
    if (!isConfiguredAdmin({ email: user?.email, githubHandle: user?.githubUsername })) return null;
    const actor = user?.email?.trim() || user?.githubUsername?.trim();
    return actor ? { actor } : null;
  } catch {
    return null;
  }
}

function errorResponse(error: unknown, requestId: string): NextResponse {
  if (error instanceof GovernanceStoreError) {
    return NextResponse.json({ error: error.message, code: error.code, requestId }, { status: error.status, headers: noStoreHeaders });
  }
  const errorType = error instanceof Error ? error.name : "UnknownError";
  console.error(JSON.stringify({ component: "quorum-route", check: "durable-governance-operation", requestId, errorType }));
  return NextResponse.json(
    { error: "Quorum storage is unavailable. Retry after checking the platform status.", code: "QUORUM_STORE_UNAVAILABLE", requestId },
    { status: 503, headers: noStoreHeaders },
  );
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = randomUUID();
  const admin = await currentAdmin();
  if (!admin) return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN", requestId }, { status: 403, headers: noStoreHeaders });
  const consortiumId = request.nextUrl.searchParams.get("consortiumId") ?? "";
  const proposalId = request.nextUrl.searchParams.get("proposalId");
  if (!consortiumId) return NextResponse.json({ error: "consortiumId is required.", code: "CONSORTIUM_REQUIRED", requestId }, { status: 400, headers: noStoreHeaders });

  try {
    if (proposalId) {
      const proposal = await getDurableQuorumProposal(proposalId);
      if (!proposal || proposal.consortiumId !== consortiumId) {
        return NextResponse.json({ error: "Quorum proposal was not found in this consortium.", code: "QUORUM_PROPOSAL_NOT_FOUND", requestId }, { status: 404, headers: noStoreHeaders });
      }
      return NextResponse.json({ proposal, requestId }, { headers: noStoreHeaders });
    }
    const proposals = await listDurableQuorumProposals({ consortiumId });
    return NextResponse.json({ proposals, trusteePoolSize: proposals[0]?.trusteeCount ?? 0, requestId }, { headers: noStoreHeaders });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = randomUUID();
  const admin = await currentAdmin();
  if (!admin) return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN", requestId }, { status: 403, headers: noStoreHeaders });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 16_384) {
    return NextResponse.json({ error: "Request body exceeds 16 KiB.", code: "REQUEST_TOO_LARGE", requestId }, { status: 413, headers: noStoreHeaders });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON.", code: "INVALID_JSON", requestId }, { status: 400, headers: noStoreHeaders });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Request body must be a JSON object.", code: "INVALID_BODY", requestId }, { status: 400, headers: noStoreHeaders });
  }

  try {
    if ((body as { action?: unknown }).action === "sign") {
      const parsed = voteSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: "Invalid trustee vote.", code: "INVALID_VOTE", issues: parsed.error.issues, requestId }, { status: 400, headers: noStoreHeaders });
      const result = await submitDurableQuorumVote({
        proposalId: parsed.data.proposalId,
        trusteeDid: parsed.data.trusteeDid ?? parsed.data.trusteeId!,
        signatureHex: parsed.data.signature,
      });
      return NextResponse.json({ success: true, ...result, requestId }, { status: result.approved ? 200 : 202, headers: noStoreHeaders });
    }

    const parsed = createProposalSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid quorum proposal.", code: "INVALID_PROPOSAL", issues: parsed.error.issues, requestId }, { status: 400, headers: noStoreHeaders });
    const proposal = await createDurableQuorumProposal({
      consortiumId: parsed.data.consortiumId,
      capability: parsed.data.capability,
      resource: parsed.data.resource,
      intent: parsed.data.intent,
      requestedSignatures: parsed.data.requiredSignatures,
      validityMinutes: parsed.data.validityMinutes,
      createdBy: admin.actor,
    });
    return NextResponse.json({ success: true, proposal, requestId }, { status: 201, headers: noStoreHeaders });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

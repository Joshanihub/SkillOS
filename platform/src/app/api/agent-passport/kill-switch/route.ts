import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import {
  createDurableKillSwitchOrder,
  getDurableKillSwitchOrder,
  listDurableKillSwitchOrders,
  proposeDurableKillSwitchDeactivation,
  submitDurableKillSwitchDeactivationVote,
  submitDurableKillSwitchVote,
} from "@/lib/agent-passport/durable-kill-switch-store";
import { GovernanceStoreError } from "@/lib/agent-passport/governance-store-shared";

export const dynamic = "force-dynamic";

const noStoreHeaders = { "Cache-Control": "no-store" };
const SCOPE_VALUES = ["GLOBAL", "CAPABILITY", "AGENT", "TENANT"] as const;

const createOrderSchema = z.object({
  action: z.enum(["activate", "propose"]).optional(),
  scope: z.enum(SCOPE_VALUES),
  target: z.string().trim().min(1).max(256),
  reason: z.string().trim().min(10).max(1_000),
  tenantId: z.string().trim().min(1).max(128).optional(),
  consortiumId: z.string().trim().min(1).max(128).optional(),
  consensusRequired: z.boolean().optional(),
}).strict();

const activationVoteSchema = z.object({
  action: z.enum(["vote", "sign"]),
  orderId: z.string().trim().min(1).max(128),
  trusteeDid: z.string().trim().min(8).max(256).optional(),
  trusteeId: z.string().trim().min(8).max(256).optional(),
  signature: z.string().trim().min(1).max(256),
}).strict().refine((value) => Boolean(value.trusteeDid ?? value.trusteeId), {
  message: "trusteeDid is required.",
  path: ["trusteeDid"],
});

const deactivationSchema = z.object({
  action: z.enum(["deactivate", "propose_deactivation"]),
  orderId: z.string().trim().min(1).max(128),
  reason: z.string().trim().min(10).max(1_000).optional(),
}).strict();

const deactivationVoteSchema = z.object({
  action: z.literal("vote_deactivation"),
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
    return NextResponse.json(
      { error: error.message, code: error.code, requestId },
      { status: error.status, headers: noStoreHeaders },
    );
  }
  const errorType = error instanceof Error ? error.name : "UnknownError";
  console.error(JSON.stringify({ component: "kill-switch-route", check: "durable-governance-operation", requestId, errorType }));
  return NextResponse.json(
    { error: "Emergency control storage is unavailable. Retry after checking the platform status.", code: "KILL_SWITCH_STORE_UNAVAILABLE", requestId },
    { status: 503, headers: noStoreHeaders },
  );
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const requestId = randomUUID();
  const admin = await currentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN", requestId }, { status: 403, headers: noStoreHeaders });
  }

  try {
    const orderId = request.nextUrl.searchParams.get("orderId");
    if (orderId) {
      const order = await getDurableKillSwitchOrder(orderId);
      if (!order) return NextResponse.json({ error: "Kill-switch order was not found.", code: "KILL_SWITCH_ORDER_NOT_FOUND", requestId }, { status: 404, headers: noStoreHeaders });
      return NextResponse.json({ order, requestId }, { headers: noStoreHeaders });
    }
    const orders = await listDurableKillSwitchOrders();
    return NextResponse.json({
      orders,
      activeCount: orders.filter((order) => order.active).length,
      pendingCount: orders.filter((order) => order.status === "PENDING_CONSENSUS").length,
      requestId,
    }, { headers: noStoreHeaders });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = randomUUID();
  const admin = await currentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN", requestId }, { status: 403, headers: noStoreHeaders });
  }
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
    const action = (body as { action?: unknown }).action;
    if (action === "vote" || action === "sign") {
      const parsed = activationVoteSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: "Invalid activation vote.", code: "INVALID_VOTE", issues: parsed.error.issues, requestId }, { status: 400, headers: noStoreHeaders });
      const result = await submitDurableKillSwitchVote({
        orderId: parsed.data.orderId,
        trusteeDid: parsed.data.trusteeDid ?? parsed.data.trusteeId!,
        signatureHex: parsed.data.signature,
      });
      return NextResponse.json({ success: true, ...result, requestId }, { status: result.approved ? 200 : 202, headers: noStoreHeaders });
    }

    if (action === "deactivate" || action === "propose_deactivation") {
      const parsed = deactivationSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: "Invalid deactivation request.", code: "INVALID_DEACTIVATION", issues: parsed.error.issues, requestId }, { status: 400, headers: noStoreHeaders });
      const result = await proposeDurableKillSwitchDeactivation({
        orderId: parsed.data.orderId,
        reason: parsed.data.reason ?? "Administrator requested deactivation of an emergency order.",
        initiatedBy: admin.actor,
      });
      return NextResponse.json({ success: true, ...result, requestId }, { status: result.status === "DEACTIVATED" ? 200 : 202, headers: noStoreHeaders });
    }

    if (action === "vote_deactivation") {
      const parsed = deactivationVoteSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: "Invalid deactivation vote.", code: "INVALID_DEACTIVATION_VOTE", issues: parsed.error.issues, requestId }, { status: 400, headers: noStoreHeaders });
      const result = await submitDurableKillSwitchDeactivationVote({
        proposalId: parsed.data.proposalId,
        trusteeDid: parsed.data.trusteeDid ?? parsed.data.trusteeId!,
        signatureHex: parsed.data.signature,
      });
      return NextResponse.json({ success: true, ...result, requestId }, { status: result.approved ? 200 : 202, headers: noStoreHeaders });
    }

    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Invalid kill-switch order.", code: "INVALID_ORDER", issues: parsed.error.issues, requestId }, { status: 400, headers: noStoreHeaders });
    const order = await createDurableKillSwitchOrder({ ...parsed.data, initiatedBy: admin.actor });
    return NextResponse.json({ success: true, order, requestId }, { status: order.active ? 201 : 202, headers: noStoreHeaders });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

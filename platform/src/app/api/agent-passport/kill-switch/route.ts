import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import {
  isKillSwitchActive,
  activateKillSwitch,
  deactivateKillSwitch,
  listKillSwitchOrders,
  type KillSwitchOrder,
} from "@/lib/agent-passport/kill-switch";

export const dynamic = "force-dynamic";

const activateSchema = z.object({
  scope: z.enum(["GLOBAL", "CAPABILITY", "AGENT", "TENANT"]),
  target: z.string().min(1),
  reason: z.string().min(5),
});

const deactivateSchema = z.object({
  orderId: z.string().min(1),
});

/**
 * GET /api/agent-passport/kill-switch
 *
 * Public/operational endpoint checking if a capability/agent is frozen,
 * or listing all active orders for administrators.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const capability = searchParams.get("capability");
  const agentId = searchParams.get("agentId") || undefined;
  const tenantId = searchParams.get("tenantId") || undefined;

  if (capability) {
    const status = isKillSwitchActive({ capability, agentId, tenantId });
    return NextResponse.json(status);
  }

  return NextResponse.json({
    orders: listKillSwitchOrders(),
    activeCount: listKillSwitchOrders().filter((o) => o.active).length,
  });
}

/**
 * POST /api/agent-passport/kill-switch
 *
 * Admin emergency endpoint to activate or deactivate a kill switch order.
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
    const success = deactivateKillSwitch(parsed.data.orderId);
    return NextResponse.json({ success, orderId: parsed.data.orderId });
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
  });

  return NextResponse.json({
    success: true,
    order,
  }, { status: 201 });
}

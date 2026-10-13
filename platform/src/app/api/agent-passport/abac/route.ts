import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { evaluateAbacPolicy, type AbacPolicyRule, type EnvironmentalContext } from "@/lib/agent-passport/abac-engine";

export const dynamic = "force-dynamic";

const activeRules: AbacPolicyRule[] = [
  {
    ruleId: "rule-prod-cloud",
    capability: "cloud.deploy",
    resourcePrefix: "cloud:production",
    requiredSpiffePrefix: "spiffe://skillos.corp/ns/platform/sa/",
    requiredMfa: "high",
    requiresHealthyDevice: true,
  },
  {
    ruleId: "rule-financial-payroll",
    capability: "financial.transfer",
    resourcePrefix: "account:payroll",
    timeWindowUtc: [8, 18], // 08:00 to 18:00 UTC business hours
    requiredMfa: "high",
  },
];

const abacEvaluateSchema = z.object({
  capability: z.string().min(1),
  resource: z.string().min(1),
  context: z.object({
    spiffeId: z.string().optional(),
    currentHourUtc: z.number().int().min(0).max(23).optional(),
    mfaAssuranceLevel: z.enum(["none", "low", "high"]).optional(),
    devicePosture: z.enum(["healthy", "quarantined", "unknown"]).optional(),
  }),
});

/**
 * POST /api/agent-passport/abac
 *
 * Evaluates contextual ABAC policy attributes before capability grant.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = abacEvaluateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid ABAC request payload", issues: parsed.error.issues }, { status: 400 });
  }

  const { capability, resource, context } = parsed.data;
  const result = evaluateAbacPolicy(capability, resource, context as EnvironmentalContext, activeRules);

  return NextResponse.json({
    evaluated: true,
    capability,
    resource,
    ...result,
  });
}

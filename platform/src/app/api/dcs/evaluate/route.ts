import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { monitorDeploymentOperation } from "@/lib/dcs/behavioral-monitor";
import { deploymentConstitutionSchema } from "@/lib/dcs/schema";
import { DcsNormalizationError, normalizeDeploymentConstitutionInput } from "@/lib/dcs/normalize";

export const dynamic = "force-dynamic";

const operationSchema = z.object({
  domain: z.string().trim().min(1).max(100),
  dataRead: z.array(z.string().trim().min(1).max(300)).max(100).optional(),
  dataWrite: z.array(z.string().trim().min(1).max(300)).max(100).optional(),
  externalUrl: z.string().url().max(2_000).optional(),
  action: z.string().trim().min(1).max(160).optional(),
  outputTypes: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
}).strict();

const requestSchema = z.object({ constitution: z.unknown(), operation: operationSchema }).strict();

/** Evaluates a proposed operation; it neither persists an approval nor executes a side effect. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid evaluation request.", code: "INVALID_DCS_EVALUATION" }, { status: 400 });
  let constitutionInput: unknown;
  try { constitutionInput = normalizeDeploymentConstitutionInput(parsed.data.constitution); }
  catch (error) { return NextResponse.json({ error: error instanceof DcsNormalizationError ? error.message : "Invalid deployment constitution.", code: "INVALID_DCS_EVALUATION" }, { status: 400 }); }
  const constitution = deploymentConstitutionSchema.safeParse(constitutionInput);
  if (!constitution.success) return NextResponse.json({ error: constitution.error.issues[0]?.message ?? "Invalid deployment constitution.", code: "INVALID_DCS_EVALUATION" }, { status: 400 });
  const result = monitorDeploymentOperation(constitution.data, parsed.data.operation);
  return NextResponse.json({ result, execution: "not_started" }, { headers: { "Cache-Control": "no-store" } });
}

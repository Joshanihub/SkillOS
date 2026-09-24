import { NextRequest, NextResponse } from "next/server";
import { validateDeploymentConstitution } from "@/lib/dcs/validator";
import { deploymentConstitutionSchema } from "@/lib/dcs/schema";
import { DcsNormalizationError, normalizeDeploymentConstitutionInput } from "@/lib/dcs/normalize";

export const dynamic = "force-dynamic";

/** Validates an untrusted DCS document without persisting it or claiming certification. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let input: unknown;
  try { input = normalizeDeploymentConstitutionInput(await request.json()); }
  catch (error) { return NextResponse.json({ error: error instanceof DcsNormalizationError ? error.message : "Invalid deployment constitution.", code: "INVALID_DCS" }, { status: 400 }); }
  const parsed = deploymentConstitutionSchema.safeParse(input);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid deployment constitution.", code: "INVALID_DCS" }, { status: 400 });
  }
  const report = validateDeploymentConstitution(parsed.data);
  return NextResponse.json({ report }, { headers: { "Cache-Control": "no-store" } });
}

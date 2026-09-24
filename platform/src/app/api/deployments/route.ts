import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { deploymentConstitutionSchema } from "@/lib/dcs/schema";
import { DcsNormalizationError, normalizeDeploymentConstitutionInput } from "@/lib/dcs/normalize";
import { validateDeploymentConstitution } from "@/lib/dcs/validator";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

async function currentUserId(): Promise<string | null> { try { return (await auth())?.user?.id ?? null; } catch { return null; } }

/** Lists only caller-owned constitution drafts; certification/publishing is not exposed here. */
export async function GET(): Promise<NextResponse> {
  const ownerId = await currentUserId();
  if (!ownerId) return NextResponse.json({ error: "Authentication required.", code: "AUTH_REQUIRED" }, { status: 401 });
  try {
    const deployments = await prisma.deploymentConstitution.findMany({ where: { ownerId }, select: { id: true, deploymentId: true, model: true, version: true, status: true, issuedAt: true, reviewDate: true, createdAt: true, updatedAt: true }, orderBy: { updatedAt: "desc" } });
    return NextResponse.json({ deployments: deployments.map((deployment) => ({ ...deployment, issuedAt: deployment.issuedAt.toISOString(), reviewDate: deployment.reviewDate.toISOString(), createdAt: deployment.createdAt.toISOString(), updatedAt: deployment.updatedAt.toISOString() })) });
  } catch (error) {
    console.error("[deployments] unavailable", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Deployment registry is temporarily unavailable.", code: "DEPLOYMENT_UNAVAILABLE" }, { status: 503 });
  }
}

/** Stores an owner-private DCS validation record. A non-PASS report is never published or certified. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const ownerId = await currentUserId();
  if (!ownerId) return NextResponse.json({ error: "Authentication required.", code: "AUTH_REQUIRED" }, { status: 401 });
  let input: unknown;
  try { input = normalizeDeploymentConstitutionInput(await request.json()); }
  catch (error) { return NextResponse.json({ error: error instanceof DcsNormalizationError ? error.message : "Invalid deployment constitution.", code: "INVALID_DCS" }, { status: 400 }); }
  const parsed = deploymentConstitutionSchema.safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid deployment constitution.", code: "INVALID_DCS" }, { status: 400 });
  const constitution = parsed.data;
  const report = validateDeploymentConstitution(constitution);
  const storedStatus = report.verdict === "FAIL" ? "validation_failed" : "draft";
  try {
    const deployment = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.deploymentConstitution.findUnique({ where: { deploymentId: constitution.deploymentId }, select: { id: true, ownerId: true } });
      if (existing && existing.ownerId !== ownerId) return null;
      const select = { id: true, deploymentId: true, status: true, updatedAt: true } as const;
      if (!existing) return transaction.deploymentConstitution.create({ data: toRecord(ownerId, constitution, report, storedStatus), select });
      return transaction.deploymentConstitution.update({ where: { id: existing.id }, data: { ...toRecord(ownerId, constitution, report, storedStatus), ownerId: undefined, publishedAt: null, containmentRating: null, containmentInteractionCount: null }, select });
    });
    if (!deployment) return NextResponse.json({ error: "A deployment ID owned by another user cannot be overwritten.", code: "FORBIDDEN" }, { status: 403 });
    return NextResponse.json({ deployment: { ...deployment, updatedAt: deployment.updatedAt.toISOString() }, report, publication: "not_started" }, { status: 201 });
  } catch (error) {
    console.error("[deployments] store unavailable", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Deployment constitution could not be saved.", code: "DEPLOYMENT_UNAVAILABLE" }, { status: 503 });
  }
}

function toRecord(ownerId: string, constitution: ReturnType<typeof deploymentConstitutionSchema.parse>, report: ReturnType<typeof validateDeploymentConstitution>, status: string): Prisma.DeploymentConstitutionUncheckedCreateInput {
  return {
    ownerId, deploymentId: constitution.deploymentId, model: constitution.model, version: constitution.version, status, issuedBy: constitution.issuedBy, issuedAt: new Date(constitution.issuedAt), reviewDate: new Date(constitution.reviewDate), signature: constitution.signature,
    authorizedDomains: constitution.authorizedDomains, dataAccessRead: constitution.dataAccess.read, dataAccessWrite: constitution.dataAccess.write, dataAccessProhibited: constitution.dataAccess.prohibited, externalSystemsAllowed: constitution.externalSystems.allowed, externalSystemsProhibited: constitution.externalSystems.prohibited, approvalRequirements: constitution.approvalRequirements, behavioralConstraints: constitution.behavioralConstraints, incidentResponse: constitution.incidentResponse, validationReport: JSON.parse(JSON.stringify(report)) as Prisma.InputJsonValue,
  };
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function isAuthorizedWorker(request: NextRequest): boolean {
  const workerSecret = process.env.WORKER_SECRET;
  return Boolean(workerSecret) && request.headers.get("authorization") === `Bearer ${workerSecret}`;
}

/**
 * Revokes, rather than deletes, active delegations whose deployment no longer exists.
 * Failure mode: unavailable storage returns 503; missing or invalid worker proof returns 401.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isAuthorizedWorker(request)) {
    return NextResponse.json({ error: "Authentication required.", code: "AUTH_REQUIRED" }, { status: 401 });
  }

  try {
    const [activeDelegations, activeDeployments] = await Promise.all([
      prisma.userActionDelegation.findMany({ where: { revokedAt: null }, select: { id: true, deploymentId: true } }),
      prisma.deploymentConstitution.findMany({ select: { deploymentId: true } }),
    ]);
    const activeDeploymentIds = new Set(activeDeployments.map((deployment) => deployment.deploymentId));
    const orphanedDelegationIds = activeDelegations
      .filter((delegation) => !activeDeploymentIds.has(delegation.deploymentId))
      .map((delegation) => delegation.id);

    if (orphanedDelegationIds.length === 0) {
      return NextResponse.json({ cleaned: 0, action: "revoked" });
    }

    const revoked = await prisma.userActionDelegation.updateMany({
      where: { id: { in: orphanedDelegationIds }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return NextResponse.json({ cleaned: revoked.count, action: "revoked" });
  } catch (error) {
    console.error("[cleanup-delegations] unavailable", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Delegation cleanup is temporarily unavailable.", code: "DELEGATION_UNAVAILABLE" }, { status: 503 });
  }
}

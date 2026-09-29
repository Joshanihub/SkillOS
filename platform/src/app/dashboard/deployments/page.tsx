import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DcsWorkspace } from "./DcsWorkspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Deployment Governance — SkillOS Labs Inc", description: "Draft, validate, and govern private Deployment Constitution documents." };

export default async function DeploymentGovernancePage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?from=/dashboard/deployments");

  let dataAvailable = true;
  let deployments: Array<{ id: string; deploymentId: string; model: string; version: string; status: string; issuedAt: string; reviewDate: string; updatedAt: string }> = [];
  try {
    const stored = await prisma.deploymentConstitution.findMany({
      where: { ownerId: session.user.id }, orderBy: { updatedAt: "desc" },
      select: { id: true, deploymentId: true, model: true, version: true, status: true, issuedAt: true, reviewDate: true, updatedAt: true },
    });
    deployments = stored.map((deployment) => ({ ...deployment, issuedAt: deployment.issuedAt.toISOString(), reviewDate: deployment.reviewDate.toISOString(), updatedAt: deployment.updatedAt.toISOString() }));
  } catch (error) {
    dataAvailable = false;
    console.error(`[dashboard/deployments] unavailable: ${error instanceof Error ? error.name : "unknown"}\n`);
  }
  return <div className="container section"><DcsWorkspace initialDeployments={deployments} dataAvailable={dataAvailable} /></div>;
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Workforce, OrganizationData } from "./Workforce";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Multi-Agent Workforce | SkillOS Labs Inc",
  description: "Collaborative agent orchestration, team workspace management, and shared automation governance.",
};

export default async function WorkforcePage({ searchParams }: { searchParams: Promise<{ invite?: string }> }): Promise<React.JSX.Element> {
  const session = await auth();
  const params = await searchParams;
  if (!session?.user?.id) {
    const destination = params.invite ? `/dashboard/workforce?invite=${encodeURIComponent(params.invite)}` : "/dashboard/workforce";
    redirect(`/login?from=${encodeURIComponent(destination)}`);
  }

  let initialOrgs: OrganizationData[] = [];
  let initialOrgsAvailable = true;

  try {
    const memberships = await prisma.orgMembership.findMany({
      where: { userId: session.user.id },
      include: {
        org: {
          include: {
            members: {
              include: {
                user: {
                  select: { id: true, name: true, email: true, image: true },
                },
              },
              orderBy: { invitedAt: "asc" },
            },
            workflows: {
              select: { id: true, name: true, status: true, triggerType: true, updatedAt: true },
            },
            connectors: {
              select: { id: true, connectorId: true },
            },
          },
        },
      },
      orderBy: { invitedAt: "asc" },
    });

    initialOrgs = memberships.map((m) => ({
      membershipId: m.id,
      myRole: m.role,
      joinedAt: m.joinedAt?.toISOString() ?? null,
      id: m.org.id,
      name: m.org.name,
      slug: m.org.slug,
      description: m.org.description,
      plan: m.org.plan,
      verified: m.org.verified,
      createdAt: m.org.createdAt.toISOString(),
      memberCount: m.org.members.length,
      members: m.org.members.map((mem) => ({
        id: mem.id,
        userId: mem.userId,
        name: mem.user.name ?? "Team Member",
        email: mem.user.email ?? "no-email",
        image: mem.user.image,
        role: mem.role,
        joinedAt: mem.joinedAt?.toISOString() ?? null,
      })),
      workflows: m.org.workflows.map((wf) => ({
        id: wf.id,
        name: wf.name,
        status: wf.status,
        triggerType: wf.triggerType,
        updatedAt: wf.updatedAt.toISOString(),
      })),
      connectorCount: m.org.connectors.length,
    }));
  } catch (error) {
    initialOrgsAvailable = false;
    console.error("[workforce-page] Organization data is unavailable", { errorType: error instanceof Error ? error.name : "unknown" });
  }

  let initialOrgUsage = null;
  if (initialOrgs.length > 0) {
    try {
      const { getAggregatedOrgUsage } = await import("@/lib/aggregated-stats");
      initialOrgUsage = await getAggregatedOrgUsage(initialOrgs[0].id, initialOrgs[0].plan);
    } catch {
      // Non-fatal, gracefully fall back to client fetch
    }
  }

  return (
    <Workforce
      initialOrgs={initialOrgs}
      initialOrgsAvailable={initialOrgsAvailable}
      currentUserId={session.user.id}
      invitationToken={params.invite}
      initialUsage={initialOrgUsage}
    />
  );
}

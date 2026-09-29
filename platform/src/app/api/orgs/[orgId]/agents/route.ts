import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const assignAgentSchema = z.object({
  name: z.string().trim().min(2).max(64),
  skillName: z.string().trim().min(2).max(64),
  description: z.string().trim().max(256).optional(),
  avatar: z.string().trim().optional(),
});

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

/**
 * GET /api/orgs/[orgId]/agents
 * Returns all autonomous agents assigned to this organization.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { orgId } = await params;

  try {
    const callerMembership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: session.user.id, orgId } },
    });

    if (!callerMembership) {
      return errorResponse(403, "Access denied to this organization.", "FORBIDDEN");
    }

    const agentMembers = await prisma.orgMembership.findMany({
      where: { orgId, role: "agent" },
      include: {
        user: {
          select: { id: true, name: true, email: true, image: true, bio: true },
        },
      },
      orderBy: { invitedAt: "desc" },
    });

    return NextResponse.json({
      agents: agentMembers.map((m) => ({
        id: m.id,
        userId: m.userId,
        name: m.user.name ?? "Autonomous Agent",
        email: m.user.email,
        image: m.user.image,
        specialty: m.user.bio ?? "Specialist Agent",
        role: "agent",
        joinedAt: m.joinedAt?.toISOString() ?? m.invitedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("[org-agents-api] GET failed:", error instanceof Error ? error.message : "unknown");
    return errorResponse(500, "Failed to load organization agents.", "INTERNAL_ERROR");
  }
}

/**
 * POST /api/orgs/[orgId]/agents
 * Assigns an autonomous agent to the organization workforce.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { orgId } = await params;

  try {
    const callerMembership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: session.user.id, orgId } },
    });

    if (!callerMembership || (callerMembership.role !== "owner" && callerMembership.role !== "admin")) {
      return errorResponse(
        403,
        "Only team owners or administrators can assign agents to this organization.",
        "FORBIDDEN"
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = assignAgentSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(422, parsed.error.issues[0]?.message ?? "Invalid agent parameters.", "VALIDATION_ERROR");
    }

    const { name, skillName, description } = parsed.data;
    const agentSlug = name.toLowerCase().replace(/[^a-z0-9]/g, "-").slice(0, 24);
    const uniqueAgentEmail = `agent-${agentSlug}-${Date.now().toString(36)}@agent.SkillOS Labs Inc.internal`;

    // 1. Create agent user record
    const agentUser = await prisma.user.create({
      data: {
        name: `Agent: ${name}`,
        email: uniqueAgentEmail,
        role: "user", // Base role is user so standard relations hold
        bio: `Specialty: ${skillName}${description ? ` — ${description}` : ""}`,
      },
    });

    // 2. Assign agent to organization as an 'agent' member
    const newMembership = await prisma.orgMembership.create({
      data: {
        orgId,
        userId: agentUser.id,
        role: "agent",
        joinedAt: new Date(),
      },
      include: {
        user: { select: { id: true, name: true, email: true, image: true, bio: true } },
      },
    });

    return NextResponse.json(
      {
        success: true,
        agent: {
          id: newMembership.id,
          userId: newMembership.userId,
          name: newMembership.user.name,
          email: newMembership.user.email,
          image: newMembership.user.image,
          specialty: newMembership.user.bio,
          role: "agent",
          joinedAt: newMembership.joinedAt?.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[org-agents-api] POST failed:", error instanceof Error ? error.message : "unknown");
    return errorResponse(500, "Failed to assign agent to organization.", "INTERNAL_ERROR");
  }
}

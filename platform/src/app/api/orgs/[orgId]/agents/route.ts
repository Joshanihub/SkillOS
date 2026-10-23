import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { AgentCoordinatorError, createAgentSeat } from "@/lib/agent-coordinator";
import { getAllSkills, loadVerifiedSkillArtifact } from "@/lib/skill-reader";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const agentConfigurationSchema = z.object({
  model: z.string().trim().min(1).max(120).optional(),
  temperature: z.number().min(0).max(1).optional(),
  maxTokens: z.number().int().min(1).max(8192).optional(),
}).strict();

const assignAgentSchema = z.object({
  name: z.string().trim().min(2).max(64),
  skillName: z.string().trim().min(2).max(64),
  description: z.string().trim().max(256).optional(),
  config: agentConfigurationSchema.optional(),
}).strict();

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } });
}

function isOrganizationAdministrator(role: string): boolean {
  return role === "owner" || role === "admin";
}

function seatCodeFor(orgId: string, name: string): string {
  const nameSlug = name.normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 24);
  const orgSuffix = orgId.slice(-8).replace(/[^A-Za-z0-9]/g, "").toLowerCase();
  return `org-${orgSuffix}-${nameSlug || "agent"}`.slice(0, 64);
}

async function loadExecutableSkillOptions() {
  const skills = await getAllSkills();
  const candidates = skills.filter((skill) => skill.status === "stable" || skill.status === "experimental");
  const verified = await Promise.all(candidates.map(async (skill) => {
    const artifact = await loadVerifiedSkillArtifact(skill.skillName).catch(() => null);
    return artifact ? {
      skillName: artifact.skill.skillName,
      displayName: artifact.skill.displayName,
      domain: artifact.skill.domain,
      tier: artifact.skill.tier,
      accessLevel: artifact.skill.accessLevel,
      description: artifact.skill.description,
    } : null;
  }));
  return verified.filter((skill): skill is NonNullable<typeof skill> => skill !== null);
}

/**
 * GET /api/orgs/[orgId]/agents
 * Lists real persisted AgentSeat records and their latest recorded execution state.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ orgId: string }> },
): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return errorResponse(401, "Unauthorized", "UNAUTHORIZED");

  const { orgId } = await params;

  try {
    const membership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: session.user.id, orgId } },
      select: { joinedAt: true },
    });
    if (!membership?.joinedAt) return errorResponse(403, "Access denied to this organization.", "FORBIDDEN");

    const [seats, legacyAgentMembershipCount, skills] = await Promise.all([
      prisma.agentSeat.findMany({
        where: { orgId },
        include: {
          executions: {
            orderBy: { startedAt: "desc" },
            take: 1,
            select: { status: true, startedAt: true },
          },
          _count: { select: { executions: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.orgMembership.count({ where: { orgId, role: "agent" } }),
      loadExecutableSkillOptions(),
    ]);

    return NextResponse.json({
      agents: seats.map((seat) => ({
        id: seat.id,
        seatCode: seat.seatCode,
        name: seat.displayName ?? seat.seatCode,
        description: seat.description,
        skillName: seat.skillName,
        status: seat.status,
        createdAt: seat.createdAt.toISOString(),
        executionCount: seat._count.executions,
        lastExecutionStatus: seat.executions[0]?.status ?? null,
        lastExecutionAt: seat.executions[0]?.startedAt.toISOString() ?? null,
      })),
      legacyAgentMembershipCount,
      skills,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[org-agents-api] GET failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return errorResponse(503, "Organization agent data is temporarily unavailable.", "AGENT_DATA_UNAVAILABLE");
  }
}

/**
 * POST /api/orgs/[orgId]/agents
 * Creates an executable agent seat owned by the caller and scoped to this organization.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ orgId: string }> },
): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return errorResponse(401, "Unauthorized", "UNAUTHORIZED");

  const { orgId } = await params;
  let membership;
  try {
    membership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: session.user.id, orgId } },
      select: { role: true, joinedAt: true },
    });
  } catch (error) {
    console.error("[org-agents-api] membership check failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return errorResponse(503, "Organization access could not be verified. Try again shortly.", "ORGANIZATION_ACCESS_UNAVAILABLE");
  }
  if (!membership?.joinedAt || !isOrganizationAdministrator(membership.role)) {
    return errorResponse(403, "Only a joined organization owner or admin can configure agent seats.", "FORBIDDEN");
  }

  const rawBody: unknown = await request.json().catch(() => null);
  const parsed = assignAgentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid agent configuration.", code: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 422 });
  }

  try {
    const artifact = await loadVerifiedSkillArtifact(parsed.data.skillName);
    if (!artifact || artifact.skill.status === "deprecated" || artifact.skill.status === "draft") {
      return errorResponse(422, "Choose an active registry skill whose artifact passes verification.", "SKILL_NOT_EXECUTABLE");
    }

    const seat = await createAgentSeat({
      userId: session.user.id,
      orgId,
      seatCode: seatCodeFor(orgId, parsed.data.name),
      displayName: parsed.data.name,
      description: parsed.data.description,
      skillName: artifact.skill.skillName,
      config: parsed.data.config,
    });

    return NextResponse.json({
      success: true,
      agent: {
        id: seat.id,
        seatCode: seat.seatCode,
        name: seat.displayName ?? seat.seatCode,
        description: seat.description,
        skillName: seat.skillName,
        status: seat.status,
        createdAt: seat.createdAt.toISOString(),
        executionCount: 0,
        lastExecutionStatus: null,
        lastExecutionAt: null,
      },
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AgentCoordinatorError && error.code === "SEAT_CODE_EXISTS") {
      return errorResponse(409, "An agent seat with this designation already exists for the organization owner.", "SEAT_CODE_EXISTS");
    }
    if (error instanceof AgentCoordinatorError && error.code === "INVALID_AGENT_CONFIGURATION") {
      return errorResponse(422, error.message, error.code);
    }
    console.error("[org-agents-api] POST failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return errorResponse(503, "The agent seat could not be saved. No synthetic user or organization member was created.", "AGENT_SEAT_CREATE_FAILED");
  }
}

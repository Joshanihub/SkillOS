import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const createOrgSchema = z.object({
  name: z.string().trim().min(2, "Team name must be at least 2 characters").max(64),
  description: z.string().trim().max(256).optional(),
  slug: z.string().trim().min(3).max(48).regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric and hyphens").optional(),
});

/**
 * Lists all organizations the authenticated user belongs to with member lists and resource counts.
 */
export async function GET(): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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

    const orgs = memberships.map((m) => ({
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
      workflows: m.org.workflows,
      connectorCount: m.org.connectors.length,
    }));

    return NextResponse.json({ orgs });
  } catch (error) {
    console.error("[orgs-api] GET failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Failed to load organizations" }, { status: 500 });
  }
}

/**
 * Creates a new organization and assigns the authenticated user as the 'owner'.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createOrgSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid organization data." },
      { status: 422 }
    );
  }

  const { name, description } = parsed.data;
  let targetSlug = parsed.data.slug || slugify(name);
  if (!targetSlug || targetSlug.length < 3) {
    targetSlug = `team-${Date.now().toString(36)}`;
  }

  try {
    const existingOrg = await prisma.orgAccount.findUnique({
      where: { slug: targetSlug },
      select: { id: true },
    });

    if (existingOrg) {
      targetSlug = `${targetSlug}-${Math.floor(Math.random() * 900 + 100)}`;
    }

    const newOrg = await prisma.$transaction(async (tx) => {
      const org = await tx.orgAccount.create({
        data: {
          name,
          slug: targetSlug,
          description: description || null,
          plan: "team",
        },
      });

      await tx.orgMembership.create({
        data: {
          orgId: org.id,
          userId: session.user.id,
          role: "owner",
          joinedAt: new Date(),
        },
      });

      return org;
    });

    return NextResponse.json(
      {
        success: true,
        org: {
          id: newOrg.id,
          name: newOrg.name,
          slug: newOrg.slug,
          description: newOrg.description,
          plan: newOrg.plan,
          myRole: "owner",
          memberCount: 1,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[orgs-api] POST failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Failed to create organization." }, { status: 500 });
  }
}

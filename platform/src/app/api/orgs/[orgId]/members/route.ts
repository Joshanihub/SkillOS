import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const addMemberSchema = z.object({
  email: z.string().trim().email("Please provide a valid email address."),
  role: z.enum(["admin", "member"]).default("member"),
});

const removeMemberSchema = z.object({
  memberId: z.string().trim().min(1),
});

/**
 * Adds a new member to the organization by email.
 * Requires caller to be an 'owner' or 'admin' of the target org.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;

  // Check caller authorization
  const callerMembership = await prisma.orgMembership.findUnique({
    where: {
      userId_orgId: {
        userId: session.user.id,
        orgId,
      },
    },
  });

  if (!callerMembership || (callerMembership.role !== "owner" && callerMembership.role !== "admin")) {
    return NextResponse.json(
      { error: "Only team owners or administrators can invite new members." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = addMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid member data." },
      { status: 422 }
    );
  }

  const { email, role } = parsed.data;

  try {
    // Look for existing user or create a placeholder for this email
    let targetUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, image: true },
    });

    if (!targetUser) {
      targetUser = await prisma.user.create({
        data: {
          email,
          name: email.split("@")[0],
          role: "user",
        },
        select: { id: true, name: true, email: true, image: true },
      });
    }

    // Check if already in org
    const existingMembership = await prisma.orgMembership.findUnique({
      where: {
        userId_orgId: {
          userId: targetUser.id,
          orgId,
        },
      },
    });

    if (existingMembership) {
      return NextResponse.json(
        { error: "This user is already a member of this organization." },
        { status: 409 }
      );
    }

    const newMembership = await prisma.orgMembership.create({
      data: {
        orgId,
        userId: targetUser.id,
        role,
        joinedAt: new Date(),
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, image: true },
        },
      },
    });

    return NextResponse.json(
      {
        success: true,
        member: {
          id: newMembership.id,
          userId: newMembership.userId,
          name: newMembership.user.name ?? email.split("@")[0],
          email: newMembership.user.email ?? email,
          image: newMembership.user.image,
          role: newMembership.role,
          joinedAt: newMembership.joinedAt?.toISOString() ?? null,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[org-members-api] POST failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Failed to add member to organization." }, { status: 500 });
  }
}

/**
 * Removes a member from the organization.
 * Requires caller to be an 'owner' or 'admin'. Cannot remove the last owner.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;

  // Check caller authorization
  const callerMembership = await prisma.orgMembership.findUnique({
    where: {
      userId_orgId: {
        userId: session.user.id,
        orgId,
      },
    },
  });

  if (!callerMembership || (callerMembership.role !== "owner" && callerMembership.role !== "admin")) {
    return NextResponse.json(
      { error: "Only team owners or administrators can remove members." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = removeMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid member identifier." }, { status: 400 });
  }

  try {
    const target = await prisma.orgMembership.findUnique({
      where: { id: parsed.data.memberId },
    });

    if (!target || target.orgId !== orgId) {
      return NextResponse.json({ error: "Member not found in this organization." }, { status: 404 });
    }

    if (target.role === "owner") {
      const ownerCount = await prisma.orgMembership.count({
        where: { orgId, role: "owner" },
      });
      if (ownerCount <= 1) {
        return NextResponse.json(
          { error: "Cannot remove the only owner of the organization. Transfer ownership first." },
          { status: 400 }
        );
      }
    }

    await prisma.orgMembership.delete({
      where: { id: target.id },
    });

    return NextResponse.json({ success: true, memberId: target.id });
  } catch (error) {
    console.error("[org-members-api] DELETE failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Failed to remove member." }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendOrganizationInvitationEmail } from "@/lib/email";
import { createInvitationSecret, normalizeInvitationEmail } from "@/lib/org-invitations";

export const dynamic = "force-dynamic";

const addMemberSchema = z.object({
  email: z.string().trim().email("Please provide a valid email address."),
  role: z.enum(["admin", "member"]).default("member"),
});

const removeMemberSchema = z.object({
  memberId: z.string().trim().min(1),
});

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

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
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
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
    return errorResponse(
      403,
      "Only team owners or administrators can invite new members.",
      "FORBIDDEN"
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "Invalid JSON payload", "INVALID_JSON");
  }

  const parsed = addMemberSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      422,
      parsed.error.issues[0]?.message ?? "Invalid member data.",
      "VALIDATION_ERROR"
    );
  }

  const email = normalizeInvitationEmail(parsed.data.email);
  const role = parsed.data.role;

  try {
    const organization = await prisma.orgAccount.findUnique({
      where: { id: orgId },
      select: { id: true, name: true },
    });
    if (!organization) return errorResponse(404, "Organization not found.", "ORG_NOT_FOUND");

    const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existingUser) {
      const existingMembership = await prisma.orgMembership.findUnique({ where: { userId_orgId: { userId: existingUser.id, orgId } } });
      if (existingMembership) return errorResponse(409, "This user is already a member of this organization.", "ALREADY_MEMBER");
    }

    const secret = createInvitationSecret();
    const invitation = await prisma.orgInvitation.upsert({
      where: { orgId_email: { orgId, email } },
      create: { orgId, email, role, tokenHash: secret.tokenHash, invitedByUserId: session.user.id, expiresAt: secret.expiresAt },
      update: { role, tokenHash: secret.tokenHash, invitedByUserId: session.user.id, expiresAt: secret.expiresAt, acceptedAt: null },
    });

    const platformOrigin = process.env.NEXTAUTH_URL?.trim() || req.nextUrl.origin;
    const acceptanceUrl = new URL("/dashboard/workforce", platformOrigin);
    acceptanceUrl.searchParams.set("invite", secret.token);
    const delivery = await sendOrganizationInvitationEmail({
      recipientEmail: email,
      organizationName: organization.name,
      inviterName: session.user.name,
      role,
      acceptanceUrl: acceptanceUrl.toString(),
    });

    if (delivery !== "sent") {
      return NextResponse.json({
        error: "Invitation is pending but email delivery is unavailable. Configure Resend and retry to send it.",
        code: delivery === "unconfigured" ? "INVITATION_EMAIL_UNCONFIGURED" : "INVITATION_EMAIL_FAILED",
        invitation: { id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt.toISOString() },
      }, { status: 503 });
    }

    return NextResponse.json(
      {
        invitation: { id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt.toISOString() },
        delivery: "sent",
      },
      { status: 202 }
    );
  } catch (error) {
    console.error("[org-members-api] invitation failed:", error instanceof Error ? error.name : "unknown");
    return errorResponse(500, "Failed to create organization invitation.", "INVITATION_UNAVAILABLE");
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
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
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
    return errorResponse(
      403,
      "Only team owners or administrators can remove members.",
      "FORBIDDEN"
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "Invalid JSON payload", "INVALID_JSON");
  }

  const parsed = removeMemberSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, "Invalid member identifier.", "VALIDATION_ERROR");
  }

  try {
    const target = await prisma.orgMembership.findUnique({
      where: { id: parsed.data.memberId },
    });

    if (!target || target.orgId !== orgId) {
      return errorResponse(404, "Member not found in this organization.", "NOT_FOUND");
    }

    if (target.role === "owner") {
      const ownerCount = await prisma.orgMembership.count({
        where: { orgId, role: "owner" },
      });
      if (ownerCount <= 1) {
        return errorResponse(
          400,
          "Cannot remove the only owner of the organization. Transfer ownership first.",
          "CANNOT_REMOVE_LAST_OWNER"
        );
      }
    }

    await prisma.orgMembership.delete({
      where: { id: target.id },
    });

    return NextResponse.json({ success: true, memberId: target.id });
  } catch (error) {
    console.error("[org-members-api] DELETE failed:", error instanceof Error ? error.message : "unknown");
    return errorResponse(500, "Failed to remove member.", "INTERNAL_ERROR");
  }
}

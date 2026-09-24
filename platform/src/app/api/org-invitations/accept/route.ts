import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hashInvitationToken, normalizeInvitationEmail } from "@/lib/org-invitations";

export const dynamic = "force-dynamic";

const acceptSchema = z.object({ token: z.string().min(40).max(256) });

/**
 * Accepts an organization invitation for the signed-in account only.
 * Failure mode: expired, mismatched, used, or malformed bearer tokens never
 * grant membership and return structured errors without exposing invite details.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    return NextResponse.json({ error: "Sign in with the invited email address before accepting.", code: "UNAUTHORIZED" }, { status: 401 });
  }

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON payload.", code: "INVALID_JSON" }, { status: 400 }); }
  const parsed = acceptSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid invitation token.", code: "INVALID_INVITATION" }, { status: 422 });

  try {
    const invitation = await prisma.orgInvitation.findUnique({ where: { tokenHash: hashInvitationToken(parsed.data.token) } });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt <= new Date()) {
      return NextResponse.json({ error: "This invitation is invalid, expired, or already accepted.", code: "INVITATION_UNAVAILABLE" }, { status: 410 });
    }
    if (invitation.email !== normalizeInvitationEmail(session.user.email)) {
      return NextResponse.json({ error: "Sign in with the invited email address to accept this invitation.", code: "INVITATION_EMAIL_MISMATCH" }, { status: 403 });
    }

    const membership = await prisma.$transaction(async (transaction) => {
      const existing = await transaction.orgMembership.findUnique({ where: { userId_orgId: { userId: session.user.id, orgId: invitation.orgId } } });
      if (!existing) {
        await transaction.orgMembership.create({ data: { userId: session.user.id, orgId: invitation.orgId, role: invitation.role, invitedAt: invitation.createdAt, joinedAt: new Date() } });
      }
      await transaction.orgInvitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
      return existing;
    });

    return NextResponse.json({ accepted: true, alreadyMember: Boolean(membership), orgId: invitation.orgId });
  } catch (error) {
    console.error("[org-invitation-accept] unavailable", { errorType: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json({ error: "Invitation acceptance could not be completed. Please try again.", code: "INVITATION_ACCEPTANCE_UNAVAILABLE" }, { status: 503 });
  }
}

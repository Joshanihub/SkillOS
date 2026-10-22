import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { publishChangelogUpdateEvents } from "@/lib/changelog-update-events";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({ id: z.string().cuid("Invalid entry ID.") });
const bodySchema = z.object({
  visibility: z.enum(["PUBLIC", "INTERNAL"]),
});

/**
 * PATCH /api/changelog/[id]/visibility
 *
 * Allows an admin to promote an INTERNAL entry to PUBLIC (or demote back).
 * This is the primary way a security or governance commit surfaced via auto-sync
 * is reviewed and deliberately published to the public changelog.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  let session: { user: { id?: string; role?: string } } | null = null;
  try {
    session = await auth();
  } catch (error) {
    console.error("[changelog/visibility] Auth failed:", error instanceof Error ? error.message : "unknown");
  }
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Authentication required.", code: "UNAUTHENTICATED" }, { status: 401 });
  }
  if ((session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Administrator access required.", code: "FORBIDDEN" }, { status: 403 });
  }

  const resolvedParams = paramsSchema.safeParse(await params);
  if (!resolvedParams.success) {
    return NextResponse.json({ error: "Invalid entry ID.", code: "INVALID_PARAMS" }, { status: 400 });
  }

  const parsedBody = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: parsedBody.error.issues[0]?.message ?? "visibility must be PUBLIC or INTERNAL.", code: "INVALID_BODY" },
      { status: 400 },
    );
  }

  try {
    const entry = await prisma.$transaction(async (transaction) => {
      const updatedEntry = await transaction.changelogEntry.update({
        where: { id: resolvedParams.data.id },
        data: { visibility: parsedBody.data.visibility },
        select: {
          id: true,
          version: true,
          title: true,
          description: true,
          affectedSections: true,
          visibility: true,
          type: true,
          source: true,
        },
      });

      if (updatedEntry.visibility === "PUBLIC") {
        await publishChangelogUpdateEvents(
          transaction,
          updatedEntry,
          updatedEntry.source === "MANUAL" ? "MANUAL" : "AUTO_SYNC",
          session.user.id,
        );
        await transaction.updateEvent.updateMany({
          where: { audience: "USER", itemType: "changelog", itemRef: updatedEntry.id },
          data: { publishedAt: new Date() },
        });
      } else {
        await transaction.updateEvent.updateMany({
          where: { audience: "USER", itemType: "changelog", itemRef: updatedEntry.id },
          data: { publishedAt: null },
        });
      }

      return updatedEntry;
    });
    return NextResponse.json({ entry });
  } catch (error: unknown) {
    // Prisma P2025 = record not found
    if (typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "P2025") {
      return NextResponse.json({ error: "Changelog entry not found.", code: "NOT_FOUND" }, { status: 404 });
    }
    console.error("[changelog/visibility] Update failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Could not update visibility.", code: "UPDATE_FAILED" }, { status: 503 });
  }
}

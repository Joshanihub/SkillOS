/**
 * api/admin/waitlist/data/route.ts
 *
 * API endpoint for enhanced admin waitlist dashboard
 * Returns entries with computed stats for client-side filtering
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();

  if (!session?.user || (session.user.role !== "admin" && session.user.role !== "platform_owner")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [entries, totalCount] = await Promise.all([
      prisma.waitlistEntry.findMany({
        orderBy: { createdAt: "desc" },
        take: 500,
        select: {
          id: true,
          email: true,
          name: true,
          useCase: true,
          source: true,
          plan: true,
          createdAt: true,
        },
      }),
      prisma.waitlistEntry.count(),
    ]);

    // Calculate weekly growth
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
    
    const lastWeekCount = await prisma.waitlistEntry.count({
      where: { createdAt: { gte: oneWeekAgo } },
    });

    const weeklyGrowth = totalCount > 0 
      ? Math.round((lastWeekCount / totalCount) * 100)
      : 0;

    const stats = {
      total: totalCount,
      homepage: entries.filter((e) => e.source === "homepage").length,
      lastSignup: entries[0]?.createdAt ?? null,
      weeklyGrowth,
    };

    return NextResponse.json({ entries, stats });
  } catch (error) {
    console.error("[admin/waitlist/data] Failed to load:", error);
    return NextResponse.json(
      { error: "Failed to load waitlist data" },
      { status: 500 }
    );
  }
}

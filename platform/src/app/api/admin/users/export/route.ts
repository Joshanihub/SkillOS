/**
 * GET /api/admin/users/export
 * Export user list as CSV.
 * Admin-only.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "platform_owner") {
    return NextResponse.json({ error: "Platform owner access required" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const query = searchParams.get("q")?.trim() ?? "";
  const planFilter = searchParams.get("plan") ?? "";

  try {
    const where = {
      AND: [
        query
          ? {
            OR: [
              { name: { contains: query, mode: "insensitive" as const } },
              { email: { contains: query, mode: "insensitive" as const } },
              { githubHandle: { contains: query, mode: "insensitive" as const } },
            ],
          }
          : {},
        planFilter ? { subscription: { plan: planFilter } } : {},
      ],
    };

    const users = await prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        email: true,
        githubHandle: true,
        role: true,
        createdAt: true,
        subscription: {
          select: {
            plan: true,
            status: true,
          },
        },
        _count: {
          select: {
            apiKeys: true,
            contributions: true,
            orgMemberships: true,
          },
        },
      },
    });

    // Generate CSV
    const headers = [
      "User ID",
      "Name",
      "Email",
      "GitHub Handle",
      "Role",
      "Plan",
      "Status",
      "API Keys",
      "Contributions",
      "Organizations",
      "Joined",
    ];

    const rows = users.map((user) => [
      user.id,
      user.name ?? "",
      user.email ?? "",
      user.githubHandle ?? "",
      user.role,
      user.subscription?.plan ?? "free",
      user.subscription?.status ?? "active",
      user._count.apiKeys.toString(),
      user._count.contributions.toString(),
      user._count.orgMemberships.toString(),
      user.createdAt.toISOString(),
    ]);

    const csv = [
      headers.join(","),
      ...rows.map((row) => row.map((cell) => `"${cell}"`).join(",")),
    ].join("\n");

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="users-export-${new Date().toISOString().split("T")[0]}.csv"`,
      },
    });
  } catch (error) {
    console.error("[admin/users/export] Error exporting users:", error);
    return NextResponse.json(
      { error: "Failed to export users" },
      { status: 500 }
    );
  }
}

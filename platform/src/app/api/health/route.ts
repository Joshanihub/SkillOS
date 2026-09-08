import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    // Quick DB connectivity check
    await prisma.$queryRaw`SELECT 1`;

    // Fetch the Skill table count
    const skillCount = await prisma.skill.count();
    
    // Fetch the Memory count
    const memoryCount = await prisma.memoryRecord.count();

    return NextResponse.json({
      status: "ok",
      database: "connected",
      skillCount,
      skillsInRegistry: skillCount,
      memoryRecords: memoryCount,
      timestamp: new Date().toISOString()
    });
  } catch (error: unknown) {
    console.error("[Health API Error]", error);
    return NextResponse.json(
      {
        status: "degraded",
        database: "unavailable",
        error: "Database connectivity check failed",
        code: "DATABASE_UNAVAILABLE",
      },
      { status: 503 }
    );
  }
}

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
      skillsInRegistry: skillCount,
      memoryRecords: memoryCount,
      timestamp: new Date().toISOString()
    });
  } catch (error: any) {
    console.error("[Health API Error]", error);
    return NextResponse.json({
      status: "error",
      database: "disconnected",
      error: error.message
    }, { status: 503 });
  }
}

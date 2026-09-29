import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const CreateMemorySchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
  category: z.enum(["adr", "standard", "execution_pattern", "agent_context"]),
  content: z.string().trim().min(5, "Content must be at least 5 characters").max(10000),
  tags: z.array(z.string().trim().min(1)).default([]),
  authorSkill: z.string().trim().max(100).optional(),
});

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category");
  const query = searchParams.get("q")?.toLowerCase();
  const limitParam = parseInt(searchParams.get("limit") ?? "50", 10);
  const pageSize = Math.min(Math.max(1, isNaN(limitParam) ? 50 : limitParam), 100);
  const cursor = searchParams.get("cursor");

  try {
    const andConditions: any[] = [
      {
        OR: [
          { userId: session.user.id },
          { userId: null, isSeeded: true },
        ],
      },
    ];

    if (category) {
      andConditions.push({ category });
    }

    if (query && query.trim()) {
      const q = query.trim();
      andConditions.push({
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { content: { contains: q, mode: "insensitive" } },
          { authorSkill: { contains: q, mode: "insensitive" } },
          { tags: { has: q } },
        ],
      });
    }

    const records = await prisma.memoryRecord.findMany({
      where: {
        AND: andConditions,
      },
      orderBy: { timestamp: "desc" },
      take: pageSize + 1,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });

    let nextCursor: string | null = null;
    if (records.length > pageSize) {
      const nextItem = records.pop();
      nextCursor = nextItem?.id ?? null;
    }

    return NextResponse.json({ records, nextCursor });
  } catch (error) {
    console.error("[api/memory] Error fetching records:", error);
    return errorResponse(500, "Failed to fetch memory records", "SERVER_ERROR");
  }
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateMemorySchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      400,
      parsed.error.issues[0]?.message ?? "Invalid memory payload",
      "VALIDATION_ERROR"
    );
  }

  const data = parsed.data;

  try {
    const memory = await prisma.memoryRecord.create({
      data: {
        userId: session.user.id,
        title: data.title,
        category: data.category,
        content: data.content,
        tags: data.tags,
        authorSkill: data.authorSkill,
        isSeeded: false,
      },
    });

    return NextResponse.json({ memory }, { status: 201 });
  } catch (error) {
    console.error("[api/memory] Error creating record:", error);
    return errorResponse(500, "Failed to create memory record", "SERVER_ERROR");
  }
}

export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return errorResponse(400, "Missing memory record id", "INVALID_ID");
  }

  try {
    // Atomic ownership-checked delete — no TOCTOU race between find and delete.
    // deleteMany returns count=0 when the record doesn't exist or belongs to
    // a different user, which we surface as 404.
    const result = await prisma.memoryRecord.deleteMany({
      where: { id, userId: session.user.id, isSeeded: false },
    });

    if (result.count === 0) {
      return errorResponse(404, "Memory record not found or not owned by user", "NOT_FOUND");
    }

    return NextResponse.json({ success: true, id });
  } catch (error) {
    console.error("[api/memory] Error deleting record:", error);
    return errorResponse(500, "Failed to delete memory record", "SERVER_ERROR");
  }
}

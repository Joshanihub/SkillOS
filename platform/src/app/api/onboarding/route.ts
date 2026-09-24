import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  action: z.enum(["registry_opened", "dismiss"]),
});

/** Records only server-observed onboarding actions; it never fabricates activation. */
export async function POST(request: NextRequest) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

  const payload = requestSchema.safeParse(await request.json().catch(() => null));
  if (!payload.success) return NextResponse.json({ error: "Invalid onboarding action", code: "INVALID_REQUEST" }, { status: 400 });

  const timestamp = new Date();
  const progress = await prisma.onboardingProgress.upsert({
    where: { userId: session.user.id },
    create: {
      userId: session.user.id,
      registryOpenedAt: payload.data.action === "registry_opened" ? timestamp : undefined,
      dismissedAt: payload.data.action === "dismiss" ? timestamp : undefined,
    },
    update: payload.data.action === "registry_opened" ? { registryOpenedAt: timestamp } : { dismissedAt: timestamp },
    select: { apiKeyCreatedAt: true, registryOpenedAt: true, dismissedAt: true },
  });
  return NextResponse.json({ progress });
}

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { probeStoredConnector } from "@/lib/connector-probe";

export const dynamic = "force-dynamic";

/** Tests only the signed-in user's stored credential and never returns its value. */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

  const { slug } = await params;
  const result = await probeStoredConnector({ userId: session.user.id, slug });
  if (!result.ok) return NextResponse.json({ error: result.message, code: result.code }, { status: result.status });
  return NextResponse.json({
    success: true,
    testedAt: result.testedAt.toISOString(),
    verificationLevel: result.verificationLevel,
    message: result.message,
  });
}

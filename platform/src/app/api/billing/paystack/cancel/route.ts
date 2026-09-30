import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Cancel a pending Paystack checkout.
 * Marks the payment attempt as failed with "user_cancelled" code.
 * This frees up the checkout lock so users can try again immediately.
 */
export async function POST(request: NextRequest) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  let reference: string | undefined;
  try {
    const body = await request.json();
    reference = body.reference;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_REQUEST" }, { status: 400 });
  }

  if (!reference) {
    return NextResponse.json({ error: "reference is required", code: "INVALID_REQUEST" }, { status: 400 });
  }

  // Mark the user's pending payment attempt as cancelled
  const result = await prisma.paymentAttempt.updateMany({
    where: {
      reference,
      userId: session.user.id,
      provider: "paystack",
      status: { in: ["initialized", "pending"] },
    },
    data: {
      status: "failed",
      failureCode: "user_cancelled",
    },
  });

  if (result.count === 0) {
    return NextResponse.json({
      error: "No active payment attempt found to cancel.",
      code: "NO_PENDING_ATTEMPT",
    }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    message: "Payment attempt cancelled. You can start a new checkout.",
  });
}

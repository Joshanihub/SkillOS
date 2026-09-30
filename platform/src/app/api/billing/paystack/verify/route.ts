import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { sendUpgradeReceiptEmail } from "@/lib/email";
import { PaystackApiError, PaystackConfigurationError } from "@/lib/paystack";
import { PaystackPaymentVerificationError, settlePaystackPayment } from "@/lib/paystack-billing";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  // Paystack sends both 'reference' and 'trxref' - handle both
  const reference = request.nextUrl.searchParams.get("reference") ||
    request.nextUrl.searchParams.get("trxref") ||
    request.nextUrl.searchParams.get("paystack_reference");

  if (!reference) {
    return NextResponse.json({ error: "reference is required", code: "INVALID_REQUEST" }, { status: 400 });
  }

  const ownedAttempt = await prisma.paymentAttempt.findFirst({
    where: { reference, userId: session.user.id, provider: "paystack" },
    select: { id: true },
  });
  // Do not reveal whether another user has a payment reference.
  if (!ownedAttempt) {
    return NextResponse.json({ error: "Payment attempt not found.", code: "PAYMENT_NOT_FOUND" }, { status: 404 });
  }

  try {
    const settlement = await settlePaystackPayment(reference);
    if (!settlement.alreadyVerified) {
      const recipient = await prisma.user.findUnique({
        where: { id: settlement.userId },
        select: { email: true, name: true },
      });
      if (recipient) {
        void sendUpgradeReceiptEmail(recipient, settlement.plan, "paystack").catch(() => {
          console.error("[Paystack verify] Upgrade receipt email was not sent.\n");
        });
      }
    }
    return NextResponse.json({ verified: true, plan: settlement.plan, alreadyVerified: settlement.alreadyVerified });
  } catch (error) {
    if (error instanceof PaystackPaymentVerificationError) {
      return NextResponse.json({ error: "Payment is not verified. Your SkillOS Labs Inc plan has not changed.", code: error.code }, { status: 409 });
    }
    if (error instanceof PaystackConfigurationError) {
      return NextResponse.json({ error: "Paystack verification is not configured.", code: "PAYSTACK_CONFIGURATION_ERROR" }, { status: 503 });
    }
    if (error instanceof PaystackApiError) {
      return NextResponse.json({ error: "Paystack verification is temporarily unavailable. Your SkillOS Labs Inc plan has not changed.", code: "PAYSTACK_API_ERROR" }, { status: 502 });
    }
    console.error("[Paystack verify] Unexpected verification failure.\n");
    return NextResponse.json({ error: "Payment could not be verified. Your SkillOS Labs Inc plan has not changed.", code: "PAYSTACK_VERIFY_FAILED" }, { status: 500 });
  }
}

import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sendUpgradeReceiptEmail } from "@/lib/email";
import { getPaystackWebhookSigningSecret, PaystackApiError, PaystackConfigurationError } from "@/lib/paystack";
import { PaystackPaymentVerificationError, settlePaystackPayment } from "@/lib/paystack-billing";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function hasValidSignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  const suppliedBuffer = Buffer.from(signature, "hex");
  return expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer);
}

function getReference(eventPayload: unknown): string | null {
  if (!eventPayload || typeof eventPayload !== "object" || Array.isArray(eventPayload)) return null;
  const data = (eventPayload as Record<string, unknown>).data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const reference = (data as Record<string, unknown>).reference;
  return typeof reference === "string" && reference.length > 0 ? reference : null;
}

function eventName(eventPayload: unknown): string | null {
  if (!eventPayload || typeof eventPayload !== "object" || Array.isArray(eventPayload)) return null;
  const event = (eventPayload as Record<string, unknown>).event;
  return typeof event === "string" ? event : null;
}

export async function POST(request: NextRequest) {
  let webhookSigningSecret: string;
  try {
    webhookSigningSecret = getPaystackWebhookSigningSecret();
  } catch (error) {
    if (error instanceof PaystackConfigurationError) {
      return NextResponse.json({ error: "Webhook not configured", code: "WEBHOOK_NOT_CONFIGURED" }, { status: 503 });
    }
    throw error;
  }
  if (!webhookSigningSecret) {
    return NextResponse.json({ error: "Webhook not configured", code: "WEBHOOK_NOT_CONFIGURED" }, { status: 503 });
  }

  const rawBody = await request.text();
  if (!hasValidSignature(rawBody, request.headers.get("x-paystack-signature"), webhookSigningSecret)) {
    return NextResponse.json({ error: "Invalid signature", code: "INVALID_SIGNATURE" }, { status: 400 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload", code: "INVALID_PAYLOAD" }, { status: 400 });
  }

  const event = eventName(payload);
  if (event !== "charge.success") {
    return NextResponse.json({ received: true, ignored: true, event }, { status: 200 });
  }

  const reference = getReference(payload);
  if (!reference) {
    return NextResponse.json({ error: "Missing transaction reference", code: "INVALID_PAYLOAD" }, { status: 400 });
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
          process.stderr.write("[Paystack webhook] Upgrade receipt email was not sent.\n");
        });
      }
    }
    return NextResponse.json({ received: true, verified: true, alreadyVerified: settlement.alreadyVerified }, { status: 200 });
  } catch (error) {
    if (error instanceof PaystackPaymentVerificationError) {
      process.stderr.write(`[Paystack webhook] Rejected payment verification code=${error.code}\n`);
      return NextResponse.json({ error: "Payment verification failed", code: error.code }, { status: 409 });
    }
    if (error instanceof PaystackConfigurationError) {
      return NextResponse.json({ error: "Webhook not fully configured", code: "PAYSTACK_CONFIGURATION_ERROR" }, { status: 503 });
    }
    if (error instanceof PaystackApiError) {
      return NextResponse.json({ error: "Paystack verification temporarily unavailable", code: "PAYSTACK_API_ERROR" }, { status: 502 });
    }
    process.stderr.write("[Paystack webhook] Unexpected processing failure.\n");
    return NextResponse.json({ error: "Webhook processing failed", code: "PROCESSING_FAILED" }, { status: 500 });
  }
}

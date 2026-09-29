import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sendUpgradeReceiptEmail } from "@/lib/email";
import { getPaystackWebhookSigningSecret, PaystackApiError, PaystackConfigurationError } from "@/lib/paystack";
import { PaystackPaymentVerificationError, settlePaystackPayment } from "@/lib/paystack-billing";
import { prisma } from "@/lib/prisma";
import { redisSetNx } from "@/lib/redis-client";

export const dynamic = "force-dynamic";

/**
 * Idempotency window for Paystack webhook events.
 * Paystack can replay events for up to 72 h; 24 h covers the common case
 * and keeps the Redis key store bounded.
 */
const WEBHOOK_IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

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

function subscriptionCode(eventPayload: unknown): string | null {
  if (!eventPayload || typeof eventPayload !== "object" || Array.isArray(eventPayload)) return null;
  const data = (eventPayload as Record<string, unknown>).data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  const nestedSubscription = record.subscription;
  const nestedCode = nestedSubscription && typeof nestedSubscription === "object" && !Array.isArray(nestedSubscription)
    ? (nestedSubscription as Record<string, unknown>).subscription_code
    : null;
  const code = record.subscription_code ?? record.code ?? nestedCode;
  return typeof code === "string" && /^SUB_[A-Za-z0-9]+$/.test(code) ? code : null;
}

/** Applies Paystack's confirmed renewal/cancellation state; unsigned payloads never reach this function. */
async function reconcileSubscriptionEvent(event: "subscription.not_renew" | "subscription.disable", code: string): Promise<boolean> {
  if (event === "subscription.not_renew") {
    const result = await prisma.subscription.updateMany({
      where: { paymentProvider: "paystack", paymentSubscriptionId: code, status: "active", plan: { not: "free" } },
      data: { cancelAtPeriodEnd: true },
    });
    return result.count > 0;
  }

  const result = await prisma.subscription.updateMany({
    where: { paymentProvider: "paystack", paymentSubscriptionId: code },
    data: {
      plan: "free",
      status: "active",
      verticalAddons: "",
      paymentProvider: null,
      paymentCustomerId: null,
      paymentSubscriptionId: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    },
  });
  return result.count > 0;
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

  // ── Idempotency guard ─────────────────────────────────────────────────────
  // Paystack retries events aggressively. We use SET NX to ensure each unique
  // event body is processed exactly once within a 24-hour window.
  // Falls back to allow-through when Redis is not configured (fail open).
  const idempotencyKey =
    request.headers.get("x-paystack-idempotency-key") ??
    `paystack:webhook:${createHash("sha256").update(rawBody).digest("hex").slice(0, 32)}`;

  const isNewEvent = await redisSetNx(
    `paystack:wh:${idempotencyKey}`,
    "1",
    WEBHOOK_IDEMPOTENCY_TTL_SECONDS,
  );
  if (!isNewEvent) {
    // Already processed — return 200 so Paystack stops retrying
    return NextResponse.json({ received: true, deduplicated: true }, { status: 200 });
  }
  // ─────────────────────────────────────────────────────────────────────────

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload", code: "INVALID_PAYLOAD" }, { status: 400 });
  }

  const event = eventName(payload);
  if (event === "subscription.not_renew" || event === "subscription.disable") {
    const code = subscriptionCode(payload);
    if (!code) return NextResponse.json({ error: "Missing subscription code", code: "INVALID_PAYLOAD" }, { status: 400 });
    try {
      const reconciled = await reconcileSubscriptionEvent(event, code);
      return NextResponse.json({ received: true, reconciled, event }, { status: 200 });
    } catch {
      console.error("[Paystack webhook] Subscription lifecycle reconciliation failed.\n");
      return NextResponse.json({ error: "Subscription lifecycle processing failed", code: "PROCESSING_FAILED" }, { status: 500 });
    }
  }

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
          console.error("[Paystack webhook] Upgrade receipt email was not sent.\n");
        });
      }
    }
    return NextResponse.json({ received: true, verified: true, alreadyVerified: settlement.alreadyVerified }, { status: 200 });
  } catch (error) {
    if (error instanceof PaystackPaymentVerificationError) {
      console.error(`[Paystack webhook] Rejected payment verification code=${error.code}\n`);
      return NextResponse.json({ error: "Payment verification failed", code: error.code }, { status: 409 });
    }
    if (error instanceof PaystackConfigurationError) {
      return NextResponse.json({ error: "Webhook not fully configured", code: "PAYSTACK_CONFIGURATION_ERROR" }, { status: 503 });
    }
    if (error instanceof PaystackApiError) {
      return NextResponse.json({ error: "Paystack verification temporarily unavailable", code: "PAYSTACK_API_ERROR" }, { status: 502 });
    }
    console.error("[Paystack webhook] Unexpected processing failure.\n");
    return NextResponse.json({ error: "Webhook processing failed", code: "PROCESSING_FAILED" }, { status: 500 });
  }
}

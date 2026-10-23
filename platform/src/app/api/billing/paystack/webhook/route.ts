import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sendPaymentFailedEmail, sendUpgradeReceiptEmail } from "@/lib/email";
import {
  getPaystackSubscriptionManagementLink,
  getPaystackWebhookSigningSecret,
  PaystackApiError,
  PaystackConfigurationError,
} from "@/lib/paystack";
import {
  PaystackPaymentVerificationError,
  settlePaystackPayment,
  settlePaystackRecurringPayment,
} from "@/lib/paystack-billing";
import {
  handleRefundProcessed,
  handleChargeFailed,
  handleInvoicePaymentFailed,
  handleSubscriptionDisable,
  handleSubscriptionNotRenew,
  handleSubscriptionCreate,
} from "@/lib/paystack-webhook-handlers";
import { prisma } from "@/lib/prisma";
import { runWebhookEvent } from "@/lib/webhook-idempotency";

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

  const eventId = createHash("sha256").update(rawBody).digest("hex");
  let execution;
  try {
    execution = await runWebhookEvent("paystack", eventId, async () => {
  const event = eventName(payload);
  if (event === "subscription.not_renew" || event === "subscription.disable") {
    const code = subscriptionCode(payload);
    if (!code) return NextResponse.json({ error: "Missing subscription code", code: "INVALID_PAYLOAD" }, { status: 400 });
    try {
      const reconciled = event === "subscription.not_renew"
        ? await handleSubscriptionNotRenew(code)
        : await handleSubscriptionDisable(code);
      return NextResponse.json({ received: true, reconciled, event }, { status: 200 });
    } catch {
      console.error("[Paystack webhook] Subscription lifecycle reconciliation failed.\n");
      return NextResponse.json({ error: "Subscription lifecycle processing failed", code: "PROCESSING_FAILED" }, { status: 500 });
    }
  }

  if (event === "charge.failed" || event === "charge.reversed") {
    const reference = getReference(payload);
    if (!reference) {
      return NextResponse.json({ error: "Missing transaction reference", code: "INVALID_PAYLOAD" }, { status: 400 });
    }

    try {
      const handled = await handleChargeFailed(reference);
      return NextResponse.json({ received: true, reconciled: handled, event }, { status: 200 });
    } catch (error) {
      console.error("[Paystack webhook] Payment failure reconciliation failed.\n");
      return NextResponse.json({ error: "Payment failure processing failed", code: "PROCESSING_FAILED" }, { status: 500 });
    }
  }

  if (event === "subscription.create") {
    const code = subscriptionCode(payload);
    if (!code) {
      return NextResponse.json({ error: "Missing subscription code", code: "INVALID_PAYLOAD" }, { status: 400 });
    }

    try {
      await handleSubscriptionCreate(code);
      return NextResponse.json({ received: true, reconciled: false, event, outcome: "observed_only" }, { status: 200 });
    } catch (error) {
      console.error("[Paystack webhook] Subscription creation logging failed.\n");
      return NextResponse.json({ error: "Subscription logging failed", code: "PROCESSING_FAILED" }, { status: 500 });
    }
  }

  if (event === "refund.processed") {
    try {
      const handled = await handleRefundProcessed(payload as any);
      return NextResponse.json({ received: true, reconciled: handled, event }, { status: 200 });
    } catch (error) {
        console.error("[Paystack webhook] Refund processing failed.", {
          component: "paystack-refund-webhook",
          check: "processed-refund-reconciliation",
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
      return NextResponse.json({ error: "Refund processing failed", code: "PROCESSING_FAILED" }, { status: 500 });
    }
  }

  if (event === "invoice.payment_failed") {
    const code = subscriptionCode(payload);
    if (!code) return NextResponse.json({ error: "Missing subscription code", code: "INVALID_PAYLOAD" }, { status: 400 });
    try {
      const failedSubscription = await handleInvoicePaymentFailed(code);
      if (failedSubscription) {
        const recipient = await prisma.user.findUnique({
          where: { id: failedSubscription.userId },
          select: { email: true, name: true },
        });
        if (recipient) {
          const managementLink = await getPaystackSubscriptionManagementLink(code).catch(() => null);
          void sendPaymentFailedEmail(recipient, {
            plan: failedSubscription.plan,
            portalUrl: managementLink?.url ?? null,
          }).catch(() => {
            console.error("[Paystack webhook] Failed-payment email was not sent.\n");
          });
        }
      }
      return NextResponse.json({ received: true, reconciled: Boolean(failedSubscription), event }, { status: 200 });
    } catch (error) {
      console.error("[Paystack webhook] Failed recurring invoice reconciliation.\n");
      return NextResponse.json({ error: "Invoice reconciliation failed", code: "PROCESSING_FAILED" }, { status: 500 });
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
    const attempt = await prisma.paymentAttempt.findUnique({
      where: { reference },
      select: { provider: true },
    });
    const code = subscriptionCode(payload);
    if (!attempt && !code) {
      return NextResponse.json({ received: true, ignored: true, reason: "No local checkout or subscription matched the charge." }, { status: 200 });
    }

    if (!attempt && code) {
      const renewal = await settlePaystackRecurringPayment(reference, code);
      if (!renewal.alreadyProcessed) {
        const recipient = await prisma.user.findUnique({
          where: { id: renewal.userId },
          select: { email: true, name: true },
        });
        if (recipient) {
          void sendUpgradeReceiptEmail(recipient, renewal.plan, "paystack").catch(() => {
            console.error("[Paystack webhook] Renewal receipt email was not sent.\n");
          });
        }
      }
      return NextResponse.json({ received: true, verified: true, renewal: true, alreadyProcessed: renewal.alreadyProcessed }, { status: 200 });
    }

    if (!attempt) {
      return NextResponse.json({ received: true, ignored: true, reason: "No local checkout or subscription matched the charge." }, { status: 200 });
    }

    if (attempt.provider !== "paystack") {
      return NextResponse.json({ received: true, ignored: true, reason: "Payment reference belongs to a different provider." }, { status: 200 });
    }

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
    });
  } catch (error) {
    console.error("[Paystack webhook] Could not claim event in the durable ledger", {
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json(
      { error: "Webhook event could not be safely claimed. Provider retry is required.", code: "LEDGER_UNAVAILABLE" },
      { status: 503, headers: { "Retry-After": "10" } },
    );
  }

  if (execution.kind === "duplicate") {
    return NextResponse.json({ received: true, deduplicated: true }, { status: 200 });
  }
  if (execution.kind === "in_progress" || execution.kind === "lease_lost") {
    return NextResponse.json(
      { error: "Webhook event is still being processed; provider retry is required.", code: "EVENT_IN_PROGRESS" },
      { status: 503, headers: { "Retry-After": "10" } },
    );
  }
  return execution.response;
}

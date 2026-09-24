import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getPaystackSubscriptionManagementLink, PaystackApiError, PaystackConfigurationError } from "@/lib/paystack";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** Redirects an owning user to Paystack's hosted management page for a real recurring subscription. */
export async function POST(): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

  const subscription = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
    select: { plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true },
  });
  const subscriptionCode = subscription?.paymentSubscriptionId ?? "";
  if (subscription?.paymentProvider !== "paystack" || subscription.status !== "active" || subscription.plan === "free" || !subscriptionCode.startsWith("SUB_")) {
    return NextResponse.json({
      error: "This account does not have a Paystack recurring subscription to manage. Use the in-app downgrade controls for a non-recurring paid period.",
      code: "PAYSTACK_MANAGEMENT_UNAVAILABLE",
    }, { status: 409 });
  }

  try {
    const management = await getPaystackSubscriptionManagementLink(subscriptionCode);
    return NextResponse.json({ url: management.url });
  } catch (error) {
    if (error instanceof PaystackConfigurationError) return NextResponse.json({ error: "Paystack management is not configured.", code: "PAYSTACK_CONFIGURATION_ERROR" }, { status: 503 });
    if (error instanceof PaystackApiError) return NextResponse.json({ error: "Paystack could not open subscription management. No subscription changes were made.", code: "PAYSTACK_MANAGEMENT_ERROR" }, { status: 502 });
    process.stderr.write("[Paystack manage] Unexpected management-link failure.\n");
    return NextResponse.json({ error: "Paystack subscription management could not be opened.", code: "PAYSTACK_MANAGEMENT_FAILED" }, { status: 500 });
  }
}

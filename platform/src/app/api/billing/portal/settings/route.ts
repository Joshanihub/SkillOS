import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { billingPreferencesPatchSchema } from "@/lib/billing-preferences";
import { withCircuitBreaker } from "@/lib/db-circuit-breaker";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

async function resolveBillingSettingsSession() {
  try {
    return await auth();
  } catch {
    return null;
  }
}

/** Reads account-owned billing facts and the persisted quota-warning preference. */
export async function GET(): Promise<NextResponse> {
  const session = await resolveBillingSettingsSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    const [subscription, user, settings] = await Promise.all([
      withCircuitBreaker(() => prisma.subscription.findUnique({
        where: { userId: session.user.id },
        select: {
          plan: true,
          status: true,
          paymentProvider: true,
          billingInterval: true,
          cancelAtPeriodEnd: true,
        },
      })),
      withCircuitBreaker(() => prisma.user.findUnique({
        where: { id: session.user.id },
        select: { email: true, name: true },
      })),
      withCircuitBreaker(() => prisma.userSettings.findUnique({
        where: { userId: session.user.id },
        select: { alertQuotas: true },
      })),
    ]);

    return NextResponse.json({
      billingContact: { email: user?.email ?? null, name: user?.name ?? null },
      subscription: subscription ?? null,
      preferences: { quotaWarningEmail: settings?.alertQuotas ?? true },
      invoiceDelivery: { mode: "on_demand", formats: ["pdf", "text"] },
    }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("[Billing Settings] Fetch failed.", {
      component: "billing-settings",
      check: "account-preferences-read",
      userId: session.user.id,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Billing settings could not be loaded. Retry after account storage is available.", code: "SETTINGS_FETCH_FAILED" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}

/** Persists the quota-warning email preference; unknown or unsupported fields are rejected. */
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const session = await resolveBillingSettingsSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON.", code: "INVALID_REQUEST" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const parsedBody = billingPreferencesPatchSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Provide only a boolean preferences.quotaWarningEmail field.", code: "INVALID_REQUEST" },
      { status: 422, headers: NO_STORE_HEADERS },
    );
  }

  try {
    if (parsedBody.data.preferences.quotaWarningEmail) {
      const user = await withCircuitBreaker(() => prisma.user.findUnique({
        where: { id: session.user.id },
        select: { email: true },
      }));
      if (!user?.email) {
        return NextResponse.json(
          { error: "Add an account email address before enabling quota warning emails.", code: "EMAIL_REQUIRED" },
          { status: 409, headers: NO_STORE_HEADERS },
        );
      }
    }

    const settings = await withCircuitBreaker(() => prisma.userSettings.upsert({
      where: { userId: session.user.id },
      create: { userId: session.user.id, alertQuotas: parsedBody.data.preferences.quotaWarningEmail },
      update: { alertQuotas: parsedBody.data.preferences.quotaWarningEmail },
      select: { alertQuotas: true },
    }));
    return NextResponse.json({
      ok: true,
      preferences: { quotaWarningEmail: settings.alertQuotas },
    }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("[Billing Settings] Update failed.", {
      component: "billing-settings",
      check: "quota-warning-preference-write",
      userId: session.user.id,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Billing settings could not be saved. No preference change was confirmed.", code: "SETTINGS_SAVE_FAILED" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}

/**
 * platform/src/lib/analytics.ts
 *
 * Brief 10: Campaign attribution and server-side funnel event telemetry.
 * Strict consent-gated, ad-blocker resilient, privacy-first.
 * Zero secrets in source code; uses environment variables.
 */

import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { parseConsentCookie, CONSENT_COOKIE_NAME } from "@/lib/consent";
import { isAnalyticsProcessingAllowed } from "@/lib/analytics-consent-policy";
import {
  ATTRIBUTION_COOKIE_NAME,
  ATTRIBUTION_MAX_AGE_SECONDS,
  parseAttributionCookie,
  type AttributionData,
} from "@/lib/analytics-constants";

export {
  ATTRIBUTION_COOKIE_NAME,
  ATTRIBUTION_MAX_AGE_SECONDS,
  parseAttributionCookie,
  type AttributionData,
};

async function requestAllowsAnalytics(): Promise<boolean> {
  try {
    const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
    return isAnalyticsProcessingAllowed({
      consentCookie: cookieStore.get(CONSENT_COOKIE_NAME)?.value,
      doNotTrack: requestHeaders.get("dnt"),
      globalPrivacyControl: requestHeaders.get("sec-gpc"),
    });
  } catch {
    // Analytics is optional. Missing request context or unreadable consent fails closed.
    return false;
  }
}

/**
 * Copies attribution data from skillos_attr cookie to the database for newly created users.
 * Runs server-side. If the user has not granted analytics consent, attribution is omitted.
 */
export async function recordUserAttributionOnSignup(userId: string): Promise<void> {
  try {
    // Consent, DNT and GPC are all required to permit analytics attribution.
    if (!(await requestAllowsAnalytics())) return;

    const cookieStore = await cookies();
    const consent = parseConsentCookie(cookieStore.get(CONSENT_COOKIE_NAME)?.value);
    if (!consent?.analytics) return;
    const attrRaw = cookieStore.get(ATTRIBUTION_COOKIE_NAME)?.value;
    const attr = parseAttributionCookie(attrRaw);
    if (!attr) return;

    await prisma.userAttribution.upsert({
      where: { userId },
      create: {
        userId,
        utmSource: attr.source,
        utmMedium: attr.medium,
        utmCampaign: attr.campaign,
        utmContent: attr.content,
        utmTerm: attr.term,
        referrerHost: attr.referrer,
        landingPath: attr.landing,
        touchTimestamp: new Date(attr.timestamp),
        consentedAt: new Date(consent.t || Date.now()),
      },
      update: {}, // First-touch is immutable
    });
  } catch (error) {
    // Non-blocking: attribution errors must never fail user signup
    console.error("[analytics] Failed to record signup attribution:", error instanceof Error ? error.message : "unknown");
  }
}

export type FunnelEventName =
  | "signup_completed"
  | "api_key_created"
  | "mcp_first_activation";

export interface FunnelEventProperties {
  userId: string;
  [key: string]: string | number | boolean | null | undefined;
}

/**
 * Server-side funnel event dispatcher.
 * Sends events only when the current request has valid analytics consent and
 * neither DNT nor Global Privacy Control signals an opt-out.
 * Never throws. Never blocks critical user mutations.
 */
export async function emitServerFunnelEvent(
  eventName: FunnelEventName,
  properties: FunnelEventProperties
): Promise<void> {
  const posthogApiKey = process.env.POSTHOG_API_KEY || process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!posthogApiKey || !(await requestAllowsAnalytics())) return;

  try {
    // The account identifier is pseudonymous, not anonymous personal data.
    const { userId: distinctId, ...eventProperties } = properties;

    const payload = {
      api_key: posthogApiKey,
      event: eventName,
      distinct_id: distinctId,
      properties: {
        $lib: "skillos-server",
        ...eventProperties,
      },
      timestamp: new Date().toISOString(),
    };

    // Fire-and-forget to configured PostHog Cloud ingest host
    const posthogHost = (process.env.NEXT_PUBLIC_POSTHOG_HOST || process.env.POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/+$/, "");
    fetch(`${posthogHost}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3000),
    }).catch(() => {
      // Ignore network timeout in fire-and-forget
    });
  } catch {
    // Supress server event failure
  }
}

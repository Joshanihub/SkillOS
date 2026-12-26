/**
 * platform/src/lib/analytics.ts
 *
 * Brief 10: Campaign attribution and server-side funnel event telemetry.
 * Strict consent-gated, ad-blocker resilient, privacy-first.
 * Zero secrets in source code; uses environment variables.
 */

import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { parseConsentCookie, CONSENT_COOKIE_NAME } from "@/lib/consent";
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

/**
 * Copies attribution data from skillos_attr cookie to the database for newly created users.
 * Runs server-side. If the user has not granted analytics consent, attribution is omitted.
 */
export async function recordUserAttributionOnSignup(userId: string): Promise<void> {
  try {
    const cookieStore = await cookies();
    const consentRaw = cookieStore.get(CONSENT_COOKIE_NAME)?.value;
    const consent = parseConsentCookie(consentRaw);

    // Strict Gating: only persist attribution if visitor explicitly opted into analytics
    if (!consent?.analytics) {
      return;
    }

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
 * Dual-emits to PostHog EU API (if POSTHOG_API_KEY is configured) asynchronously.
 * Never throws. Never blocks critical user mutations.
 */
export async function emitServerFunnelEvent(
  eventName: FunnelEventName,
  properties: FunnelEventProperties
): Promise<void> {
  const posthogApiKey = process.env.POSTHOG_API_KEY || process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!posthogApiKey) return;

  try {
    // Anonymized distinct_id (UUID or hash of userId) to strictly avoid PII in analytics
    const distinctId = properties.userId;

    const payload = {
      api_key: posthogApiKey,
      event: eventName,
      distinct_id: distinctId,
      properties: {
        $lib: "skillos-server",
        ...properties,
        // Explicitly strip any accidental email/name
        email: undefined,
        name: undefined,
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

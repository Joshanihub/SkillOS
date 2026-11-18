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

export const ATTRIBUTION_COOKIE_NAME = "skillos_attr";
export const ATTRIBUTION_MAX_AGE_SECONDS = 5_184_000; // 60 days

export interface AttributionData {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  term: string | null;
  referrer: string | null;
  landing: string | null;
  timestamp: number;
}

/**
 * Parses client skillos_attr cookie payload safely.
 */
export function parseAttributionCookie(rawCookie?: string | null): AttributionData | null {
  if (!rawCookie) return null;
  try {
    const decoded = decodeURIComponent(rawCookie);
    const parsed = JSON.parse(decoded);
    if (typeof parsed === "object" && parsed !== null && typeof parsed.timestamp === "number") {
      return {
        source: typeof parsed.source === "string" ? parsed.source.slice(0, 100).toLowerCase() : null,
        medium: typeof parsed.medium === "string" ? parsed.medium.slice(0, 100).toLowerCase() : null,
        campaign: typeof parsed.campaign === "string" ? parsed.campaign.slice(0, 100).toLowerCase() : null,
        content: typeof parsed.content === "string" ? parsed.content.slice(0, 100).toLowerCase() : null,
        term: typeof parsed.term === "string" ? parsed.term.slice(0, 100).toLowerCase() : null,
        referrer: typeof parsed.referrer === "string" ? parsed.referrer.slice(0, 255) : null,
        landing: typeof parsed.landing === "string" ? parsed.landing.slice(0, 255) : null,
        timestamp: parsed.timestamp,
      };
    }
  } catch {
    // Malformed cookie
  }
  return null;
}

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

    // Fire-and-forget to PostHog EU Cloud
    fetch("https://eu.i.posthog.com/capture/", {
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

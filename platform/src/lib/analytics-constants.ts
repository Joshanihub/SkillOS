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

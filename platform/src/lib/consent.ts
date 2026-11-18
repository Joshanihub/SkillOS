/**
 * platform/src/lib/consent.ts
 *
 * Core consent management library for SkillOS Labs Inc.
 * Manages the `skillos_consent` first-party cookie, category gating,
 * storage purging, and event notifications.
 */

export const CONSENT_COOKIE_NAME = "skillos_consent";
export const POLICY_VERSION = 1;
// 6 months in seconds (60 * 60 * 24 * 180)
export const CONSENT_MAX_AGE_SECONDS = 15_552_000;

export interface ConsentPreferences {
  preferences: boolean;
  analytics: boolean;
}

export interface ConsentRecord extends ConsentPreferences {
  v: number; // policy version
  t: number; // timestamp in milliseconds
}

export const PREFERENCE_STORAGE_KEYS = [
  "skillos-theme",
  "skillos-dismissed-tooltips",
  "skillos-changelog-seen",
];

/**
 * Parses a raw URL-encoded JSON cookie string into a validated ConsentRecord.
 * Returns null if the cookie is missing, malformed, or has an outdated policy version.
 */
export function parseConsentCookie(cookieStr?: string | null): ConsentRecord | null {
  if (!cookieStr) return null;
  try {
    const decoded = decodeURIComponent(cookieStr);
    const parsed = JSON.parse(decoded);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      parsed.v === POLICY_VERSION &&
      typeof parsed.t === "number" &&
      typeof parsed.preferences === "boolean" &&
      typeof parsed.analytics === "boolean"
    ) {
      return {
        v: parsed.v,
        t: parsed.t,
        preferences: parsed.preferences,
        analytics: parsed.analytics,
      };
    }
  } catch {
    // Malformed or corrupted cookie string
  }
  return null;
}

/**
 * Serializes a ConsentRecord into a Set-Cookie / document.cookie header value.
 */
export function serializeConsentCookie(record: ConsentRecord, isSecure = false): string {
  const jsonStr = encodeURIComponent(JSON.stringify(record));
  const secureFlag = isSecure ? "; Secure" : "";
  return `${CONSENT_COOKIE_NAME}=${jsonStr}; Path=/; Max-Age=${CONSENT_MAX_AGE_SECONDS}; SameSite=Lax${secureFlag}`;
}

/**
 * Retrieves the current visitor's consent record in the browser.
 */
export function getClientConsent(): ConsentRecord | null {
  if (typeof document === "undefined") return null;
  const cookies = document.cookie ? document.cookie.split("; ") : [];
  for (const item of cookies) {
    if (item.startsWith(`${CONSENT_COOKIE_NAME}=`)) {
      const val = item.slice(`${CONSENT_COOKIE_NAME}=`.length);
      return parseConsentCookie(val);
    }
  }
  return null;
}

/**
 * Verifies whether consent has been granted for a specific category.
 * If no consent cookie has been recorded yet (first-time visitor), returns false.
 */
export function hasConsentCategory(category: "preferences" | "analytics"): boolean {
  if (typeof window === "undefined") return false;
  const consent = getClientConsent();
  if (!consent) return false;
  return Boolean(consent[category]);
}

/**
 * Deletes all non-essential / optional keys from localStorage.
 */
export function purgeOptionalStorage(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of PREFERENCE_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Restricted environment (e.g. strict private mode)
  }
}

/**
 * Records visitor consent choice, writes cookie, purges optional storage if preferences
 * were not granted, and notifies listeners via custom DOM event.
 */
export function saveConsent(preferences: boolean, analytics: boolean): ConsentRecord {
  const record: ConsentRecord = {
    v: POLICY_VERSION,
    t: Date.now(),
    preferences,
    analytics,
  };

  if (typeof document !== "undefined") {
    const isSecure = window.location.protocol === "https:";
    document.cookie = serializeConsentCookie(record, isSecure);

    // Clean up legacy localStorage item if present
    try {
      localStorage.removeItem("skillos_cookie_consent_v1");
    } catch {}

    if (!preferences) {
      purgeOptionalStorage();
    }

    if (!analytics) {
      const isSecure = window.location.protocol === "https:";
      document.cookie = `skillos_attr=; path=/; max-age=0; SameSite=Lax${isSecure ? "; Secure" : ""}`;
    }

    window.dispatchEvent(
      new CustomEvent("skillos-consent-change", { detail: record })
    );
  }

  return record;
}

/**
 * Withdraws all optional consent, sets cookie with preferences=false & analytics=false,
 * and purges all optional keys from localStorage.
 */
export function withdrawConsent(): ConsentRecord {
  return saveConsent(false, false);
}


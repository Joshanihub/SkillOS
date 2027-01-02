import { parseConsentCookie } from "./consent";

export interface AnalyticsConsentSignals {
  consentCookie?: string | null;
  doNotTrack?: string | null;
  globalPrivacyControl?: string | null;
}

/**
 * Analytics requires a current affirmative consent record and no browser privacy
 * signal opt-out. Missing, stale or malformed consent fails closed.
 */
export function isAnalyticsProcessingAllowed(signals: AnalyticsConsentSignals): boolean {
  if (signals.doNotTrack?.trim() === "1") return false;
  if (signals.globalPrivacyControl?.trim() === "1") return false;
  return parseConsentCookie(signals.consentCookie)?.analytics === true;
}

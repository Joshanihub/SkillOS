"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { hasConsentCategory } from "@/lib/consent";
import { ATTRIBUTION_COOKIE_NAME, ATTRIBUTION_MAX_AGE_SECONDS } from "@/lib/analytics-constants";

function isDntOrGpcEnabled(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    navigator.doNotTrack === "1" ||
    (navigator as unknown as { globalPrivacyControl?: boolean }).globalPrivacyControl === true
  );
}

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function AnalyticsProvider(): null {
  const initializedRef = useRef(false);
  const posthogRef = useRef<{
    capture: (event: string, props?: Record<string, unknown>) => void;
    opt_in_capturing: (options?: { captureEventName?: false }) => void;
    opt_out_capturing: () => void;
  } | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    function processAttributionAndAnalytics() {
      // A user's consent choice is necessary but not sufficient: DNT and GPC
      // remain absolute opt-outs for this analytics implementation.
      const analyticsAllowed = !isDntOrGpcEnabled() && hasConsentCategory("analytics");
      if (!analyticsAllowed) {
        posthogRef.current?.opt_out_capturing();
        return;
      }

      // A visitor may withdraw and later grant consent again in the same session.
      if (posthogRef.current) {
        posthogRef.current.opt_in_capturing({ captureEventName: false });
        posthogRef.current.capture("$pageview", { $current_url: window.location.href });
        return;
      }

      // 3. First-Touch Campaign Attribution Cookie (skillos_attr)
      try {
        const search = window.location.search;
        if (search) {
          const params = new URLSearchParams(search);
          const utmSource = params.get("utm_source");
          const utmMedium = params.get("utm_medium");
          const utmCampaign = params.get("utm_campaign");

          if (utmSource || utmCampaign) {
            const existingAttr = getCookie(ATTRIBUTION_COOKIE_NAME);
            // First-touch wins: only set if not already present
            if (!existingAttr) {
              const attrPayload = {
                source: utmSource ? utmSource.slice(0, 100).toLowerCase() : null,
                medium: utmMedium ? utmMedium.slice(0, 100).toLowerCase() : null,
                campaign: utmCampaign ? utmCampaign.slice(0, 100).toLowerCase() : null,
                content: params.get("utm_content")?.slice(0, 100).toLowerCase() ?? null,
                term: params.get("utm_term")?.slice(0, 100).toLowerCase() ?? null,
                referrer: document.referrer ? new URL(document.referrer, window.location.origin).hostname : null,
                landing: window.location.pathname,
                timestamp: Date.now(),
              };

              const isSecure = window.location.protocol === "https:";
              document.cookie = `${ATTRIBUTION_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(attrPayload))}; path=/; max-age=${ATTRIBUTION_MAX_AGE_SECONDS}; SameSite=Lax${isSecure ? "; Secure" : ""}`;
            }
          }
        }
      } catch {
        // Safe catch for parsing errors in malformed URLs
      }

      // 4. Client Analytics Initialization (PostHog Cloud)
      const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
      if (!posthogKey || initializedRef.current) {
        return;
      }
      const apiHost = (process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/+$/, "");
      const uiHost = apiHost.replace(".i.posthog.com", ".posthog.com");

      // Schedule PostHog initialization on idle (bounded timeout so consent-granted sessions always flush)
      initializedRef.current = true;
      const runInit = async () => {
        try {
          const posthogModule = await import("posthog-js");
          // Consent may have changed while the SDK chunk was loading.
          if (isDntOrGpcEnabled() || !hasConsentCategory("analytics")) {
            initializedRef.current = false;
            return;
          }
          const posthog = posthogModule.default;

          posthog.init(posthogKey, {
            api_host: apiHost,
            ui_host: uiHost,
            defaults: "2026-08-30",
            autocapture: false,                  // No click or DOM scraping
            capture_pageview: "history_change",  // Capture initial + Next.js App Router navigations
            capture_pageleave: true,             // Required for PostHog Web Analytics bounce/duration
            disable_session_recording: true,     // No replay
            persistence: "localStorage+cookie",
            respect_dnt: true,
            secure_cookie: window.location.protocol === "https:",
          });
          posthogRef.current = posthog;
          posthog.capture("$pageview", { $current_url: window.location.href });
        } catch (err) {
          initializedRef.current = false;
          console.warn("[analytics] PostHog loader deferred or unavailable:", err instanceof Error ? err.message : "unknown");
        }
      };

      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(() => { void runInit(); }, { timeout: 1500 });
      } else {
        setTimeout(() => { void runInit(); }, 300);
      }
    }

    // Run on mount
    processAttributionAndAnalytics();

    // Re-evaluate whenever visitor updates cookie preferences
    const handleConsentChange = () => {
      processAttributionAndAnalytics();
    };

    window.addEventListener("skillos-consent-change", handleConsentChange);
    return () => {
      window.removeEventListener("skillos-consent-change", handleConsentChange);
    };
  }, []);

  useEffect(() => {
    if (!initializedRef.current || !posthogRef.current) return;
    if (isDntOrGpcEnabled() || !hasConsentCategory("analytics")) {
      posthogRef.current.opt_out_capturing();
      return;
    }
    posthogRef.current.capture("$pageview", { $current_url: window.location.href });
  }, [pathname]);

  return null;
}

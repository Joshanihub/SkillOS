"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { Cookie, X } from "@phosphor-icons/react";
import {
  getClientConsent,
  saveConsent,
  withdrawConsent,
  type ConsentRecord,
} from "@/lib/consent";
import styles from "./CookieConsent.module.css";

interface CookieConsentProps {
  initialConsent?: ConsentRecord | null;
}

export function CookieConsent({ initialConsent }: CookieConsentProps): React.JSX.Element | null {
  const [mounted, setMounted] = useState(false);
  // If valid initialConsent is provided from server, start hidden
  const [visible, setVisible] = useState(!initialConsent);
  const [showCustomize, setShowCustomize] = useState(false);

  // Form state for category toggles
  const [prefConsent, setPrefConsent] = useState(Boolean(initialConsent?.preferences));
  const [analyticConsent, setAnalyticConsent] = useState(Boolean(initialConsent?.analytics));

  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMounted(true);
    const existing = getClientConsent();
    if (existing) {
      setVisible(false);
      setPrefConsent(existing.preferences);
      setAnalyticConsent(existing.analytics);
    } else {
      setVisible(true);
    }

    // Listener to reopen settings from footer link or policy page
    const handleOpenSettings = () => {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      const current = getClientConsent();
      if (current) {
        setPrefConsent(current.preferences);
        setAnalyticConsent(current.analytics);
      }
      setShowCustomize(true);
      setVisible(true);
    };

    window.addEventListener("skillos-open-cookie-settings", handleOpenSettings);
    return () => window.removeEventListener("skillos-open-cookie-settings", handleOpenSettings);
  }, []);

  // Focus trap / management
  useEffect(() => {
    if (visible && mounted) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      dialogRef.current?.focus();
    }
  }, [visible, mounted]);

  const hasAnalyticsProvider = Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY);

  const handleDismissWithoutChoice = () => {
    // Closes without setting cookie; notice will reappear on next visit
    setVisible(false);
    setShowCustomize(false);
    if (previousFocusRef.current) {
      previousFocusRef.current.focus();
    }
  };

  const handleAcceptAll = () => {
    // Opt-in to analytics only if an analytics provider is configured
    saveConsent(true, hasAnalyticsProvider);
    setVisible(false);
    setShowCustomize(false);
    if (previousFocusRef.current) {
      previousFocusRef.current.focus();
    }
  };

  const handleEssentialOnly = () => {
    saveConsent(false, false);
    setVisible(false);
    setShowCustomize(false);
    if (previousFocusRef.current) {
      previousFocusRef.current.focus();
    }
  };

  const handleSaveCustom = () => {
    saveConsent(prefConsent, analyticConsent);
    setVisible(false);
    setShowCustomize(false);
    if (previousFocusRef.current) {
      previousFocusRef.current.focus();
    }
  };

  const handleWithdraw = () => {
    withdrawConsent();
    setPrefConsent(false);
    setAnalyticConsent(false);
    setVisible(false);
    setShowCustomize(false);
    if (previousFocusRef.current) {
      previousFocusRef.current.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      handleDismissWithoutChoice();
    }
  };

  if (!mounted || !visible) return null;

  return (
    <div className={styles.overlay} onKeyDown={handleKeyDown}>
      <aside
        ref={dialogRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="cookie-consent-title"
        aria-describedby="cookie-consent-desc"
        tabIndex={-1}
        className={styles.dialog}
      >
        <div className={styles.header}>
          <div className={styles.titleWrapper}>
            <Cookie size={22} weight="duotone" className={styles.icon} aria-hidden="true" />
            <h2 id="cookie-consent-title" className={styles.title}>
              Cookie &amp; Privacy Notice
            </h2>
          </div>
          <button
            type="button"
            onClick={handleDismissWithoutChoice}
            aria-label="Close cookie notice without saving choices (notice will reappear next visit)"
            className={styles.closeButton}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <p id="cookie-consent-desc" className={styles.description}>
          SkillOS Labs Inc uses essential storage for authentication and platform security. Optional
          preferences remember your interface settings. We do not use third-party advertising trackers.
          Review our{" "}
          <Link href="/privacy" className={styles.policyLink}>
            Privacy &amp; Data Handling Policy
          </Link>
          .
        </p>

        {showCustomize && (
          <div className={styles.customPanel} role="group" aria-label="Cookie and storage categories">
            {/* Necessary Category - Always Active */}
            <div className={styles.categoryRow}>
              <div className={styles.categoryInfo}>
                <span className={styles.categoryLabel}>
                  Necessary Storage
                  <span className={styles.categoryBadge}>Required</span>
                </span>
                <span className={styles.categoryDesc}>
                  Session tokens, CSRF protection, and consent verification. Always active.
                </span>
              </div>
              <input
                type="checkbox"
                checked={true}
                disabled={true}
                aria-label="Necessary storage (required, always active)"
                className={styles.toggleInput}
              />
            </div>

            {/* Preferences Category */}
            <div className={styles.categoryRow}>
              <div className={styles.categoryInfo}>
                <label htmlFor="consent-preferences" className={styles.categoryLabel}>
                  Interface Preferences
                </label>
                <span className={styles.categoryDesc}>
                  Remembers theme choice (dark/light) and dismissed onboarding hints.
                </span>
              </div>
              <input
                id="consent-preferences"
                type="checkbox"
                checked={prefConsent}
                onChange={(e) => setPrefConsent(e.target.checked)}
                className={styles.toggleInput}
              />
            </div>

            {/* Note on Analytics: Only displayed when NEXT_PUBLIC_POSTHOG_KEY is set */}
            {hasAnalyticsProvider && (
              <div className={styles.categoryRow}>
                <div className={styles.categoryInfo}>
                  <label htmlFor="consent-analytics" className={styles.categoryLabel}>
                    Analytics & Campaign Attribution
                  </label>
                  <span className={styles.categoryDesc}>
                    Measures referral campaigns and product conversion funnels. Strictly cookieless without consent.
                  </span>
                </div>
                <input
                  id="consent-analytics"
                  type="checkbox"
                  checked={analyticConsent}
                  onChange={(e) => setAnalyticConsent(e.target.checked)}
                  className={styles.toggleInput}
                />
              </div>
            )}
          </div>
        )}

        <div className={styles.actions}>
          {!showCustomize ? (
            <div className={styles.buttonRow}>
              <button
                type="button"
                onClick={handleAcceptAll}
                className={styles.primaryBtn}
              >
                Accept all
              </button>
              <button
                type="button"
                onClick={handleEssentialOnly}
                className={styles.secondaryBtn}
              >
                Essential only
              </button>
            </div>
          ) : (
            <div className={styles.buttonRow}>
              <button
                type="button"
                onClick={handleSaveCustom}
                className={styles.primaryBtn}
              >
                Save preferences
              </button>
              <button
                type="button"
                onClick={handleEssentialOnly}
                className={styles.secondaryBtn}
              >
                Essential only
              </button>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
            <button
              type="button"
              onClick={() => setShowCustomize((prev) => !prev)}
              className={styles.customizeBtn}
              aria-expanded={showCustomize}
            >
              {showCustomize ? "Hide customization" : "Customize choices"}
            </button>

            {/* If visitor already had choices saved, allow direct withdrawal */}
            {Boolean(getClientConsent()) && (
              <button
                type="button"
                onClick={handleWithdraw}
                className={styles.withdrawBtn}
              >
                Withdraw optional consent
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}

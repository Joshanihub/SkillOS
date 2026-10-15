"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Cookie, X } from "@phosphor-icons/react";

const STORAGE_KEY = "skillos_cookie_consent_v1";

export function CookieConsent(): React.JSX.Element | null {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const consent = localStorage.getItem(STORAGE_KEY);
      if (!consent) {
        setVisible(true);
      }
    } catch {
      // Storage unavailable / private mode
    }
  }, []);

  const handleChoice = (preference: "accepted" | "essential") => {
    try {
      localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // ignore storage error
    }
    setVisible(false);
  };

  if (!mounted || !visible) return null;

  return (
    <aside
      aria-label="Cookie consent"
      role="region"
      style={{
        position: "fixed",
        bottom: "var(--space-6, 1.5rem)",
        left: "50%",
        transform: "translateX(-50%)",
        width: "calc(100% - 2rem)",
        maxWidth: 480,
        zIndex: 9999,
        background: "var(--surface-1, #111)",
        border: "1px solid var(--border-default, #2a2a2a)",
        borderRadius: "var(--radius-lg, 12px)",
        padding: "var(--space-5, 1.25rem)",
        boxShadow: "0 12px 36px rgba(0, 0, 0, 0.4)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--space-3, 0.75rem)",
        color: "var(--text-primary, #fff)",
        fontSize: "var(--text-sm, 0.875rem)",
        lineHeight: 1.5,
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "var(--space-3, 0.75rem)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2, 0.5rem)", fontWeight: 600 }}>
          <Cookie size={20} weight="duotone" style={{ color: "var(--accent, #6366f1)" }} aria-hidden="true" />
          <span>Cookie &amp; Privacy Notice</span>
        </div>
        <button
          onClick={() => handleChoice("essential")}
          aria-label="Dismiss cookie notice"
          style={{
            background: "none",
            border: "none",
            color: "var(--text-tertiary, #888)",
            cursor: "pointer",
            padding: 2,
            display: "flex",
            alignItems: "center",
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <p style={{ margin: 0, color: "var(--text-secondary, #aaa)", fontSize: "0.85rem" }}>
        SkillOS Labs Inc uses essential cookies to authenticate your session and preserve your preferences. We do not use third-party advertising trackers. Learn more in our{" "}
        <Link
          href="/privacy"
          style={{ color: "var(--accent, #6366f1)", textDecoration: "underline" }}
        >
          Privacy Policy
        </Link>
        .
      </p>

      <div style={{ display: "flex", gap: "var(--space-2, 0.5rem)", marginTop: "var(--space-2, 0.5rem)" }}>
        <button
          onClick={() => handleChoice("accepted")}
          className="btn btn--primary btn--sm"
          style={{ flex: 1, justifyContent: "center" }}
        >
          Accept all
        </button>
        <button
          onClick={() => handleChoice("essential")}
          className="btn btn--ghost btn--sm"
          style={{ flex: 1, justifyContent: "center" }}
        >
          Essential only
        </button>
      </div>
    </aside>
  );
}

"use client";

/**
 * PricingCTA
 *
 * Handles the upgrade CTA on the public /pricing page.
 *
 * Logged-out  → navigate to /login?plan={plan}  (unchanged from before billing was enabled)
 * Logged-in   → POST /api/billing/checkout → redirect to Stripe-hosted checkout URL
 *
 * Uses next-auth useSession so the session check is instant (no extra fetch).
 * Shows a SpinnerGap icon during the async API call.
 * Surfaces the RULE 7 error message inline on failure.
 */

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { SpinnerGap, ArrowRight } from "@phosphor-icons/react";
import styles from "./PricingCTA.module.css";

interface PricingCTAProps {
  plan: "pro" | "team";
  label: string;
  highlight?: boolean;
}

export default function PricingCTA({ plan, label, highlight = false }: PricingCTAProps) {
  const { status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);

    // Unauthenticated — send to login with plan hint so the post-login flow
    // can pick up intent (future: auto-trigger checkout after OAuth).
    if (status === "unauthenticated") {
      router.push(`/login?plan=${plan}`);
      return;
    }

    // Still loading session — wait for it (button is disabled in this state).
    if (status === "loading") return;

    // Authenticated — initiate Stripe Checkout.
    setLoading(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, interval: "monthly" }),
      });

      const data = (await res.json()) as { url?: string; error?: string; code?: string };

      if (!res.ok || !data.url) {
        setError(data.error ?? "Could not start checkout. Please try again.");
        return;
      }

      // Hard navigate to Stripe-hosted checkout page.
      window.location.href = data.url;
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const isDisabled = loading || status === "loading";

  return (
    <div className={styles.wrapper}>
      <button
        id={`plan-cta-${plan}`}
        className={`btn ${highlight ? "btn--primary" : "btn--secondary"} ${styles.cta} ${loading ? styles.ctaLoading : ""}`}
        onClick={handleClick}
        disabled={isDisabled}
        aria-busy={loading}
      >
        {loading ? (
          <>
            <SpinnerGap size={16} className={styles.spinner} aria-hidden="true" />
            <span>Redirecting&hellip;</span>
          </>
        ) : (
          <>
            <span>{label}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </>
        )}
      </button>

      {error && (
        <p role="alert" className={styles.errorMsg}>
          {error}
        </p>
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Buildings,
  CheckCircle,
  CircleNotch,
  Clock,
  CreditCard,
  Lightning,
  ShieldCheck,
  Sparkle,
  WarningCircle,
  XCircle,
} from "@phosphor-icons/react";
import styles from "./Subscription.module.css";
import { priceForInterval } from "@/lib/plan-pricing";
import type { PlanPresentation } from "@/lib/plan-presentation";

export interface SubscriptionData {
  id: string;
  plan: string;
  status: string;
  paymentProvider: string | null;
  paymentCustomerId: string | null;
  canManagePaystackSubscription: boolean;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  trialEndsAt: string | null;
}

export interface QuotaMetrics {
  ordinaryUsed: number;
  ordinaryQuota: number | null;
  premiumUsed: number;
  premiumQuota: number | null;
}

interface SubscriptionDashboardProps {
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
    plan: string;
    orgSlug?: string | null;
  };
  subscription: SubscriptionData | null;
  planPresentation: PlanPresentation;
  billingProvider: "stripe" | "paystack" | null;
  searchParams: {
    success?: string;
    cancelled?: string;
    canceled?: string;
    session_id?: string;
    paystack_reference?: string;
  };
  quotaMetrics: QuotaMetrics;
}

const PLAN_INFO: Record<string, { name: string; tag: string; description: string }> = {
  free: {
    name: "Free",
    tag: "Open Access",
    description: "Open access to ordinary skills, public registry, and MCP runtime integration.",
  },
  pro: {
    name: "Pro",
    tag: "Individual Practitioner",
    description: "Full access to premium skills, connectors, Skill Studio, and higher daily quotas.",
  },
  team: {
    name: "Team",
    tag: "Organization & Collaborative",
    description: "Pooled organizational quotas, multi-seat admin governance, and shared memory.",
  },
  enterprise: {
    name: "Enterprise",
    tag: "Sovereign & Dedicated",
    description: "Dedicated deployment, custom SLAs, unlimited activations, and custom domain skills.",
  },
};

export default function SubscriptionDashboard({
  user,
  subscription,
  planPresentation,
  billingProvider,
  searchParams,
  quotaMetrics,
}: SubscriptionDashboardProps) {
  const router = useRouter();
  const [interval, setInterval] = useState<"monthly" | "annual">("monthly");
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [downgradeLoading, setDowngradeLoading] = useState<"free" | "pro" | null>(null);
  const [errorNotice, setErrorNotice] = useState<{ message: string; code?: string } | null>(null);
  const [successNotice, setSuccessNotice] = useState<{
    title: string;
    message: string;
  } | null>(searchParams.success ? {
    title: "Subscription Updated",
    message: "Your subscription and plan entitlements have been synchronized with the live ledger.",
  } : null);
  const [showCancelled, setShowCancelled] = useState(Boolean(searchParams.cancelled || searchParams.canceled));
  const billingEnabled = billingProvider !== null;
  const providerName = billingProvider === "paystack" ? "Paystack" : "Stripe";

  const currentPlan = planPresentation.effectiveAccess.plan;
  const purchasedPlan = planPresentation.purchasedSubscription.plan;
  const subscriptionStatus = subscription?.status ?? "active";
  const hasActivePaystackSubscription = subscription?.paymentProvider === "paystack" && subscriptionStatus === "active" && purchasedPlan !== "free";
  const canManagePaystackSubscription = hasActivePaystackSubscription && subscription?.canManagePaystackSubscription === true;
  const planDetails = PLAN_INFO[currentPlan] ?? PLAN_INFO.free;

  const formatDate = (iso: string | null) => {
    if (!iso) return "—";
    try {
      return new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  useEffect(() => {
    const reference = searchParams.paystack_reference;
    if (!reference) return;

    let cancelled = false;
    setErrorNotice(null);
    setLoadingPlan("paystack-verification");
    fetch(`/api/billing/paystack/verify?reference=${encodeURIComponent(reference)}`, { cache: "no-store" })
      .then(async (response) => ({ response, payload: await response.json() as { error?: string; code?: string; verified?: boolean } }))
      .then(({ response, payload }) => {
        if (cancelled) return;
        if (!response.ok || !payload.verified) {
          setErrorNotice({
            message: payload.error || "Payment has not been verified. Your SkillOS Labs Inc plan has not changed.",
            code: payload.code || "PAYSTACK_VERIFY_FAILED",
          });
          return;
        }
        setSuccessNotice({
          title: "Subscription Activated",
          message: "Your payment was verified server-side. Your plan quotas and entitlements have been synchronized with the live ledger.",
        });
        // The server-rendered subscription was loaded before this browser-side
        // verification. Replace the one-time reference and refresh so plan
        // cards and entitlements cannot continue to show a stale free tier.
        router.replace("/dashboard/subscription?success=1");
        router.refresh();
      })
      .catch(() => {
        if (!cancelled) {
          setErrorNotice({
            message: "Paystack verification could not be reached. Your SkillOS Labs Inc plan has not changed.",
            code: "NETWORK_ERROR",
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPlan(null);
      });
    return () => { cancelled = true; };
  }, [router, searchParams.paystack_reference]);

  const handleUpgrade = async (targetPlan: "pro" | "team") => {
    setErrorNotice(null);
    if (!billingEnabled) {
      setErrorNotice({
        message: "Billing checkout is not enabled in this environment. Configure a supported payment provider before accepting live transactions.",
        code: "BILLING_DISABLED",
      });
      return;
    }

    setLoadingPlan(targetPlan);
    try {
      const checkoutPath = billingProvider === "paystack" ? "/api/billing/paystack/checkout" : "/api/billing/checkout";
      const res = await fetch(checkoutPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: targetPlan, interval }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorNotice({
          message: data.error || `Failed to initiate ${providerName} checkout.`,
          code: data.code || "CHECKOUT_FAILED",
        });
        setLoadingPlan(null);
        return;
      }

      if (data.url) {
        window.location.href = data.url;
      } else {
        setErrorNotice({ message: `No checkout URL returned from ${providerName}.`, code: "NO_URL" });
        setLoadingPlan(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error during checkout initiation";
      setErrorNotice({ message: msg, code: "NETWORK_ERROR" });
      setLoadingPlan(null);
    }
  };

  const handleOpenPortal = async () => {
    setErrorNotice(null);
    if (!billingEnabled) {
      setErrorNotice({
        message: "Customer portal is not enabled in this environment.",
        code: "BILLING_DISABLED",
      });
      return;
    }

    if (billingProvider !== "stripe") {
      setErrorNotice({
        message: "Self-service billing management is not available for this payment rail yet. Contact support to change or cancel a Paystack subscription.",
        code: "PORTAL_UNAVAILABLE",
      });
      return;
    }

    setPortalLoading(true);
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorNotice({
          message: data.error || "Failed to open Stripe Customer Portal.",
          code: data.code || "PORTAL_FAILED",
        });
        setPortalLoading(false);
        return;
      }

      if (data.url) {
        window.location.href = data.url;
      } else {
        setErrorNotice({ message: "No portal URL returned.", code: "NO_URL" });
        setPortalLoading(false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error connecting to customer portal";
      setErrorNotice({ message: msg, code: "NETWORK_ERROR" });
      setPortalLoading(false);
    }
  };

  const handlePaystackManagement = async () => {
    setErrorNotice(null);
    setPortalLoading(true);
    try {
      const response = await fetch("/api/billing/paystack/manage", { method: "POST" });
      const payload = await response.json() as { url?: string; error?: string; code?: string };
      if (!response.ok || !payload.url) {
        setErrorNotice({ message: payload.error ?? "Paystack management could not be opened.", code: payload.code ?? "PAYSTACK_MANAGEMENT_FAILED" });
        return;
      }
      window.location.assign(payload.url);
    } catch {
      setErrorNotice({ message: "Paystack management could not be reached. No subscription changes were made.", code: "NETWORK_ERROR" });
    } finally {
      setPortalLoading(false);
    }
  };

  const handlePaystackDowngrade = async (targetPlan: "free" | "pro") => {
    const targetName = targetPlan === "free" ? "Free" : "Pro";
    if (!window.confirm(`Downgrade to ${targetName} now? This immediately removes higher-tier access. It does not refund the already paid Paystack period.`)) return;

    setErrorNotice(null);
    setDowngradeLoading(targetPlan);
    try {
      const response = await fetch("/api/billing/paystack/downgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetPlan }),
      });
      const payload = await response.json() as { plan?: string; effective?: string; error?: string; code?: string };
      if (!response.ok || !payload.plan) {
        setErrorNotice({ message: payload.error ?? "The downgrade was not applied.", code: payload.code ?? "DOWNGRADE_FAILED" });
        return;
      }
      setSuccessNotice({
        title: "Plan Downgraded",
        message: `Your access has changed to ${targetName}. The already paid Paystack period was not refunded.`,
      });
      router.replace("/dashboard/subscription?success=1");
      router.refresh();
    } catch {
      setErrorNotice({ message: "The downgrade could not reach SkillOS Labs Inc. Your plan has not changed.", code: "NETWORK_ERROR" });
    } finally {
      setDowngradeLoading(null);
    }
  };

  return (
    <div className={styles.container}>
      <nav className="breadcrumb" aria-label="Breadcrumb" style={{ marginBottom: "var(--space-6)" }}>
        <Link href="/dashboard" className="breadcrumb__link">Dashboard</Link>
        <span className="breadcrumb__sep" aria-hidden="true">›</span>
        <span className="breadcrumb__current">Subscription</span>
      </nav>

      <header className={styles.header}>
        <div className={styles.headerIcon}>
          <CreditCard size={36} weight="duotone" aria-hidden="true" />
        </div>
        <h1>Subscription &amp; Billing</h1>
        <p className={styles.headerSubtitle}>
          Inspect your active plan and upgrade through the payment provider enabled by your operator.
        </p>
      </header>

      {/* ── Alerts & Status Banners ── */}

      {successNotice && (
        <div className={`${styles.banner} ${styles.bannerSuccess}`} role="alert">
          <CheckCircle size={22} weight="duotone" className={styles.bannerIcon} aria-hidden="true" />
          <div style={{ flexGrow: 1 }}>
            <div className={styles.bannerTitle}>{successNotice.title}</div>
            <p className={styles.bannerText}>
              {successNotice.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            aria-label="Dismiss success notification"
            style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--text-tertiary)" }}
          >
            <XCircle size={18} aria-hidden="true" />
          </button>
        </div>
      )}

      {showCancelled && (
        <div className={`${styles.banner} ${styles.bannerNotice}`} role="status">
          <Clock size={22} weight="duotone" className={styles.bannerIcon} aria-hidden="true" />
          <div style={{ flexGrow: 1 }}>
            <div className={styles.bannerTitle}>Checkout Cancelled</div>
            <p className={styles.bannerText}>
              The checkout session was canceled. Your existing subscription status and account quotas remain unchanged.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCancelled(false)}
            aria-label="Dismiss cancellation notification"
            style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--text-tertiary)" }}
          >
            <XCircle size={18} aria-hidden="true" />
          </button>
        </div>
      )}

      {errorNotice && (
        <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
          <WarningCircle size={22} weight="duotone" className={styles.bannerIcon} aria-hidden="true" />
          <div style={{ flexGrow: 1 }}>
            <div className={styles.bannerTitle}>
              Billing Action Error {errorNotice.code && `(${errorNotice.code})`}
            </div>
            <p className={styles.bannerText}>{errorNotice.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setErrorNotice(null)}
            aria-label="Dismiss error notification"
            style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--text-tertiary)" }}
          >
            <XCircle size={18} aria-hidden="true" />
          </button>
        </div>
      )}

      {!billingEnabled && (
        <div className={`${styles.banner} ${styles.bannerWarning}`} role="note">
          <Clock size={22} weight="duotone" className={styles.bannerIcon} aria-hidden="true" />
          <div>
            <div className={styles.bannerTitle}>Self-Hosted / Staging Deployment</div>
            <p className={styles.bannerText}>
              No payment provider is fully configured in this environment. Plan quotas reflect the database record directly. Live processing requires an explicitly enabled provider and its webhook secret.
            </p>
          </div>
        </div>
      )}

      {/* ── Active Plan Summary Card ── */}

      <section className={styles.currentPlanCard} aria-labelledby="active-plan-title">
        <div className={styles.planCardTop}>
          <div className={styles.planMeta}>
            <div className={styles.planTitleRow}>
              <h2 id="active-plan-title" className={styles.planName}>{planDetails.name} Plan</h2>
              <span className={`badge badge--${currentPlan}`}>{planDetails.tag}</span>
              <span className="badge" style={{ background: "var(--surface-2)", color: "var(--text-secondary)" }}>
                Effective access · {planPresentation.effectiveAccess.source.replaceAll("_", " ")}
              </span>
            </div>
            <p className={styles.planDescription}>{planDetails.description}</p>
          </div>

          <div className={styles.planActions}>
            {subscription?.paymentCustomerId && billingProvider === "stripe" ? (
              <button
                type="button"
                onClick={handleOpenPortal}
                disabled={portalLoading || !billingEnabled}
                className="btn btn--secondary"
                id="manage-billing-portal-btn"
              >
                {portalLoading ? (
                  <>
                    <CircleNotch size={16} className="animate-spin" aria-hidden="true" />
                    Opening Portal...
                  </>
                ) : (
                  <>
                    <ArrowUpRight size={16} aria-hidden="true" />
                    Manage Billing &amp; Invoices
                  </>
                )}
              </button>
            ) : hasActivePaystackSubscription ? (
              <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", justifyContent: "flex-end" }}>
                {canManagePaystackSubscription ? (
                  <button type="button" onClick={handlePaystackManagement} disabled={portalLoading} className="btn btn--secondary" aria-busy={portalLoading}>
                    {portalLoading ? <><CircleNotch size={16} className="animate-spin" /> Opening Paystack…</> : <><ArrowUpRight size={16} aria-hidden="true" /> Manage or cancel in Paystack</>}
                  </button>
                ) : (
                  <>
                    {purchasedPlan === "team" && (
                      <button type="button" onClick={() => handlePaystackDowngrade("pro")} disabled={downgradeLoading !== null} className="btn btn--secondary" aria-busy={downgradeLoading === "pro"}>
                        {downgradeLoading === "pro" ? <><CircleNotch size={16} className="animate-spin" /> Downgrading…</> : "Downgrade to Pro"}
                      </button>
                    )}
                    <button type="button" onClick={() => handlePaystackDowngrade("free")} disabled={downgradeLoading !== null} className="btn btn--secondary" aria-busy={downgradeLoading === "free"}>
                      {downgradeLoading === "free" ? <><CircleNotch size={16} className="animate-spin" /> Switching…</> : "Switch to Free"}
                    </button>
                  </>
                )}
                <Link href="/contact?topic=billing" className="btn btn--secondary">Billing support</Link>
              </div>
            ) : purchasedPlan === "free" ? (
              <a href="#available-plans" className="btn btn--primary">
                <Lightning size={16} weight="fill" aria-hidden="true" />
                Upgrade Plan
              </a>
            ) : null}
          </div>
        </div>

        {/* Telemetry / Metadata breakdown */}
        <div className={styles.telemetryGrid}>
          <div className={styles.telemetryItem}>
            <span className={styles.telemetryLabel}>Ordinary Skills</span>
            <span className={styles.telemetryValue}>
              {quotaMetrics.ordinaryUsed} / {quotaMetrics.ordinaryQuota !== null ? quotaMetrics.ordinaryQuota : "∞"} / day
            </span>
          </div>

          <div className={styles.telemetryItem}>
            <span className={styles.telemetryLabel}>Premium Skills</span>
            <span className={styles.telemetryValue}>
              {quotaMetrics.premiumUsed} / {quotaMetrics.premiumQuota !== null ? quotaMetrics.premiumQuota : "∞"} / day
            </span>
          </div>

          <div className={styles.telemetryItem}>
            <span className={styles.telemetryLabel}>Billing Period End</span>
            <span className={styles.telemetryValue}>
              {formatDate(subscription?.currentPeriodEnd ?? null)}
            </span>
          </div>

          <div className={styles.telemetryItem}>
            <span className={styles.telemetryLabel}>Payment Rail</span>
            <span className={styles.telemetryValue}>
              {subscription?.paymentProvider ? `${subscription.paymentProvider.toUpperCase()} Verified` : "Local Database"}
            </span>
          </div>
        </div>
      </section>

      <section className={styles.currentPlanCard} aria-label="Billing and access facts" style={{ marginTop: "var(--space-4)" }}>
        <h2>Access and billing are separate</h2>
        <div className={styles.telemetryGrid}>
          <div className={styles.telemetryItem}><span className={styles.telemetryLabel}>Founder access</span><span className={styles.telemetryValue}>{planPresentation.founderAccess.active ? "Active" : "Not active"}</span></div>
          <div className={styles.telemetryItem}><span className={styles.telemetryLabel}>Effective access plan</span><span className={styles.telemetryValue}>{planPresentation.effectiveAccess.plan} · {planPresentation.effectiveAccess.source.replaceAll("_", " ")}</span></div>
          <div className={styles.telemetryItem}><span className={styles.telemetryLabel}>Founder-selected plan</span><span className={styles.telemetryValue}>{planPresentation.founderSelection
            ? `${planPresentation.founderSelection.plan} · ${planPresentation.founderSelection.status} · ${planPresentation.founderSelection.nonExpiring ? "non-expiring" : `ends ${formatDate(planPresentation.founderSelection.endsAt)}`}`
            : "None"}</span></div>
          <div className={styles.telemetryItem}><span className={styles.telemetryLabel}>Purchased subscription</span><span className={styles.telemetryValue}>{purchasedPlan} / {planPresentation.purchasedSubscription.status} · {planPresentation.purchasedSubscription.paymentProvider ?? "no billing provider"}</span></div>
          <div className={styles.telemetryItem}><span className={styles.telemetryLabel}>Administrative overrides</span><span className={styles.telemetryValue}>{planPresentation.administrativeOverrides.length
            ? planPresentation.administrativeOverrides.map((override) => `${override.plan} until ${formatDate(override.endsAt)}`).join(", ")
            : "None active"}</span></div>
        </div>
        {planPresentation.founderAccess.active && <p><Link href="/admin/founder/subscriptions">Manage founder plan selection</Link></p>}
        <p>Founder access provides product entitlements independently. Selecting an effective plan does not change this purchased subscription or create a payment.</p>
      </section>

      {/* ── Plan Switcher / Upgrade Grid ── */}

      <section className={styles.plansSection} id="available-plans" aria-labelledby="plans-section-title">
        <div className={styles.plansSectionHeader}>
          <div>
            <h2 id="plans-section-title" className={styles.plansSectionTitle}>Available Plans &amp; Capabilities</h2>
            <p className={styles.plansSectionDesc}>
              Choose the tier that matches your production throughput and team governance requirements.
            </p>
          </div>

          {/* Billing Interval Toggle */}
          <div className={styles.intervalToggle} role="radiogroup" aria-label="Billing frequency">
            <button
              type="button"
              role="radio"
              aria-checked={interval === "monthly"}
              className={`${styles.toggleBtn} ${interval === "monthly" ? styles.toggleBtnActive : ""}`}
              onClick={() => setInterval("monthly")}
            >
              Monthly
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={interval === "annual"}
              className={`${styles.toggleBtn} ${interval === "annual" ? styles.toggleBtnActive : ""}`}
              onClick={() => setInterval("annual")}
            >
              Annual
              <span className={styles.discountBadge}>Save 17%</span>
            </button>
          </div>
        </div>

        <div className={styles.plansGrid}>
          {/* Pro Plan Card */}
          <div className={`${styles.planCard} ${currentPlan === "free" ? styles.planCardHighlight : ""}`}>
            {currentPlan === "free" && (
              <div className={styles.featuredBadge}>Recommended</div>
            )}
            <div className={styles.cardHeader}>
              <h3 className={styles.cardPlanName}>Pro</h3>
              <p className={styles.cardPlanDesc}>
                For senior engineers and specialists requiring unmetered access to advanced skills and persistent memory.
              </p>
            </div>

            <div className={styles.cardPricing}>
              <span className={styles.cardPrice}>
                {`$${priceForInterval("pro", interval)}`}
              </span>
              <span className={styles.cardInterval}>
                {interval === "monthly" ? "/ month" : "/ year (2 mo free)"}
              </span>
            </div>

            <ul className={styles.featuresList}>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span><strong>200 ordinary</strong> skill activations / day</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span><strong>20 premium</strong> skill activations / day</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Full access to 15+ external database connectors</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Skill Studio: record, author &amp; validate custom skills</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Up to 5 persistent MCP API keys</span>
              </li>
            </ul>

            <div className={styles.cardAction}>
              {currentPlan === "pro" ? (
                <button type="button" disabled className={`${styles.actionBtn} ${styles.actionBtnSecondary} ${styles.actionBtnDisabled}`}>
                  <ShieldCheck size={16} weight="fill" aria-hidden="true" />
                  Current Active Plan
                </button>
              ) : hasActivePaystackSubscription && currentPlan === "team" && !canManagePaystackSubscription ? (
                <button type="button" onClick={() => handlePaystackDowngrade("pro")} disabled={downgradeLoading !== null} className={`${styles.actionBtn} ${styles.actionBtnSecondary}`} aria-busy={downgradeLoading === "pro"}>
                  {downgradeLoading === "pro" ? <><CircleNotch size={16} className="animate-spin" /> Downgrading…</> : <>Downgrade to Pro <ArrowRight size={16} aria-hidden="true" /></>}
                </button>
              ) : hasActivePaystackSubscription ? (
                <Link href="/contact?topic=billing" className={`${styles.actionBtn} ${styles.actionBtnSecondary}`}>Contact Billing Support <ArrowUpRight size={16} aria-hidden="true" /></Link>
              ) : (
                <button
                  type="button"
                  onClick={() => handleUpgrade("pro")}
                  disabled={loadingPlan === "pro" || !billingEnabled}
                  className={`${styles.actionBtn} ${styles.actionBtnPrimary} ${!billingEnabled ? styles.actionBtnDisabled : ""}`}
                  id="upgrade-pro-btn"
                >
                  {loadingPlan === "pro" ? (
                    <>
                      <CircleNotch size={16} className="animate-spin" aria-hidden="true" />
                      Redirecting to {providerName}...
                    </>
                  ) : (
                    <>
                      <span>Upgrade to Pro</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Team Plan Card */}
          <div className={`${styles.planCard} ${currentPlan === "pro" ? styles.planCardHighlight : ""}`}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardPlanName}>Team</h3>
              <p className={styles.cardPlanDesc}>
                For cross-functional teams collaborating with shared quota pools, team memory, and administrative control.
              </p>
            </div>

            <div className={styles.cardPricing}>
              <span className={styles.cardPrice}>
                {`$${priceForInterval("team", interval)}`}
              </span>
              <span className={styles.cardInterval}>
                {interval === "monthly" ? "/ month · 10 seats" : "/ year · 10 seats (2 mo free)"}
              </span>
            </div>

            <ul className={styles.featuresList}>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span><strong>500 ordinary</strong> pooled activations / day</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span><strong>100 premium</strong> pooled activations / day</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Organization-shared connectors &amp; database probes</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Shared team memory layer &amp; cross-session context</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Up to 25 programmatic API keys with role scoping</span>
              </li>
            </ul>

            <div className={styles.cardAction}>
              {currentPlan === "team" ? (
                <button type="button" disabled className={`${styles.actionBtn} ${styles.actionBtnSecondary} ${styles.actionBtnDisabled}`}>
                  <ShieldCheck size={16} weight="fill" aria-hidden="true" />
                  Current Active Plan
                </button>
              ) : hasActivePaystackSubscription ? (
                <Link href="/contact?topic=billing" className={`${styles.actionBtn} ${styles.actionBtnSecondary}`}>
                  Contact Billing Support
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => handleUpgrade("team")}
                  disabled={loadingPlan === "team" || !billingEnabled}
                  className={`${styles.actionBtn} ${styles.actionBtnSecondary} ${!billingEnabled ? styles.actionBtnDisabled : ""}`}
                  id="upgrade-team-btn"
                >
                  {loadingPlan === "team" ? (
                    <>
                      <CircleNotch size={16} className="animate-spin" aria-hidden="true" />
                      Redirecting to {providerName}...
                    </>
                  ) : (
                    <>
                      <span>Upgrade to Team</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Enterprise Card */}
          <div className={styles.planCard}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardPlanName}>Enterprise</h3>
              <p className={styles.cardPlanDesc}>
                For defense, healthcare, and financial institutions requiring sovereign VPC deployment and custom compliance.
              </p>
            </div>

            <div className={styles.cardPricing}>
              <span className={styles.cardPrice}>Custom</span>
              <span className={styles.cardInterval}>Contract &amp; SLA</span>
            </div>

            <ul className={styles.featuresList}>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Unlimited skill activations &amp; custom domain models</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>HIPAA, SOC 2 Type II, and NDPA compliance governance</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>On-premises or sovereign cloud tenant isolation</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Dedicated Enterprise Success Engineer &amp; 99.99% SLA</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Custom connector integration &amp; private skill registry</span>
              </li>
            </ul>

            <div className={styles.cardAction}>
              {currentPlan === "enterprise" ? (
                <button type="button" disabled className={`${styles.actionBtn} ${styles.actionBtnSecondary} ${styles.actionBtnDisabled}`}>
                  <Buildings size={16} weight="fill" aria-hidden="true" />
                  Current Active Plan
                </button>
              ) : (
                <Link
                  href="/contact?topic=enterprise"
                  className={`${styles.actionBtn} ${styles.actionBtnSecondary}`}
                  id="contact-enterprise-btn"
                >
                  <span>Contact Sales</span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── Entitlements Matrix Comparison ── */}

      <section className={styles.entitlementsSection} aria-labelledby="entitlements-matrix-title">
        <h2 id="entitlements-matrix-title" className={styles.entitlementsTitle}>Platform Entitlements Matrix</h2>
        <p className={styles.entitlementsSubtitle}>
          Complete structural comparison of execution limits, storage retention, and multi-provider models.
        </p>

        <div style={{ overflowX: "auto" }}>
          <table className={styles.entitlementsTable}>
            <thead>
              <tr>
                <th scope="col">Capability</th>
                <th scope="col" className={currentPlan === "free" ? styles.activePlanCol : ""}>Free</th>
                <th scope="col" className={currentPlan === "pro" ? styles.activePlanCol : ""}>Pro</th>
                <th scope="col" className={currentPlan === "team" ? styles.activePlanCol : ""}>Team</th>
                <th scope="col" className={currentPlan === "enterprise" ? styles.activePlanCol : ""}>Enterprise</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={styles.featureNameCell}>Daily Ordinary Skill Activations</td>
                <td className={currentPlan === "free" ? styles.activePlanCol : ""}>10 / day</td>
                <td className={currentPlan === "pro" ? styles.activePlanCol : ""}>200 / day</td>
                <td className={currentPlan === "team" ? styles.activePlanCol : ""}>500 / day (pooled)</td>
                <td className={currentPlan === "enterprise" ? styles.activePlanCol : ""}>Unlimited</td>
              </tr>
              <tr>
                <td className={styles.featureNameCell}>Daily Premium Skill Activations</td>
                <td className={currentPlan === "free" ? styles.activePlanCol : ""}>—</td>
                <td className={currentPlan === "pro" ? styles.activePlanCol : ""}>20 / day</td>
                <td className={currentPlan === "team" ? styles.activePlanCol : ""}>100 / day (pooled)</td>
                <td className={currentPlan === "enterprise" ? styles.activePlanCol : ""}>Unlimited</td>
              </tr>
              <tr>
                <td className={styles.featureNameCell}>External Database Connectors</td>
                <td className={currentPlan === "free" ? styles.activePlanCol : ""}>Browse only</td>
                <td className={currentPlan === "pro" ? styles.activePlanCol : ""}>Full access (15+)</td>
                <td className={currentPlan === "team" ? styles.activePlanCol : ""}>Shared team connectors</td>
                <td className={currentPlan === "enterprise" ? styles.activePlanCol : ""}>Custom VPC connectors</td>
              </tr>
              <tr>
                <td className={styles.featureNameCell}>Skill Studio &amp; Authoring</td>
                <td className={currentPlan === "free" ? styles.activePlanCol : ""}>View submissions</td>
                <td className={currentPlan === "pro" ? styles.activePlanCol : ""}>Author &amp; validate</td>
                <td className={currentPlan === "team" ? styles.activePlanCol : ""}>Team private registry</td>
                <td className={currentPlan === "enterprise" ? styles.activePlanCol : ""}>Dedicated air-gapped registry</td>
              </tr>
              <tr>
                <td className={styles.featureNameCell}>Persistent MCP API Keys</td>
                <td className={currentPlan === "free" ? styles.activePlanCol : ""}>1 key</td>
                <td className={currentPlan === "pro" ? styles.activePlanCol : ""}>5 keys</td>
                <td className={currentPlan === "team" ? styles.activePlanCol : ""}>25 keys</td>
                <td className={currentPlan === "enterprise" ? styles.activePlanCol : ""}>Unlimited keys</td>
              </tr>
              <tr>
                <td className={styles.featureNameCell}>Decision Ledger Stream &amp; Webhooks</td>
                <td className={currentPlan === "free" ? styles.activePlanCol : ""}>Standard logging</td>
                <td className={currentPlan === "pro" ? styles.activePlanCol : ""}>Signed HMAC stream</td>
                <td className={currentPlan === "team" ? styles.activePlanCol : ""}>Multi-endpoint audit stream</td>
                <td className={currentPlan === "enterprise" ? styles.activePlanCol : ""}>SIEM &amp; Splunk / Datadog sync</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Footer environment notice */}
      <footer className={styles.envNote}>
        <Sparkle size={14} aria-hidden="true" />
        <span>
          SkillOS Labs Inc Subscription Gateway · Dual licensed Apache 2.0 / BSL 1.1 · Stripe API 2026-08-26.dahlia
        </span>
      </footer>
    </div>
  );
}

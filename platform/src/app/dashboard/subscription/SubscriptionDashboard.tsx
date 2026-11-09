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
import { API_KEY_LIMITS, type Plan } from "@/lib/plan-registry";
import type { PlanQuotaMatrix } from "@/lib/entitlements";
import { BillingPreferencesPanel } from "./BillingPreferencesPanel";
import { InvoiceHistoryPanel } from "./InvoiceHistoryPanel";
import { getPaystackSummaryActionState } from "./paystack-summary-action";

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
  ordinaryUsed: number | null;
  ordinaryQuota: number | null;
  premiumUsed: number | null;
  premiumQuota: number | null;
  scope: "personal" | "organization";
  orgName: string | null;
}

interface BillingUsageSummary {
  currentBillingPeriod: { start: string; endExclusive: string; source: string };
  usage: {
    skillActivations: { count: number };
    activeApiKeys: { count: number };
    aiCalls: { completed: number; inputTokens: number; outputTokens: number };
    allHttpApiRequests: { status: string };
    mcpServerInstallations: { status: string };
  };
  cost: {
    modelInference: { knownUsd: string | null; status: string; unpricedCompletedCalls: number };
    invoices: { paid: Array<{ currency: string; totalMinorUnits: number; count: number }> };
  };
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
  stripePortalEnabled: boolean;
  searchParams: {
    success?: string;
    cancelled?: string;
    canceled?: string;
    session_id?: string;
    paystack_reference?: string;
  };
  quotaMetrics: QuotaMetrics;
  quotaMatrix: PlanQuotaMatrix | null;
}

const PLAN_INFO: Record<string, { name: string; tag: string; description: string }> = {
  free: {
    name: "Free",
    tag: "Open Access",
    description: "Public registry access and ordinary-skill activations within the configured daily quota.",
  },
  pro: {
    name: "Pro",
    tag: "Individual Practitioner",
    description: "Ordinary and premium skill access within the configured daily quotas.",
  },
  team: {
    name: "Team",
    tag: "Organization & Collaborative",
    description: "Ordinary and premium skill access. Quotas pool when organization membership is configured.",
  },
  enterprise: {
    name: "Enterprise",
    tag: "Sovereign & Dedicated",
    description: "Enterprise-only skill access. Hosting and service commitments require a separate agreement.",
  },
};

const quotaLabel = (quota: number): string => quota === -1 ? "Unlimited" : quota.toLocaleString();
const quotaUsageLabel = (used: number | null, quota: number | null): string => {
  if (used === null || quota === null) return "Unavailable";
  return `${used.toLocaleString()} / ${quota === -1 ? "∞" : quota.toLocaleString()} / day`;
};

export default function SubscriptionDashboard({
  user,
  subscription,
  planPresentation,
  billingProvider,
  stripePortalEnabled,
  searchParams,
  quotaMetrics,
  quotaMatrix,
}: SubscriptionDashboardProps) {
  const router = useRouter();
  const [interval, setInterval] = useState<"monthly" | "annual">("monthly");
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [downgradeLoading, setDowngradeLoading] = useState<"free" | "pro" | null>(null);
  const [errorNotice, setErrorNotice] = useState<{ message: string; code?: string } | null>(null);
  const [billingUsage, setBillingUsage] = useState<BillingUsageSummary | null>(null);
  const [billingUsageLoading, setBillingUsageLoading] = useState(true);
  const [billingUsageError, setBillingUsageError] = useState<string | null>(null);
  const [billingUsageRetry, setBillingUsageRetry] = useState(0);
  const [successNotice, setSuccessNotice] = useState<{
    title: string;
    message: string;
  } | null>(searchParams.success ? {
    title: "Checkout returned",
    message: "This redirect does not confirm payment. Your plan changes only after the provider webhook verifies and records settlement.",
  } : null);
  const [showCancelled, setShowCancelled] = useState(Boolean(searchParams.cancelled || searchParams.canceled));
  const billingEnabled = billingProvider !== null;
  const providerName = billingProvider === "paystack" ? "Paystack" : "Stripe";

  const currentPlan = planPresentation.plan;
  const purchasedPlan = planPresentation.isOperator ? planPresentation.purchasedSubscription.plan : planPresentation.plan;
  const planQuota = (plan: Plan, accessLevel: "ordinary" | "premium"): string =>
    quotaMatrix ? quotaLabel(quotaMatrix[plan][accessLevel]) : "Unavailable";
  const subscriptionStatus = subscription?.status ?? "active";
  const hasActivePaystackSubscription = subscription?.paymentProvider === "paystack" && subscriptionStatus === "active" && purchasedPlan !== "free";
  const canManagePaystackSubscription = subscription?.paymentProvider === "paystack" &&
    (subscriptionStatus === "active" || subscriptionStatus === "past_due") &&
    purchasedPlan !== "free" && subscription.canManagePaystackSubscription;
  const paystackSummaryActionState = getPaystackSummaryActionState({
    canManage: canManagePaystackSubscription,
    hasActivePaidSubscription: hasActivePaystackSubscription,
  });
  const hasPaystackPaymentIssue = canManagePaystackSubscription && subscriptionStatus === "past_due";
  const hasStripeSubscription = subscription?.paymentProvider === "stripe" &&
    ["active", "trialing", "past_due", "paused"].includes(subscriptionStatus) &&
    purchasedPlan !== "free";
  const hasManageableStripeSubscription = hasStripeSubscription && Boolean(subscription?.paymentCustomerId) && stripePortalEnabled;
  const hasPurchasedPro = purchasedPlan === "pro" && ["active", "trialing"].includes(subscriptionStatus);
  const hasPurchasedTeam = purchasedPlan === "team" && ["active", "trialing"].includes(subscriptionStatus);
  const planDetails = PLAN_INFO[currentPlan] ?? PLAN_INFO.free;

  useEffect(() => {
    const controller = new AbortController();
    setBillingUsageLoading(true);
    setBillingUsageError(null);

    fetch("/api/billing/portal/usage", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json() as BillingUsageSummary & { error?: string };
        if (!response.ok) throw new Error(payload.error || "Recorded billing usage could not be loaded.");
        return payload;
      })
      .then((payload) => setBillingUsage(payload))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setBillingUsageError(error instanceof Error ? error.message : "Recorded billing usage could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setBillingUsageLoading(false);
      });

    return () => controller.abort();
  }, [billingUsageRetry]);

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
    if (!stripePortalEnabled) {
      setErrorNotice({
        message: "Customer portal is not enabled in this environment.",
        code: "BILLING_DISABLED",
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
      router.replace("/dashboard/subscription");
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
              {planPresentation.isOperator ? (
                <span className="badge" style={{ background: "var(--surface-2)", color: "var(--text-secondary)" }}>
                  Effective access · {planPresentation.effectiveAccess.source.replaceAll("_", " ")}
                </span>
              ) : (
                <span className="badge" style={{ background: "var(--green-subtle)", color: "var(--green)" }}>
                  {subscriptionStatus === "active" ? "Active" : subscriptionStatus}
                </span>
              )}
            </div>
            <p className={styles.planDescription}>{planDetails.description}</p>
          </div>

          <div className={styles.planActions}>
            {subscription?.paymentCustomerId && subscription.paymentProvider === "stripe" && stripePortalEnabled ? (
              <button
                type="button"
                onClick={handleOpenPortal}
                disabled={portalLoading}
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
            ) : paystackSummaryActionState !== "none" ? (
              <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", justifyContent: "flex-end" }}>
                {paystackSummaryActionState === "manage" ? (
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
            <span className={styles.telemetryLabel}>
              {quotaMetrics.scope === "organization" ? `Ordinary Skills · ${quotaMetrics.orgName ?? "Team pool"}` : "Ordinary Skills"}
            </span>
            <span className={styles.telemetryValue}>
              {quotaUsageLabel(quotaMetrics.ordinaryUsed, quotaMetrics.ordinaryQuota)}
            </span>
          </div>

          <div className={styles.telemetryItem}>
            <span className={styles.telemetryLabel}>
              {quotaMetrics.scope === "organization" ? `Premium Skills · ${quotaMetrics.orgName ?? "Team pool"}` : "Premium Skills"}
            </span>
            <span className={styles.telemetryValue}>
              {quotaUsageLabel(quotaMetrics.premiumUsed, quotaMetrics.premiumQuota)}
            </span>
          </div>

          <div className={styles.telemetryItem}>
            <span className={styles.telemetryLabel}>Billing Period End</span>
            <span className={styles.telemetryValue}>
              {formatDate(subscription?.currentPeriodEnd ?? null)}
            </span>
          </div>

          {planPresentation.isOperator && (
            <div className={styles.telemetryItem}>
              <span className={styles.telemetryLabel}>Payment Rail</span>
              <span className={styles.telemetryValue}>
                {subscription?.paymentProvider ? `${subscription.paymentProvider.toUpperCase()} Verified` : "Local Database"}
              </span>
            </div>
          )}
        </div>
      </section>

      {planPresentation.isOperator && (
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
      )}

      <section className={styles.currentPlanCard} aria-labelledby="recorded-usage-title" style={{ marginTop: "var(--space-4)" }}>
        <div className={styles.planCardTop}>
          <div>
            <h2 id="recorded-usage-title">Recorded usage</h2>
            <p className={styles.planDescription}>
              Values come from saved usage and invoice records for this billing period. Missing database rows mean no usage was recorded here.
            </p>
          </div>
          {billingUsageError && (
            <button type="button" className="btn btn--secondary" onClick={() => setBillingUsageRetry((retry) => retry + 1)} disabled={billingUsageLoading}>
              {billingUsageLoading ? "Retrying…" : "Retry usage"}
            </button>
          )}
        </div>

        {billingUsageLoading ? (
          <p role="status" aria-live="polite">Loading recorded usage…</p>
        ) : billingUsageError ? (
          <p role="alert">{billingUsageError}</p>
        ) : billingUsage ? (
          <>
            <p className={styles.planDescription}>
              Period: {formatDate(billingUsage.currentBillingPeriod.start)} through {formatDate(billingUsage.currentBillingPeriod.endExclusive)}
              {billingUsage.currentBillingPeriod.source === "utc_calendar_month" ? " · calendar month because no subscription period is stored" : " · subscription period"}
            </p>
            <div className={styles.telemetryGrid}>
              <div className={styles.telemetryItem}>
                <span className={styles.telemetryLabel}>Recorded skill activations</span>
                <span className={styles.telemetryValue}>{billingUsage.usage.skillActivations.count.toLocaleString()}</span>
              </div>
              <div className={styles.telemetryItem}>
                <span className={styles.telemetryLabel}>Completed AI calls</span>
                <span className={styles.telemetryValue}>{billingUsage.usage.aiCalls.completed.toLocaleString()}</span>
              </div>
              <div className={styles.telemetryItem}>
                <span className={styles.telemetryLabel}>Active API keys</span>
                <span className={styles.telemetryValue}>{billingUsage.usage.activeApiKeys.count.toLocaleString()}</span>
              </div>
              <div className={styles.telemetryItem}>
                <span className={styles.telemetryLabel}>Recorded model cost</span>
                <span className={styles.telemetryValue}>
                  {billingUsage.cost.modelInference.knownUsd === null
                    ? `Partial · ${billingUsage.cost.modelInference.unpricedCompletedCalls} unpriced calls`
                    : `USD ${billingUsage.cost.modelInference.knownUsd}`}
                </span>
              </div>
            </div>
            <p className={styles.planDescription}>
              HTTP request totals are not instrumented; MCP server installations are not tracked.
              {billingUsage.cost.invoices.paid.length > 0 && ` Paid invoices recorded: ${billingUsage.cost.invoices.paid.map((invoice) => `${invoice.count} ${invoice.currency} invoice${invoice.count === 1 ? "" : "s"}`).join(", ")}.`}
            </p>
          </>
        ) : null}
      </section>

      <BillingPreferencesPanel />
      <InvoiceHistoryPanel />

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
          <div className={styles.planCard}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardPlanName}>Pro</h3>
              <p className={styles.cardPlanDesc}>
                Ordinary and premium skill access within the configured daily activation quotas.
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
                <span><strong>{planQuota("pro", "ordinary")} ordinary</strong> skill activations / day</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span><strong>{planQuota("pro", "premium")} premium</strong> skill activations / day</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Premium skills are available when enabled in the registry</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Daily activation limits follow the current saved plan policy</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Up to {API_KEY_LIMITS.pro} active API keys</span>
              </li>
            </ul>

            <div className={styles.cardAction}>
              {hasPaystackPaymentIssue ? (
                <button type="button" onClick={handlePaystackManagement} disabled={portalLoading} className={`${styles.actionBtn} ${styles.actionBtnSecondary}`}>
                  {portalLoading ? "Opening Paystack…" : "Fix Paystack payment"}
                </button>
              ) : hasManageableStripeSubscription ? (
                <button type="button" onClick={handleOpenPortal} disabled={portalLoading} className={`${styles.actionBtn} ${styles.actionBtnSecondary}`}>
                  {portalLoading ? "Opening Stripe…" : "Manage plan in Stripe"}
                </button>
              ) : hasStripeSubscription ? (
                <Link href="/contact?topic=billing" className={`${styles.actionBtn} ${styles.actionBtnSecondary}`}>Contact Billing Support</Link>
              ) : hasPurchasedPro ? (
                <button type="button" disabled className={`${styles.actionBtn} ${styles.actionBtnSecondary} ${styles.actionBtnDisabled}`}>
                  <ShieldCheck size={16} weight="fill" aria-hidden="true" />
                  Current Paid Plan
                </button>
              ) : hasActivePaystackSubscription && purchasedPlan === "team" && !canManagePaystackSubscription ? (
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
          <div className={styles.planCard}>
            <div className={styles.cardHeader}>
              <h3 className={styles.cardPlanName}>Team</h3>
              <p className={styles.cardPlanDesc}>
                Ordinary and premium skill access. Organization quotas pool when membership is configured.
              </p>
            </div>

            <div className={styles.cardPricing}>
              <span className={styles.cardPrice}>
                {`$${priceForInterval("team", interval)}`}
              </span>
              <span className={styles.cardInterval}>
                {interval === "monthly" ? "/ month" : "/ year (2 mo free)"}
              </span>
            </div>

            <ul className={styles.featuresList}>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span><strong>{planQuota("team", "ordinary")} ordinary</strong> skill activations / day</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span><strong>{planQuota("team", "premium")} premium</strong> skill activations / day</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Organization quota pooling applies when organization membership is configured</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Premium skills are available when enabled in the registry</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Up to {API_KEY_LIMITS.team} active API keys</span>
              </li>
            </ul>

            <div className={styles.cardAction}>
              {hasPaystackPaymentIssue ? (
                <button type="button" onClick={handlePaystackManagement} disabled={portalLoading} className={`${styles.actionBtn} ${styles.actionBtnSecondary}`}>
                  {portalLoading ? "Opening Paystack…" : "Fix Paystack payment"}
                </button>
              ) : hasManageableStripeSubscription ? (
                <button type="button" onClick={handleOpenPortal} disabled={portalLoading} className={`${styles.actionBtn} ${styles.actionBtnSecondary}`}>
                  {portalLoading ? "Opening Stripe…" : "Manage plan in Stripe"}
                </button>
              ) : hasStripeSubscription ? (
                <Link href="/contact?topic=billing" className={`${styles.actionBtn} ${styles.actionBtnSecondary}`}>Contact Billing Support</Link>
              ) : hasPurchasedTeam ? (
                <button type="button" disabled className={`${styles.actionBtn} ${styles.actionBtnSecondary} ${styles.actionBtnDisabled}`}>
                  <ShieldCheck size={16} weight="fill" aria-hidden="true" />
                  Current Paid Plan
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
                Contact us to discuss enterprise access and any hosting, support, or compliance requirements.
              </p>
            </div>

            <div className={styles.cardPricing}>
              <span className={styles.cardPrice}>Custom</span>
              <span className={styles.cardInterval}>Custom plan</span>
            </div>

            <ul className={styles.featuresList}>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Ordinary, premium, and enterprise-only skill access</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span><strong>{planQuota("enterprise", "ordinary")}</strong> ordinary-skill activations / day</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span><strong>{planQuota("enterprise", "premium")}</strong> premium-skill activations / day</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Hosting, support, and service levels must be agreed separately</span>
              </li>
              <li className={styles.featureItem}>
                <CheckCircle size={16} weight="fill" className={styles.featureCheck} aria-hidden="true" />
                <span>Up to {API_KEY_LIMITS.enterprise.toLocaleString()} active API keys</span>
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
          Current daily activation policies and active API key limits. Other capabilities depend on registry availability and account configuration.
        </p>
        {!quotaMatrix && (
          <p role="status" className={styles.entitlementsSubtitle}>
            Live quota policies could not be loaded. Quota values are hidden until the policy store is available.
          </p>
        )}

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
                <td className={currentPlan === "free" ? styles.activePlanCol : ""}>{planQuota("free", "ordinary")} / day</td>
                <td className={currentPlan === "pro" ? styles.activePlanCol : ""}>{planQuota("pro", "ordinary")} / day</td>
                <td className={currentPlan === "team" ? styles.activePlanCol : ""}>{planQuota("team", "ordinary")} / day</td>
                <td className={currentPlan === "enterprise" ? styles.activePlanCol : ""}>{planQuota("enterprise", "ordinary")} / day</td>
              </tr>
              <tr>
                <td className={styles.featureNameCell}>Daily Premium Skill Activations</td>
                <td className={currentPlan === "free" ? styles.activePlanCol : ""}>{planQuota("free", "premium")} / day</td>
                <td className={currentPlan === "pro" ? styles.activePlanCol : ""}>{planQuota("pro", "premium")} / day</td>
                <td className={currentPlan === "team" ? styles.activePlanCol : ""}>{planQuota("team", "premium")} / day</td>
                <td className={currentPlan === "enterprise" ? styles.activePlanCol : ""}>{planQuota("enterprise", "premium")} / day</td>
              </tr>
              <tr>
                <td className={styles.featureNameCell}>Active API key limit</td>
                <td className={currentPlan === "free" ? styles.activePlanCol : ""}>{API_KEY_LIMITS.free.toLocaleString()}</td>
                <td className={currentPlan === "pro" ? styles.activePlanCol : ""}>{API_KEY_LIMITS.pro.toLocaleString()}</td>
                <td className={currentPlan === "team" ? styles.activePlanCol : ""}>{API_KEY_LIMITS.team.toLocaleString()}</td>
                <td className={currentPlan === "enterprise" ? styles.activePlanCol : ""}>{API_KEY_LIMITS.enterprise.toLocaleString()}</td>
              </tr>
              <tr>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Footer environment notice */}
      <footer className={styles.envNote}>
        <Sparkle size={14} aria-hidden="true" />
        <span>
          SkillOS Labs Inc Subscription Gateway · Billing availability depends on deployment configuration.
        </span>
      </footer>
    </div>
  );
}

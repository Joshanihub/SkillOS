"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle, MinusCircle, Clock } from "@phosphor-icons/react";
import { PLAN_PRICING } from "@/lib/plan-pricing";
import { API_KEY_LIMITS, type Plan } from "@/lib/plan-registry";
import type { PlanQuotaMatrix } from "@/lib/entitlements";
import styles from "./Pricing.module.css";

interface PlanDef {
  id: Plan;
  name: string;
  monthlyPrice: string;
  annualPrice: string;
  annualMonthlyEquiv: string;
  period: string;
  description: string;
  cta: string;
  ctaHref: string;
  highlight: boolean;
  features: string[];
}

const formatQuota = (quota: number): string => quota === -1 ? "Unlimited" : quota.toLocaleString();
const formatKeyLimit = (limit: number): string => `${limit.toLocaleString()} active API key${limit === 1 ? "" : "s"}`;

interface PricingClientProps {
  billingConfigured: boolean;
  quotaMatrix: PlanQuotaMatrix | null;
}

export function PricingClient({ billingConfigured, quotaMatrix }: PricingClientProps) {
  const [billing, setBilling] = useState<"monthly" | "annual">("monthly");
  const isAnnual = billing === "annual";
  const planQuota = (plan: Plan, accessLevel: "ordinary" | "premium"): string =>
    quotaMatrix ? formatQuota(quotaMatrix[plan][accessLevel]) : "temporarily unavailable";
  const plans: PlanDef[] = [
    {
      id: "free", name: "Free", monthlyPrice: "$0", annualPrice: "$0", annualMonthlyEquiv: "forever", period: "forever",
      description: "Browse the public registry and activate ordinary-access skills.", cta: "Get Started Free", ctaHref: "/login", highlight: false,
      features: [
        `+ ${planQuota("free", "ordinary")} ordinary-skill activations per day`,
        `+ ${planQuota("free", "premium")} premium-skill activations per day`,
        `+ ${formatKeyLimit(API_KEY_LIMITS.free)}`,
        "- Premium and enterprise-only skill access",
      ],
    },
    {
      id: "pro", name: "Pro", monthlyPrice: `$${PLAN_PRICING.pro.monthlyUsd}`, annualPrice: `$${PLAN_PRICING.pro.annualUsd}`,
      annualMonthlyEquiv: `$${Math.round(PLAN_PRICING.pro.annualUsd / 12)}/mo`, period: "per month",
      description: "Ordinary and premium skill access with plan-based activation quotas.", cta: "Start Pro", ctaHref: "/login?plan=pro", highlight: true,
      features: [
        "+ Ordinary and premium skill access",
        `+ ${planQuota("pro", "ordinary")} ordinary-skill activations per day`,
        `+ ${planQuota("pro", "premium")} premium-skill activations per day`,
        `+ ${formatKeyLimit(API_KEY_LIMITS.pro)}`,
        "- Enterprise-only skill access",
      ],
    },
    {
      id: "team", name: "Team", monthlyPrice: `$${PLAN_PRICING.team.monthlyUsd}`, annualPrice: `$${PLAN_PRICING.team.annualUsd}`,
      annualMonthlyEquiv: `$${Math.round(PLAN_PRICING.team.annualUsd / 12)}/mo`, period: "per month",
      description: "Ordinary and premium skill access. Quotas are pooled when the account belongs to an organization.", cta: "Start Team", ctaHref: "/login?plan=team", highlight: false,
      features: [
        "+ Ordinary and premium skill access",
        `+ ${planQuota("team", "ordinary")} ordinary-skill activations per day`,
        `+ ${planQuota("team", "premium")} premium-skill activations per day`,
        "+ Organization quota pooling when organization membership is configured",
        `+ ${formatKeyLimit(API_KEY_LIMITS.team)}`,
        "- Enterprise-only skill access",
      ],
    },
    {
      id: "enterprise", name: "Enterprise", monthlyPrice: "Custom", annualPrice: "Custom", annualMonthlyEquiv: "contact us", period: "contact us",
      description: "Contact us to discuss enterprise access and requirements. No standard hosting or SLA commitment is published here.",
      cta: "Contact Sales", ctaHref: "/contact?topic=enterprise", highlight: false,
      features: [
        "+ Ordinary, premium, and enterprise-only skill access",
        `+ ${planQuota("enterprise", "ordinary")} ordinary-skill activations per day`,
        `+ ${planQuota("enterprise", "premium")} premium-skill activations per day`,
        `+ ${formatKeyLimit(API_KEY_LIMITS.enterprise)}`,
        "+ Contracted services are scoped separately with the customer",
      ],
    },
  ];

  return (
    <>
      {/* Billing toggle */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "var(--space-3)",
          marginBottom: "var(--space-10)",
        }}
      >
        <span
          style={{
            fontSize: "var(--text-sm)",
            fontWeight: 500,
            color: billing === "monthly" ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          Monthly
        </span>
        <button
          id="billing-toggle"
          aria-pressed={isAnnual}
          aria-label={isAnnual ? "Switch to monthly billing" : "Switch to annual billing"}
          onClick={() => setBilling(isAnnual ? "monthly" : "annual")}
          style={{
            position: "relative",
            width: 48,
            height: 26,
            borderRadius: 9999,
            background: isAnnual ? "var(--accent)" : "var(--surface-3)",
            transition: "background 200ms",
            border: "none",
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          <span
            style={{
              position: "absolute",
              top: 3,
              left: isAnnual ? 25 : 3,
              width: 20,
              height: 20,
              borderRadius: "50%",
              background: "#fff",
              transition: "left 200ms",
              boxShadow: "0 1px 4px rgba(0,0,0,.2)",
            }}
          />
        </button>
        <span
          style={{
            fontSize: "var(--text-sm)",
            fontWeight: 500,
            color: billing === "annual" ? "var(--text-primary)" : "var(--text-secondary)",
          }}
        >
          Annual
          <span
            style={{
              display: "inline-block",
              marginLeft: "0.4rem",
              padding: "1px 6px",
              borderRadius: 9999,
              background: "var(--accent-muted)",
              color: "var(--accent)",
              fontSize: "0.7rem",
              fontWeight: 700,
              letterSpacing: "0.03em",
              textTransform: "uppercase",
            }}
          >
            Save ~17%
          </span>
        </span>
      </div>

      {/* Plan cards */}
      {!quotaMatrix && (
        <p role="status" style={{ textAlign: "center", color: "var(--text-secondary)" }}>
          Daily quota policies could not be loaded. Current limits are hidden until the policy store is available.
        </p>
      )}
      <div className={styles.pricingGrid}>
        {plans.map((plan) => {
          const showAnnual = isAnnual && plan.id !== "enterprise" && plan.id !== "free";
          const displayPrice = billingConfigured || plan.id === "free"
            ? showAnnual ? plan.annualPrice : plan.monthlyPrice
            : "Planned";
          const displayPeriod = billingConfigured || plan.id === "free"
            ? showAnnual
              ? `/ yr \u00b7 ${plan.annualMonthlyEquiv} billed annually`
              : plan.id === "free" ? plan.period : plan.period
            : "not available for purchase";

          return (
            <div
              key={plan.id}
              className={`${styles.card} ${plan.highlight ? styles.cardHighlight : ""}`}
              id={`plan-${plan.id}`}
            >
              <div className={styles.planBadgeWrapper}>
                <span className={`badge badge--${plan.id === "free" ? "free" : plan.id === "pro" ? "pro" : plan.id === "team" ? "team" : "enterprise"}`}>
                  {plan.name}
                </span>
              </div>
              <div className={styles.priceWrapper}>
                <span className={styles.price}>{displayPrice}</span>
                <span className={styles.period}>{displayPeriod}</span>
              </div>
              <p className={styles.description}>{plan.description}</p>
              {billingConfigured || plan.id === "free" ? (
                <Link
                  href={showAnnual && (plan.id === "pro" || plan.id === "team") ? `${plan.ctaHref}&interval=annual` : plan.ctaHref}
                  className={`btn ${plan.highlight ? "btn--primary" : "btn--secondary"} ${styles.cta}`}
                  id={`plan-cta-${plan.id}`}
                >
                  {plan.cta}
                </Link>
              ) : (
                <span className={`btn btn--secondary ${styles.cta}`} aria-disabled="true">
                  <Clock size={16} aria-hidden="true" /> Not available yet
                </span>
              )}
              <ul className={styles.featureList}>
                {plan.features.map((f) => {
                  const isExcluded = f.startsWith("-");
                  const featureText = f.slice(2);
                  return (
                    <li key={f} className={`${styles.featureItem} ${isExcluded ? styles["featureItem--excluded"] : styles["featureItem--included"]}`}>
                      {isExcluded ? <MinusCircle size={16} weight="fill" aria-hidden="true" /> : <CheckCircle size={16} weight="fill" aria-hidden="true" />}
                      {featureText}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </>
  );
}

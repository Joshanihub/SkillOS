"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle, MinusCircle, Clock } from "@phosphor-icons/react";
import { PLAN_PRICING } from "@/lib/plan-pricing";
import styles from "./Pricing.module.css";

interface PlanDef {
  id: string;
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

const PLANS: PlanDef[] = [
  {
    id: "free",
    name: "Free",
    monthlyPrice: "$0",
    annualPrice: "$0",
    annualMonthlyEquiv: "forever",
    period: "forever",
    description: "Open registry access. No credit card required.",
    cta: "Get Started Free",
    ctaHref: "/login",
    highlight: false,
    features: [
      "+ Full registry browse",
      "+ 10 ordinary-skill activations / day",
      "+ GitHub or Google sign-in",
      "+ 1 API key",
      "+ Community support",
      "- Premium skills",
      "- Connectors",
      "- Skill Studio",
      "- Analytics dashboard",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    monthlyPrice: `$${PLAN_PRICING.pro.monthlyUsd}`,
    annualPrice: `$${PLAN_PRICING.pro.annualUsd}`,
    annualMonthlyEquiv: `$${Math.round(PLAN_PRICING.pro.annualUsd / 12)}/mo`,
    period: "per month",
    description: "For professionals who need premium skills and connectors.",
    cta: "Start Pro",
    ctaHref: "/login?plan=pro",
    highlight: true,
    features: [
      "+ Everything in Free",
      "+ 200 ordinary activations / day",
      "+ 20 premium activations / day",
      "+ All connectors (15+)",
      "+ Skill Studio — record & publish",
      "+ 5 API keys",
      "+ Usage dashboard",
      "+ Priority support",
      "- Team pooling",
      "- Enterprise-only skills",
    ],
  },
  {
    id: "team",
    name: "Team",
    monthlyPrice: `$${PLAN_PRICING.team.monthlyUsd}`,
    annualPrice: `$${PLAN_PRICING.team.annualUsd}`,
    annualMonthlyEquiv: `$${Math.round(PLAN_PRICING.team.annualUsd / 12)}/mo`,
    period: "per month · up to 10 seats",
    description: "Shared quota across your whole team. Admin controls included.",
    cta: "Start Team",
    ctaHref: "/login?plan=team",
    highlight: false,
    features: [
      "+ Everything in Pro",
      "+ 500 ordinary activations / day (pooled)",
      "+ 100 premium activations / day (pooled)",
      "+ Org shared connectors",
      "+ Seat management + roles",
      "+ Usage visibility per member",
      "+ 25 API keys",
      "+ Dedicated support",
      "- Enterprise-only skills",
      "- SSO / SAML",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    monthlyPrice: "Custom",
    annualPrice: "Custom",
    annualMonthlyEquiv: "contact us",
    period: "contact us",
    description: "Unlimited usage, enterprise-only skills, SSO, on-prem, and SLA.",
    cta: "Contact Sales",
    ctaHref: "/contact?topic=enterprise",
    highlight: false,
    features: [
      "+ Everything in Team",
      "+ Unlimited activations",
      "+ Enterprise-only skills (HIPAA, etc.)",
      "+ SSO / SAML",
      "+ On-premises deployment",
      "+ Custom SLA",
      "+ Dedicated success manager",
      "+ Audit logs & compliance exports",
      "+ Vertical add-ons included",
      "+ Custom connector development",
    ],
  },
];

interface PricingClientProps {
  billingConfigured: boolean;
}

export function PricingClient({ billingConfigured }: PricingClientProps) {
  const [billing, setBilling] = useState<"monthly" | "annual">("monthly");
  const isAnnual = billing === "annual";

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
      <div className={styles.pricingGrid}>
        {PLANS.map((plan) => {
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
              {plan.highlight && (
                <div className={styles.popularBadge}>Most Popular</div>
              )}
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

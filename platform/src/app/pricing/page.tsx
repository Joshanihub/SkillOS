import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle, Clock, MinusCircle } from "@phosphor-icons/react/dist/ssr";
import { getBillingProvider } from "@/lib/billing-availability";
import { PLAN_PRICING } from "@/lib/plan-pricing";
import { WaitlistForm } from "@/components/WaitlistForm";
import PricingCTA from "@/components/PricingCTA";
import styles from "./Pricing.module.css";

export const metadata: Metadata = {
  title: "Pricing — SkillOS Labs Inc",
  description: "Free to start, scale with your needs. Plans for individuals, teams, and enterprise — with vertical add-ons for Healthcare, Fintech, and Legal.",
};

const PLANS = [
  {
    id: "free",
    name: "Free",
    price: "$0",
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
    price: `$${PLAN_PRICING.pro.monthlyUsd}`,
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
    price: `$${PLAN_PRICING.team.monthlyUsd}`,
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
    price: "Custom",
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

const VERTICAL_ADDONS = [
  { name: "Healthcare Pack", price: "Not for sale yet", features: ["HIPAA Compliance Specialist", "HL7 FHIR Specialist", "Clinical Documentation Specialist", "Patient Safety Auditor"] },
  { name: "Fintech Pack", price: "Not for sale yet", features: ["Financial Compliance Specialist", "Payment Integration Specialist (M-Pesa, Paystack, Stripe)", "Risk & Fraud Detection", "Open Banking Specialist"] },
  { name: "Legal Pack", price: "Not for sale yet", features: ["Contract Review Specialist", "Legal Research Specialist", "Legal Document Drafter", "Compliance Monitoring Specialist"] },
];

const FAQS = [
  { q: "Does the free tier require a credit card?", a: "No. Sign in with GitHub or Google and you're in. No card until you upgrade." },
  { q: "What counts as a 'skill activation'?", a: "Each call to activate_skill or chain_skills (via MCP or API) that successfully loads a skill. Browse, search, and info calls are never counted." },
  { q: "When does my daily quota reset?", a: "At midnight UTC every day. You'll see the exact reset time in your dashboard when you're close to the limit." },
  { q: "Can I cancel or change my plan?", a: "Stripe subscriptions can be managed through its customer portal. Paystack subscription changes are handled through SkillOS Labs Inc billing support so a second payment mandate is never created accidentally." },
  { q: "Is SkillOS Labs Inc open source?", a: "The registry uses the licenses declared with its skill definitions. The platform licensing is stated in the site footer and repository documentation." },
  { q: "Do vertical add-ons require a base plan?", a: "Vertical add-ons are planned and are not available for purchase yet." },
];

export default async function PricingPage() {
  const billingProvider = getBillingProvider();
  const billingConfigured = billingProvider !== null;

  return (
    <div className="section">
      <div className="container">
        {/* Header */}
        <div className={styles.header}>
          <h1>{billingConfigured ? "Simple, honest pricing" : "Paid plans are not open yet"}</h1>
          <p>
            {billingConfigured
              ? <>Start free. Upgrade when it makes sense. No dark patterns — we show you everything each plan <em>doesn't</em> include.</>
              : <>The public registry remains available. Paid plans and vertical add-ons are a roadmap until payment configuration and their corresponding capabilities are production-ready.</>}
          </p>
        </div>

        {/* Plan cards */}
        <div className={styles.pricingGrid}>
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`${styles.card} ${plan.highlight ? styles.cardHighlight : ""}`}
              id={`plan-${plan.id}`}
            >
              {plan.highlight && (
                <div className={styles.popularBadge}>
                  Most Popular
                </div>
              )}
              <div className={styles.planBadgeWrapper}>
                <span className={`badge badge--${plan.id === "free" ? "free" : plan.id === "pro" ? "pro" : plan.id === "team" ? "team" : "enterprise"}`}>
                  {plan.name}
                </span>
              </div>
              <div className={styles.priceWrapper}>
                <span className={styles.price}>
                  {billingConfigured || plan.id === "free" ? plan.price : "Planned"}
                </span>
                <span className={styles.period}>
                  {billingConfigured || plan.id === "free" ? plan.period : "not available for purchase"}
                </span>
              </div>
              <p className={styles.description}>
                {plan.description}
              </p>
              {/* Billing active + paid plan: use PricingCTA to initiate the selected provider checkout.
                  Billing inactive, or free/enterprise: static link / disabled button. */}
              {billingConfigured && (plan.id === "pro" || plan.id === "team") ? (
                <PricingCTA
                  plan={plan.id as "pro" | "team"}
                  label={plan.cta}
                  highlight={plan.highlight}
                  billingProvider={billingProvider}
                />
              ) : billingConfigured || plan.id === "free" ? (
                <Link
                  href={plan.ctaHref}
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
          ))}
        </div>

        {/* Vertical Add-ons */}
        <div className={styles.addonsSection}>
          <div className={styles.addonsHeader}>
            <h2>Vertical Add-ons — planned</h2>
            <p>
              These bundles describe intended coverage only. They are not currently sold or activated, so upgrading a plan never implies that an add-on has been granted.
            </p>
          </div>
          <div className={styles.addonsGrid}>
            {VERTICAL_ADDONS.map((addon) => (
              <div key={addon.name} className={styles.addonCard} id={`addon-${addon.name.toLowerCase().replace(/\s+/g, "-")}`}>
                <div className={styles.addonHeader}>
                  <h3 className={styles.addonTitle}>{addon.name}</h3>
                  <span className={styles.addonPrice}>{addon.price}</span>
                </div>
                <ul className={styles.featureList}>
                  {addon.features.map((f) => (
                    <li key={f} className={styles.featureItem}><CheckCircle size={16} weight="fill" aria-hidden="true" /> {f}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* FAQ */}
        <div className={styles.faqSection}>
          <h2 className={styles.faqHeader}>Frequently asked questions</h2>
          <div className={styles.faqList}>
            {FAQS.map((faq) => (
              <details key={faq.q} className="accordion" id={`faq-${faq.q.substring(0, 20).toLowerCase().replace(/\s+/g, "-")}`}>
                <summary>{faq.q}</summary>
                <div className="accordion__content">
                  <p style={{ margin: 0 }}>{faq.a}</p>
                </div>
              </details>
            ))}
          </div>
        </div>

        {/* Waitlist — capture intent from visitors not ready to purchase */}
        {!billingConfigured && (
          <div
            style={{
              marginTop: "var(--space-16)",
              paddingTop: "var(--space-12)",
              borderTop: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "var(--space-4)",
              textAlign: "center",
            }}
          >
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)", margin: 0 }}>
              Paid plans aren&apos;t available yet — but you can reserve your spot.
            </p>
            <WaitlistForm
              source="pricing"
              heading="Join the early access list"
              subheading="Be the first to know when Pro, Team, and Enterprise plans open. We'll reach out before public launch."
            />
          </div>
        )}
      </div>
    </div>
  );
}

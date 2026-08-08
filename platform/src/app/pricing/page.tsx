import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Pricing — SkillOS",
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
      "✅ Full registry browse",
      "✅ 10 ordinary-skill activations / day",
      "✅ GitHub OAuth sign-in",
      "✅ 1 API key",
      "✅ Community support",
      "❌ Premium skills",
      "❌ Connectors",
      "❌ Skill Studio",
      "❌ Analytics dashboard",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: "$19",
    period: "per month",
    description: "For professionals who need premium skills and connectors.",
    cta: "Start Pro",
    ctaHref: "/login?plan=pro",
    highlight: true,
    features: [
      "✅ Everything in Free",
      "✅ 200 ordinary activations / day",
      "✅ 20 premium activations / day",
      "✅ All connectors (15+)",
      "✅ Skill Studio — record & publish",
      "✅ 5 API keys",
      "✅ Usage dashboard",
      "✅ Priority support",
      "❌ Team pooling",
      "❌ Enterprise-only skills",
    ],
  },
  {
    id: "team",
    name: "Team",
    price: "$79",
    period: "per month · up to 10 seats",
    description: "Shared quota across your whole team. Admin controls included.",
    cta: "Start Team Trial",
    ctaHref: "/login?plan=team",
    highlight: false,
    features: [
      "✅ Everything in Pro",
      "✅ 500 ordinary activations / day (pooled)",
      "✅ 100 premium activations / day (pooled)",
      "✅ Org shared connectors",
      "✅ Seat management + roles",
      "✅ Usage visibility per member",
      "✅ 25 API keys",
      "✅ Dedicated support",
      "❌ Enterprise-only skills",
      "❌ SSO / SAML",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    price: "Custom",
    period: "contact us",
    description: "Unlimited usage, enterprise-only skills, SSO, on-prem, and SLA.",
    cta: "Contact Sales",
    ctaHref: "mailto:enterprise@skillos.dev",
    highlight: false,
    features: [
      "✅ Everything in Team",
      "✅ Unlimited activations",
      "✅ Enterprise-only skills (HIPAA, etc.)",
      "✅ SSO / SAML",
      "✅ On-premises deployment",
      "✅ Custom SLA",
      "✅ Dedicated success manager",
      "✅ Audit logs & compliance exports",
      "✅ Vertical add-ons included",
      "✅ Custom connector development",
    ],
  },
];

const VERTICAL_ADDONS = [
  { name: "Healthcare Pack", price: "$29/mo", features: ["HIPAA Compliance Specialist", "HL7 FHIR Specialist", "Clinical Documentation Specialist", "Patient Safety Auditor"] },
  { name: "Fintech Pack", price: "$29/mo", features: ["Financial Compliance Specialist", "Payment Integration Specialist (M-Pesa, Paystack, Stripe)", "Risk & Fraud Detection", "Open Banking Specialist"] },
  { name: "Legal Pack", price: "$29/mo", features: ["Contract Review Specialist", "Legal Research Specialist", "Legal Document Drafter", "Compliance Monitoring Specialist"] },
];

const FAQS = [
  { q: "Does the free tier require a credit card?", a: "No. Sign in with GitHub and you're in. No card until you upgrade." },
  { q: "What counts as a 'skill activation'?", a: "Each call to activate_skill or chain_skills (via MCP or API) that successfully loads a skill. Browse, search, and info calls are never counted." },
  { q: "When does my daily quota reset?", a: "At midnight UTC every day. You'll see the exact reset time in your dashboard when you're close to the limit." },
  { q: "Can I cancel anytime?", a: "Yes. Cancel from your subscription settings. You keep Pro/Team access until the end of your billing period. No surprise charges." },
  { q: "Is SkillOS open source?", a: "The core registry and MCP runtime are MIT-licensed on GitHub. The web platform (this app) is proprietary. Open core model." },
  { q: "Do vertical add-ons require a base plan?", a: "Yes — add-ons require Pro or above, since they include premium-tier skills." },
];

export default async function PricingPage() {
  const session = await auth();

  return (
    <div className="section">
      <div className="container">
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: "var(--space-12)" }}>
          <h1 style={{ marginBottom: "var(--space-4)" }}>Simple, honest pricing</h1>
          <p style={{ maxWidth: "52ch", marginInline: "auto", fontSize: "var(--text-lg)" }}>
            Start free. Upgrade when it makes sense. No dark patterns — we show you
            everything each plan <em>doesn't</em> include.
          </p>
        </div>

        {/* Plan cards */}
        <div className="grid--pricing" style={{ marginBottom: "var(--space-16)" }}>
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`card ${plan.highlight ? "card--accent-border" : ""}`}
              style={{ position: "relative" }}
              id={`plan-${plan.id}`}
            >
              {plan.highlight && (
                <div
                  style={{
                    position: "absolute",
                    top: -12,
                    left: "50%",
                    transform: "translateX(-50%)",
                    background: "var(--accent)",
                    color: "white",
                    fontSize: "var(--text-xs)",
                    fontWeight: 700,
                    padding: "2px var(--space-3)",
                    borderRadius: "var(--radius-full)",
                    letterSpacing: "0.05em",
                    textTransform: "uppercase",
                    whiteSpace: "nowrap",
                  }}
                >
                  Most Popular
                </div>
              )}
              <div style={{ marginBottom: "var(--space-5)" }}>
                <span className={`badge badge--${plan.id === "free" ? "free" : plan.id === "pro" ? "pro" : plan.id === "team" ? "team" : "enterprise"}`}>
                  {plan.name}
                </span>
              </div>
              <div style={{ marginBottom: "var(--space-2)" }}>
                <span style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-3xl)", fontWeight: 800, color: "var(--text-primary)" }}>
                  {plan.price}
                </span>
                <span style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", marginLeft: "var(--space-2)" }}>
                  {plan.period}
                </span>
              </div>
              <p style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-5)" }}>
                {plan.description}
              </p>
              <Link
                href={plan.ctaHref}
                className={`btn ${plan.highlight ? "btn--primary" : "btn--secondary"}`}
                style={{ width: "100%", justifyContent: "center", marginBottom: "var(--space-6)" }}
                id={`plan-cta-${plan.id}`}
              >
                {plan.cta}
              </Link>
              <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                {plan.features.map((f) => (
                  <li key={f} style={{ fontSize: "var(--text-sm)", color: f.startsWith("❌") ? "var(--text-tertiary)" : "var(--text-secondary)" }}>
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Vertical Add-ons */}
        <div style={{ marginBottom: "var(--space-16)" }}>
          <div style={{ textAlign: "center", marginBottom: "var(--space-8)" }}>
            <h2>Vertical Add-ons</h2>
            <p style={{ marginInline: "auto", marginTop: "var(--space-3)" }}>
              Industry-specific premium skill packs. Available on Pro and above.
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "var(--space-5)" }}>
            {VERTICAL_ADDONS.map((addon) => (
              <div key={addon.name} className="card" id={`addon-${addon.name.toLowerCase().replace(/\s+/g, "-")}`}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-4)" }}>
                  <h3 style={{ fontSize: "var(--text-base)" }}>{addon.name}</h3>
                  <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, color: "var(--accent)" }}>{addon.price}</span>
                </div>
                <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                  {addon.features.map((f) => (
                    <li key={f} style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>✅ {f}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* FAQ */}
        <div style={{ maxWidth: 720, marginInline: "auto" }}>
          <h2 style={{ textAlign: "center", marginBottom: "var(--space-8)" }}>Frequently asked questions</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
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
      </div>
    </div>
  );
}

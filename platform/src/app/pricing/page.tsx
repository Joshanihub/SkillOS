import type { Metadata } from "next";
import { CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { getBillingProvider } from "@/lib/billing-availability";
import { WaitlistForm } from "@/components/WaitlistForm";
import { MarketingScrollProvider } from "@/components/MarketingScrollProvider";
import { PricingClient } from "./PricingClient";
import { loadPlanQuotaMatrix, type PlanQuotaMatrix } from "@/lib/entitlements";
import styles from "./Pricing.module.css";

export const metadata: Metadata = {
  title: "Pricing — SkillOS Labs Inc",
  description: "Free to start, scale with your needs. Plans for individuals, teams, and enterprise — with vertical add-ons for Healthcare, Fintech, and Legal.",
};

const VERTICAL_ADDONS = [
  { name: "Healthcare Pack", price: "Not for sale yet", features: ["HIPAA Compliance Specialist", "HL7 FHIR Specialist", "Clinical Documentation Specialist", "Patient Safety Auditor"] },
  { name: "Fintech Pack", price: "Not for sale yet", features: ["Financial Compliance Specialist", "Payment Integration Specialist (Stripe, Razorpay, M-Pesa, Paystack, PIX)", "Risk & Fraud Detection", "Open Banking Specialist"] },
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
  let quotaMatrix: PlanQuotaMatrix | null = null;
  try {
    quotaMatrix = await loadPlanQuotaMatrix();
  } catch (error) {
    console.error("[pricing] live quota policies are unavailable", {
      errorType: error instanceof Error ? error.name : "unknown",
    });
  }
  const billingConfigured = billingProvider !== null;

  return (
    <MarketingScrollProvider>
      <div className="section">
        <div className="container">
        {/* Header */}
        <div className={styles.header}>
          <h1>{billingConfigured ? "Simple, honest pricing" : "Paid plans are not open yet"}</h1>
          <p>
            {billingConfigured
              ? <>Start free. Upgrade when it makes sense. No dark patterns — we show you everything each plan <em>doesn&apos;t</em> include.</>
              : <>The public registry remains available. Paid plans and vertical add-ons are a roadmap until payment configuration and their corresponding capabilities are production-ready.</>}
          </p>
        </div>

        {/* Plan cards with billing toggle — interactive, client-rendered */}
        <PricingClient billingConfigured={billingConfigured} quotaMatrix={quotaMatrix} />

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
    </MarketingScrollProvider>
  );
}

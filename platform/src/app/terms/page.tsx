import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpenText, Scales, ShieldWarning, Sparkle, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import styles from "./Terms.module.css";

export const metadata: Metadata = {
  title: "Terms of Use — SkillOS Labs",
  description: "The current operational terms and product boundaries for SkillOS Labs.",
};

const USE_PRINCIPLES = [
  {
    title: "Review before relying",
    icon: ShieldWarning,
    copy: "SkillOS Labs can organize expertise, retrieve evidence, and help draft work. It does not replace the judgment, review, authority, or professional obligations of the person using it.",
  },
  {
    title: "Treat evidence as a starting point",
    icon: Sparkle,
    copy: "Research-backed responses can be incomplete, time-sensitive, or wrong. Verify cited material in its original context, and obtain qualified review for legal, medical, financial, safety-critical, or other high-impact decisions.",
  },
  {
    title: "Use only authorized data and access",
    icon: WarningCircle,
    copy: "Do not provide credentials, confidential material, or third-party personal data unless you are authorized to do so and have an appropriate retention and provider-review process.",
  },
];

export default function TermsPage() {
  return (
    <article className="page-body">
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.heroLayout}>
            <div>
              <div className={styles.draftBadge}>
                <span className={styles.draftDot} aria-hidden="true" />
                Draft Operational Notice · Pre-Production
              </div>
              <p className="overline">SkillOS Labs / Product terms · Reviewed 2 January 2027</p>
              <h1 className={styles.title}>Terms that describe the product we have today.</h1>
              <p className={styles.lede}>
                These operational terms explain the boundaries of the current SkillOS Labs application. They are a transparent product notice, not a substitute for counsel-reviewed legal terms for a production service.
              </p>
            </div>
            <aside className={styles.notice} aria-label="Legal review notice">
              <Scales size={28} weight="duotone" aria-hidden="true" />
              <div>
                <p className={styles.noticeLabel}>Draft Notice — Legal Review Required</p>
                <p>These terms describe the platform&apos;s current operational behavior and technical boundaries. Prior to production launch, have jurisdiction-appropriate terms, privacy disclosures, retention rules, and provider agreements reviewed by qualified legal counsel.</p>
              </div>
            </aside>
          </div>
        </div>
      </section>


      <section className={styles.section} aria-labelledby="terms-status-heading">
        <div className="container">
          <div className={styles.sectionHeader}>
            <p className="overline">2027 legal status</p>
            <h2 id="terms-status-heading">Draft only — not an approved production contract.</h2>
            <p>
              This operational notice was reviewed on 2 January 2027. It is not yet a complete, counsel-approved agreement. The contracting entity and registered address, governing law and dispute forum, consumer and business customer terms, fees and refunds, user-content permissions, intellectual-property allocation, suspension and termination rules, warranties, liability limits, indemnities, notices and order of precedence require verified business decisions and jurisdiction-specific legal review.
            </p>
            <p>
              No effective date is asserted by this draft. Do not treat it as a final contract or remove the draft warning until the approved version has been adopted, versioned and presented to users with an appropriate acceptance process.
            </p>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="responsible-use-heading">
        <div className="container">
          <div className={styles.sectionHeader}>
            <p className="overline">Responsible use</p>
            <h2 id="responsible-use-heading">The person using a result owns the decision.</h2>
          </div>
          <div className={styles.principleGrid}>
            {USE_PRINCIPLES.map(({ title, icon: Icon, copy }) => (
              <article key={title} className={styles.principleCard}>
                <Icon size={26} weight="duotone" aria-hidden="true" className={styles.cardIcon} />
                <h3>{title}</h3>
                <p>{copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="availability-heading">
        <div className="container">
          <div className={styles.availabilityLayout}>
            <div>
              <p className="overline">Current feature boundaries</p>
              <h2 id="availability-heading">No hidden promise of execution or payment.</h2>
              <p className={styles.availabilityLead}>
                Features are available only when their required configuration and providers are present. If SkillOS Labs cannot retrieve supporting evidence, it should return an unavailable state rather than manufacture an answer.
              </p>
            </div>
            <div className={styles.statusList}>
              <article>
                <span className={styles.statusMarker} aria-hidden="true" />
                <div>
                  <h3>Workflow drafts</h3>
                  <p>Saving a workflow does not make it externally active. Execution requires a separately configured and verified worker environment, including its credentials and approvals.</p>
                </div>
              </article>
              <article>
                <span className={styles.statusMarker} aria-hidden="true" />
                <div>
                  <h3>Billing</h3>
                  <p>Checkout and subscription changes remain unavailable unless an operator explicitly enables billing and completes its payment-provider configuration.</p>
                </div>
              </article>
              <article>
                <span className={styles.statusMarker} aria-hidden="true" />
                <div>
                  <h3>External providers</h3>
                  <p>Research, transcription, sign-in, and connectors depend on their configured providers. Their availability and their own terms and privacy practices also apply.</p>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="license-heading">
        <div className="container">
          <div className={styles.licensePanel}>
            <BookOpenText size={28} weight="duotone" aria-hidden="true" />
            <div>
              <p className="overline">Open-source material</p>
              <h2 id="license-heading">License terms travel with the material.</h2>
              <p>The repository scope notice identifies Apache 2.0 for the standard, registry, runtime, CLI, and DCS. The platform license parameters are marked as a draft pending legal approval; do not treat them as approved terms. Check the license notice on the specific material you use and get qualified legal advice before relying on licensing terms.</p>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="related-heading">
        <div className="container">
          <div className={styles.related}>
            <div>
              <p className="overline">Related operational pages</p>
              <h2 id="related-heading">See how the platform handles data and accountability.</h2>
            </div>
            <div className={styles.relatedLinks}>
              <Link href="/privacy" className="btn btn--secondary">Read the privacy notice <ArrowRight size={16} weight="bold" aria-hidden="true" /></Link>
              <Link href="/governance" className="btn btn--secondary">View governance records <ArrowRight size={16} weight="bold" aria-hidden="true" /></Link>
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}

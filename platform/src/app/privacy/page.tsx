import type { Metadata } from "next";
import Link from "next/link";
import { Database, Key, Microphone, Scales, ShieldCheck, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import styles from "./Privacy.module.css";

export const metadata: Metadata = {
  title: "Privacy — SkillOS Labs Inc",
  description: "The current data-handling behavior of the SkillOS Labs Inc platform.",
};

const DATA_FLOWS = [
  {
    title: "Account and access data",
    icon: ShieldCheck,
    copy: "GitHub or Google sign-in creates an account record with the identity data returned by that provider, such as name, email address, avatar, and provider account identifier. Account role and plan data are stored to enforce access controls.",
  },
  {
    title: "Answer Studio research",
    icon: Database,
    copy: "Answer Studio requires sign-in and sends each submitted question to Tavily to retrieve excerpts. SkillOS Labs Inc then attempts to store the question, retrieved excerpt summaries, source links, and limitations in answer history; the interface reports when that history save fails. New answer records do not store a confidence score. Historical heuristic scores remain in a legacy database column and are not displayed or used. Tavily handles submitted queries under its own terms and privacy practices.",
  },
  {
    title: "Skill Studio recordings",
    icon: Microphone,
    copy: "Guided chat responses are stored in a Skill Recording once you send them. Audio and video chosen for transcription are forwarded to the configured transcription provider and are not written to the SkillOS Labs Inc database or filesystem. The resulting text appears for your review before you send it into the recording transcript.",
  },
  {
    title: "API keys and connectors",
    icon: Key,
    copy: "API-key plaintext is shown once and is not stored; SkillOS Labs Inc stores a SHA-256 hash and a display prefix. Connector credentials are encrypted with server-side AES-256-GCM before storage and are not returned by connector APIs. Revoking a connector or key disables it but does not currently provide a general account-data deletion workflow.",
  },
];

export default function PrivacyPage() {
  return (
    <article className="page-body">
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.heroLayout}>
            <div>
              <div className={styles.draftBadge}>
                <span className={styles.draftDot} aria-hidden="true" />
                Draft Data Disclosure · Pre-Production
              </div>
              <p className="overline">SkillOS Labs Inc / Data handling</p>
              <h1 className={styles.title}>Privacy is a product boundary.</h1>
              <p className={styles.lede}>
                This notice describes what the current application stores, sends to configured providers, and does not yet support. It is an operational account of the platform—not a substitute for a production legal review.
              </p>
            </div>
            <aside className={styles.notice} aria-label="Privacy draft review notice">
              <Scales size={28} weight="duotone" aria-hidden="true" />
              <div>
                <p className={styles.noticeLabel}>Draft Notice — Legal Review Required</p>
                <p>This disclosure details current technical data flows and persistence limits. Prior to production launch with customer data, ensure formal privacy policies, DPA agreements, and regulatory compliance notices (GDPR/CCPA) are executed with qualified legal counsel.</p>
              </div>
            </aside>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="data-handling-heading">
        <div className="container">
          <div className={styles.sectionHeader}>
            <p className="overline">Current behavior</p>
            <h2 id="data-handling-heading">Data by feature</h2>
          </div>
          <div className={styles.flowGrid}>
            {DATA_FLOWS.map(({ title, icon: Icon, copy }) => (
              <article key={title} className={styles.flowCard}>
                <Icon size={25} weight="duotone" aria-hidden="true" className={styles.flowIcon} />
                <h3>{title}</h3>
                <p>{copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="control-heading">
        <div className="container">
          <div className={styles.controlLayout}>
            <div>
              <p className="overline">Your available controls</p>
              <h2 id="control-heading">What you can manage today</h2>
              <p>
                You can revoke API keys and configured connector credentials from your dashboard. Workflow drafts are inactive by default and do not send data to external services until a separately configured execution environment is enabled.
              </p>
              <div className={styles.actions}>
                <Link href="/dashboard/api-keys" className="btn btn--secondary">Manage API keys</Link>
                <Link href="/dashboard/connectors" className="btn btn--secondary">Manage connectors</Link>
              </div>
            </div>
            <aside className={styles.warning}>
              <WarningCircle size={24} weight="duotone" aria-hidden="true" />
              <div>
                <h3>Controls not built yet</h3>
                <p>Self-service account export is available from Dashboard → Settings. The export excludes API-key hashes, provider tokens, encrypted connector credentials, private signing keys, and internal administrator audit records. Account deletion, answer-history deletion, recording deletion, and configurable retention are not available in this build; do not rely on this platform for a workflow that requires those controls until they are implemented and verified.</p>
              </div>
            </aside>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="safe-use-heading">
        <div className="container">
          <div className={styles.safeUse}>
            <p className="overline">Data minimisation</p>
            <h2 id="safe-use-heading">Keep sensitive data out of prompts and recordings.</h2>
            <p>Do not submit credentials, private keys, medical records, legal case files, payment-card data, or confidential third-party material unless you have a lawful basis, the relevant provider agreement, and an approved retention process.</p>
          </div>
        </div>
      </section>
    </article>
  );
}

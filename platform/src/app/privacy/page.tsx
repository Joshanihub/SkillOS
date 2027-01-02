import type { Metadata } from "next";
import Link from "next/link";
import { ChartBar, Cookie, Database, Key, Microphone, Scales, ShieldCheck, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { CookieSettingsTrigger } from "@/components/CookieSettingsTrigger";
import styles from "./Privacy.module.css";

export const metadata: Metadata = {
  title: "Privacy — SkillOS Labs",
  description: "The current data-handling behavior and cookie inventory of the SkillOS Labs platform.",
};

const DATA_FLOWS = [
  {
    title: "Account and access data",
    icon: ShieldCheck,
    copy: "GitHub or Google sign-in creates an account record with the identity data returned by that provider, such as name, email address, avatar, and provider account identifier. Account role and plan data are stored to enforce access controls.",
  },
  {
    title: "Analytics and campaign attribution",
    icon: ChartBar,
    copy: "When you grant analytics consent, SkillOS records first-touch campaign/referral attribution in the skillos_attr cookie for 60 days and may associate that attribution with your account at sign-up. Server-side funnel events cover account creation, first API key, and first MCP activation. Browser and server analytics require a current affirmative analytics-consent record and are suppressed when DNT or Global Privacy Control is enabled. PostHog receives a pseudonymous internal account identifier and event metadata; that identifier is not anonymous data. The client defaults to the PostHog US ingest host unless the deployment configures another host. Confirm the active project region and retention settings in the provider register before production use.",
  },
  {
    title: "AI model processing",
    icon: Database,
    copy: "AI features send the prompt, selected skill instructions, relevant context and generated output needed for the request to the provider selected in settings or configured by the platform. Supported model adapters include Anthropic, Google Gemini, OpenAI, Mistral and OpenRouter. A resilient fallback route may send a request to another configured provider. Users may connect their own provider credentials. Model requests can be processed outside Kenya; the actual destination, provider role, retention, human-review and model-training settings depend on the provider, account and contract and must be confirmed before production claims are made. Do not submit sensitive personal data unless you are authorised and the required safeguards are in place.",
  },
  {
    title: "Answer Studio research",
    icon: Database,
    copy: "Answer Studio requires sign-in and sends each submitted question to Tavily to retrieve excerpts. SkillOS Labs then attempts to store the question, retrieved excerpt summaries, source links, and limitations in answer history; the interface reports when that history save fails. New answer records do not store a confidence score. Historical heuristic scores remain in a legacy database column and are not displayed or used. Tavily handles submitted queries under its own terms and privacy practices.",
  },
  {
    title: "Skill Studio recordings",
    icon: Microphone,
    copy: "Guided chat responses are stored in a Skill Recording once you send them. The transcription endpoint accepts user-selected audio or video up to 10 MB and forwards it to OpenAI\u2019s gpt-4o-mini-transcribe API. The reviewed route does not write the media file to the SkillOS Labs database or filesystem; the returned text is shown for review before it is added to a recording transcript. OpenAI\u2019s provider-side retention, processing region and contractual settings must be verified separately.",
  },
  {
    title: "API keys and connectors",
    icon: Key,
    copy: "API-key plaintext is shown once and is not stored; SkillOS Labs stores a SHA-256 hash and a display prefix. Connector credentials are encrypted with server-side AES-256-GCM before storage and are not returned by connector APIs. Revoking a connector or key disables it but does not currently provide a general account-data deletion workflow.",
  },
  {
    title: "Platform data storage",
    icon: Database,
    copy: "The hosted application stores account, settings, workflow, answer-history, recording/transcript, connector metadata, AI usage, support, billing and audit records in its PostgreSQL database. The production database host, region, backups and support-access locations are deployment-configured and are not established by this source review; repository material references Neon, but the active production arrangement must be confirmed.",
  },
  {
    title: "Billing and transactional messages",
    icon: Key,
    copy: "Billing flows integrate with Stripe and Paystack and may disclose the account, subscription, transaction, invoice and payment-status details needed to complete or support a payment. Transactional email is sent through Resend and may be queued through Inngest when configured. Exact production activation, provider roles, processing countries, retention and contract settings must be verified against the live accounts.",
  },
];

const STORAGE_INVENTORY = [
  {
    name: "skillos_consent",
    type: "Cookie",
    category: "Necessary",
    purpose: "Stores visitor cookie and privacy preferences ({v, t, preferences, analytics})",
    duration: "6 months",
    timing: "First visit upon user choice",
  },
  {
    name: "authjs.session-token",
    type: "Cookie",
    category: "Necessary",
    purpose: "User authentication session token for authenticated dashboard & API routes",
    duration: "30 days",
    timing: "Only after sign-in",
  },
  {
    name: "authjs.csrf-token",
    type: "Cookie",
    category: "Necessary",
    purpose: "Cross-Site Request Forgery (CSRF) protection for authentication actions",
    duration: "Session",
    timing: "Only after sign-in / OAuth flow",
  },
  {
    name: "authjs.callback-url",
    type: "Cookie",
    category: "Necessary",
    purpose: "OAuth redirect target destination following sign-in",
    duration: "Session",
    timing: "During authentication redirect",
  },
  {
    name: "skillos-theme",
    type: "localStorage",
    category: "Preferences",
    purpose: "Stores UI color theme preference (dark or light mode)",
    duration: "Persistent",
    timing: "When theme is toggled (gated by consent)",
  },
  {
    name: "skillos-dismissed-tooltips",
    type: "localStorage",
    category: "Preferences",
    purpose: "Remembers dismissed onboarding hints to avoid repeated display",
    duration: "Persistent",
    timing: "When tooltip is dismissed (gated by consent)",
  },
  {
    name: "skillos-changelog-seen",
    type: "localStorage",
    category: "Preferences",
    purpose: "Records last acknowledged product changelog release ID",
    duration: "Persistent",
    timing: "When changelog banner is closed (gated by consent)",
  },
  {
    name: "skillos_service_status_dismissed_at",
    type: "sessionStorage",
    category: "Necessary",
    purpose: "Suppresses transient degraded service warning for the current browser tab",
    duration: "Tab session",
    timing: "When service warning is closed",
  },
  {
    name: "skillos_attr",
    type: "Cookie",
    category: "Analytics",
    purpose: "First-touch UTM campaign attribution (utm_source, utm_medium, utm_campaign, utm_content, utm_term, referrer host, landing path, timestamp). Written only after analytics consent; deleted when consent is withdrawn.",
    duration: "60 days",
    timing: "On arrival with UTM params (gated by analytics consent)",
  },
  {
    name: "ph_*",
    type: "Cookie / localStorage",
    category: "Analytics",
    purpose: "PostHog Cloud session and device identifier. PostHog is loaded only after analytics consent and on browser idle; autocapture, session recording, and form capture are disabled.",
    duration: "1 year (PostHog default)",
    timing: "Only after analytics consent, deferred to requestIdleCallback",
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
              <p className="overline">SkillOS Labs / Data handling · Last reviewed 2 January 2027</p>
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

      <section className={styles.section} aria-labelledby="cookies-storage-heading">
        <div className="container">
          <div className={styles.sectionHeader}>
            <p className="overline">Storage &amp; Tracking Disclosure</p>
            <h2 id="cookies-storage-heading">Cookies and Local Storage</h2>
            <p style={{ marginTop: "var(--space-3)", color: "var(--text-secondary)", lineHeight: 1.7 }}>
              The platform does not deploy third-party advertising cookies, cross-site trackers, or commercial telemetry beacons. Essential storage is restricted to session security. Analytics cookies (<code>skillos_attr</code>, <code>ph_*</code>) are written only after you actively grant analytics consent; they are deleted immediately if you withdraw consent.
            </p>
          </div>

          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Storage Identifier</th>
                  <th>Mechanism</th>
                  <th>Category</th>
                  <th>Purpose</th>
                  <th>Duration</th>
                  <th>Trigger</th>
                </tr>
              </thead>
              <tbody>
                {STORAGE_INVENTORY.map((item) => (
                  <tr key={item.name}>
                    <td><span className={styles.codePill}>{item.name}</span></td>
                    <td>{item.type}</td>
                    <td>
                      <span className={item.category === "Necessary" ? styles.badgeNecessary : item.category === "Analytics" ? styles.badgePreferences : styles.badgePreferences}>
                        {item.category}
                      </span>
                    </td>
                    <td>{item.purpose}</td>
                    <td>{item.duration}</td>
                    <td>{item.timing}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={styles.controlLayout} style={{ marginTop: "var(--space-8)" }}>
            <div>
              <p className="overline">Consent controls</p>
              <h3>Managing or withdrawing your choices</h3>
              <p>
                You can change or withdraw your consent at any time. When you select &quot;Essential only&quot; or withdraw consent, all optional preference keys are immediately purged from your browser storage and will not be recorded on subsequent interactions.
              </p>
              <div className={styles.actions}>
                <CookieSettingsTrigger label="Open Cookie Settings" className="btn btn--primary" />
              </div>
            </div>
            <aside className={styles.notice} style={{ background: "var(--surface-1)", borderColor: "var(--border-subtle)" }}>
              <Cookie size={26} weight="duotone" aria-hidden="true" style={{ color: "var(--accent)" }} />
              <div>
                <p className={styles.noticeLabel}>Regulatory Alignment</p>
                <p>
                  We aim to follow the data protection principles set out in Kenya&apos;s Data Protection Act (2019) and the European Union General Data Protection Regulation (GDPR), including data minimisation, purpose limitation, and affirmative consent for non-essential storage. We do not claim certified compliance; this document describes our verified technical architecture.
                </p>
              </div>
            </aside>
          </div>
        </div>
      </section>


      <section className={styles.section} aria-labelledby="rights-heading">
        <div className="container">
          <div className={styles.sectionHeader}>
            <p className="overline">Data subject rights</p>
            <h2 id="rights-heading">Access, correction, objection and privacy requests.</h2>
            <p>
              Rights depend on the law that applies to your location and the processing in question. Under Kenya&apos;s Data Protection Act, 2019, data subjects have rights to be informed, access personal data, object to processing, seek correction of false or misleading data, and seek deletion of false or misleading data. The Data Protection (General) Regulations, 2021 provide a seven-day period for responding to an access request. Other request types have their own requirements and lawful exceptions.
            </p>
            <p>
              An authenticated account-data export is available from Dashboard → Settings. The current export includes account profile data, linked identity-provider metadata, first-touch attribution, and product records while excluding OAuth tokens, API-key secrets, encrypted connector credentials and designated internal security records. Export does not mean that all data has been erased: full account deletion, answer-history deletion, recording deletion and configurable retention are not available in this build. A request requiring those actions must be reviewed and handled under the applicable law; do not assume revoking a key or connector deletes associated account data.
            </p>
            <p>
              The support address currently configured in the platform is <a href="mailto:support@founderskillos.xyz">support@founderskillos.xyz</a>. The mailbox, responsible privacy contact and request-handling workflow must be verified before this draft is treated as a final notice. A data subject in Kenya may also lodge a complaint with the <a href="https://www.odpc.go.ke/file-a-complaint/index.html" target="_blank" rel="noreferrer">Office of the Data Protection Commissioner</a>.
            </p>
            <p>
              Depending on territorial scope and statutory thresholds, additional requirements may apply under the EU/EEA GDPR and ePrivacy rules, UK GDPR and PECR as amended by the Data (Use and Access) Act 2025, or California privacy law. This notice does not claim that every regime applies to every user or that SkillOS has been certified as compliant.
            </p>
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

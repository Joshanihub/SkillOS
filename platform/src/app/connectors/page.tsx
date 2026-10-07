import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isConnectorEncryptionConfigured } from "@/lib/connector-crypto";
import { getLastViewedAt } from "@/lib/new-badge";
import { ConnectorGrid } from "./ConnectorGrid";
import { ConnectorsClientWrapper } from "./ConnectorsClientWrapper";
import { ArrowRight, PuzzlePiece, ShieldCheck, Lightning } from "@phosphor-icons/react/dist/ssr";
import { RevealSection } from "@/components/RevealSection";
import styles from "./Connectors.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Connectors — SkillOS Labs Inc",
  description: "Connect SkillOS Labs Inc skills to your tools. GitHub, Slack, Stripe, M-Pesa, Paystack, Flutterwave and more — global-first connectors.",
};

// Premium connectors logic
const PREMIUM_CONNECTORS = ["stripe", "salesforce", "jira", "sap"];

async function getConnectors() {
  try {
    const data = await prisma.connector.findMany({
      where: { status: { not: "deprecated" } },
      orderBy: [{ status: "asc" }, { category: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        category: true,
        authType: true,
        status: true,
        region: true,
        logoUrl: true,
      },
    });

    return {
      available: true, connectors: data.map((connector) => ({
        ...connector,
        isPremium: PREMIUM_CONNECTORS.includes(connector.slug),
      }))
    };
  } catch (error) {
    console.error("[connectors] Connector catalog is unavailable.", error);
    return { available: false, connectors: [] };
  }
}

export default async function ConnectorsPage() {
  const session = await auth();

  // Get last viewed timestamp for NEW badge logic
  let lastViewedAt: Date | null = null;
  if (session?.user?.id) {
    lastViewedAt = await getLastViewedAt(session.user.id, "connectors", prisma);
  }

  // Entitlement Check
  let userPlan = "free";
  if (session?.user?.id) {
    try {
      const subscription = await prisma.subscription.findUnique({
        where: { userId: session.user.id },
        select: { plan: true },
      });
      if (subscription?.plan) {
        userPlan = subscription.plan;
      }
    } catch (error) {
      console.error("[connectors] Subscription lookup is unavailable; using the free plan.", error);
    }
  }

  const connectorCatalog = await getConnectors();
  const credentialStorageAvailable = isConnectorEncryptionConfigured();
  const configurableCount = credentialStorageAvailable
    ? connectorCatalog.connectors.filter((connector) => connector.status === "active" && connector.authType !== "oauth2").length
    : 0;

  return (
    <div className="page-body">
      {/* ── HERO ─────────────────────────────────────────────────────────────── */}
      <section className={styles.heroSection}>
        <div className="container">
          <div className={styles.heroContent}>
            <div className={styles.heroEyebrow}>
              <Lightning size={12} weight="fill" />
              {connectorCatalog.available ? `${configurableCount} Credential Setup Paths` : "Connector Catalog Unavailable"}
            </div>

            <h1 className={styles.heroTitle}>
              Connect your tools.<br />
              <em>Automate reality.</em>
            </h1>

            <p className={styles.heroDesc}>
              Save encrypted credentials for supported API-key tools. OAuth providers and automated execution are shown as available only after their provider flow and worker have been configured.
            </p>

            <div className={styles.heroActions}>
              <Link href="/dashboard/workflows" className="btn btn--primary btn--lg">
                Build a Workflow
                <ArrowRight size={18} weight="bold" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── FEATURES ─────────────────────────────────────────────────────────── */}
      <section className={styles.featuresSection}>
        <div className="container">
          <RevealSection stagger>
            <div className={styles.featureGrid}>
              <div className={styles.featureCard}>
                <div className={styles.featureIcon}><PuzzlePiece size={24} weight="duotone" /></div>
                <h3 className={styles.featureTitle}>Plug & Play</h3>
                <p className={styles.featureDesc}>API-key credential storage is available now. OAuth actions remain unavailable until each provider flow is configured.</p>
              </div>
              <div className={styles.featureCard}>
                <div className={styles.featureIcon}><ShieldCheck size={24} weight="duotone" /></div>
                <h3 className={styles.featureTitle}>Enterprise Security</h3>
                <p className={styles.featureDesc}>Keys are encrypted at rest using AES-256-GCM. We never store raw credentials.</p>
              </div>
              <div className={styles.featureCard}>
                <div className={styles.featureIcon}><Lightning size={24} weight="duotone" /></div>
                <h3 className={styles.featureTitle}>Agentic Execution</h3>
                <p className={styles.featureDesc}>Automated actions require an approved workflow, a configured connector, and an active worker.</p>
              </div>
            </div>
          </RevealSection>
        </div>
      </section>

      {/* ── MARKETPLACE GRID ─────────────────────────────────────────────────── */}
      <section className="section">
        <div className="container">
          <RevealSection>
            <div className={styles.marketplaceHeader}>
              <span className="overline">Connector Marketplace</span>
              <h2 className={styles.marketplaceTitle}>
                Integration Library
              </h2>
            </div>
          </RevealSection>

          <ConnectorsClientWrapper lastViewedAt={lastViewedAt?.toISOString() ?? null}>
            <ConnectorGrid
              connectors={connectorCatalog.connectors}
              userPlan={userPlan}
              catalogAvailable={connectorCatalog.available}
              credentialStorageAvailable={credentialStorageAvailable}
              lastViewedAt={lastViewedAt}
            />
          </ConnectorsClientWrapper>
        </div>
      </section>
    </div>
  );
}

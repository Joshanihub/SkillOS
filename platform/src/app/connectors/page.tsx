import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { ConnectorGrid } from "./ConnectorGrid";
import { ArrowRight, PuzzlePiece, ShieldCheck, Lightning } from "@phosphor-icons/react/dist/ssr";
import { RevealSection } from "@/components/RevealSection";
import styles from "./Connectors.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Connectors — SkillOS",
  description: "Connect SkillOS skills to your tools. GitHub, Slack, Stripe, M-Pesa, Paystack, Flutterwave and more — global-first connectors.",
};

// Premium connectors logic
const PREMIUM_CONNECTORS = ["stripe", "salesforce", "jira", "sap"];

// Seed connectors if DB is empty
const SEED_CONNECTORS = [
  { name: "GitHub",        slug: "github",       category: "Developer Tools", authType: "oauth2",            status: "active",      region: "global", icon: "🐙", description: "Access repos, issues, PRs and CI workflows from any skill." },
  { name: "Slack",         slug: "slack",        category: "Communication",   authType: "oauth2",            status: "active",      region: "global", icon: "💬", description: "Post messages, read channels, trigger workflows from skills." },
  { name: "Notion",        slug: "notion",       category: "Productivity",    authType: "oauth2",            status: "active",      region: "global", icon: "📝", description: "Read and write Notion pages and databases." },
  { name: "Linear",        slug: "linear",       category: "Developer Tools", authType: "api_key",           status: "active",      region: "global", icon: "📐", description: "Create and manage issues, projects, and cycles." },
  { name: "Jira",          slug: "jira",         category: "Developer Tools", authType: "oauth2",            status: "active",      region: "global", icon: "🔵", description: "Query and update Jira issues and sprints." },
  { name: "Stripe",        slug: "stripe",       category: "Finance",         authType: "api_key",           status: "active",      region: "global", icon: "💳", description: "Access payments, customers, and subscription data." },
  { name: "Supabase",      slug: "supabase",     category: "Data",            authType: "api_key",           status: "active",      region: "global", icon: "🦸", description: "Query your Supabase database and storage directly." },
  { name: "PostgreSQL",    slug: "postgresql",   category: "Data",            authType: "connection_string", status: "active",      region: "global", icon: "🐘", description: "Direct SQL access to any PostgreSQL database." },
  { name: "Google Drive",  slug: "google-drive", category: "Productivity",    authType: "oauth2",            status: "active",      region: "global", icon: "📂", description: "Read, write, and organise Google Drive files." },
  { name: "Airtable",      slug: "airtable",     category: "Data",            authType: "api_key",           status: "active",      region: "global", icon: "📊", description: "Access Airtable bases as structured data sources." },
  { name: "Twilio",        slug: "twilio",       category: "Communication",   authType: "api_key",           status: "active",      region: "global", icon: "📱", description: "Send SMS, WhatsApp, and voice messages globally." },
  { name: "SendGrid",      slug: "sendgrid",     category: "Communication",   authType: "api_key",           status: "active",      region: "global", icon: "📧", description: "Send transactional and marketing emails at scale." },
  { name: "M-Pesa",        slug: "mpesa",        category: "Finance",         authType: "api_key",           status: "active",      region: "africa", icon: "🇰🇪", description: "Safaricom Daraja API — STK Push, B2C, C2B payments." },
  { name: "Paystack",      slug: "paystack",     category: "Finance",         authType: "api_key",           status: "active",      region: "africa", icon: "🟢", description: "Accept payments from customers across Africa." },
  { name: "Flutterwave",   slug: "flutterwave",  category: "Finance",         authType: "api_key",           status: "active",      region: "africa", icon: "🦋", description: "Pan-African payments — 30+ currencies, 6 countries." },
  { name: "Resend",        slug: "resend",       category: "Communication",   authType: "api_key",           status: "active",      region: "global", icon: "✉️", description: "Modern transactional email API built for developers." },
  { name: "PlanetScale",   slug: "planetscale",  category: "Data",            authType: "connection_string", status: "coming_soon", region: "global", icon: "🌍", description: "Serverless MySQL with branching and zero-downtime schema changes." },
  { name: "Neon",          slug: "neon",         category: "Data",            authType: "connection_string", status: "coming_soon", region: "global", icon: "⚡", description: "Serverless Postgres with branching and auto-suspend." },
] as const;

async function getConnectors() {
  const count = await prisma.connector.count();
  if (count === 0) {
    for (const c of SEED_CONNECTORS) {
      await prisma.connector.upsert({
        where:  { slug: c.slug },
        create: { name: c.name, slug: c.slug, description: c.description, category: c.category, authType: c.authType, status: c.status, region: c.region, logoUrl: c.icon },
        update: { name: c.name, description: c.description, status: c.status },
      });
    }
  }

  const data = await prisma.connector.findMany({
    where:   { status: { not: "deprecated" } },
    orderBy: [{ status: "asc" }, { category: "asc" }, { name: "asc" }],
    select: {
      id:          true,
      name:        true,
      slug:        true,
      description: true,
      category:    true,
      status:      true,
      region:      true,
      logoUrl:     true,
    },
  });

  return data.map(c => ({
    ...c,
    isPremium: PREMIUM_CONNECTORS.includes(c.slug)
  }));
}

export default async function ConnectorsPage() {
  const session = await auth();
  
  // Entitlement Check
  let userPlan = "free";
  if (session?.user?.id) {
    const sub = await prisma.subscription.findUnique({
      where: { userId: session.user.id },
      select: { plan: true }
    });
    if (sub?.plan) {
      userPlan = sub.plan;
    }
  }

  const connectors = await getConnectors();
  const activeCount = connectors.filter(c => c.status === "active").length;

  return (
    <main className="page-body">
      {/* ── HERO ─────────────────────────────────────────────────────────────── */}
      <section className={styles.heroSection}>
        <div className="container">
          <div className={styles.heroContent}>
            <div className={styles.heroEyebrow}>
              <Lightning size={12} weight="fill" />
              {activeCount} Active Connectors
            </div>
            
            <h1 className={styles.heroTitle}>
              Connect your tools.<br />
              <em>Automate reality.</em>
            </h1>
            
            <p className={styles.heroDesc}>
              Give your AI skills access to the systems you use every day. 
              Once linked, the <strong>Agentic Orchestrator</strong> can read from and write to your real data—no copy-paste required.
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
                <p className={styles.featureDesc}>Connect via OAuth or API keys. Skills automatically negotiate data formats.</p>
              </div>
              <div className={styles.featureCard}>
                <div className={styles.featureIcon}><ShieldCheck size={24} weight="duotone" /></div>
                <h3 className={styles.featureTitle}>Enterprise Security</h3>
                <p className={styles.featureDesc}>Keys are encrypted at rest using AES-256-GCM. We never store raw credentials.</p>
              </div>
              <div className={styles.featureCard}>
                <div className={styles.featureIcon}><Lightning size={24} weight="duotone" /></div>
                <h3 className={styles.featureTitle}>Agentic Execution</h3>
                <p className={styles.featureDesc}>The Tier 4 Orchestrator can trigger actions across multiple connectors in sequence.</p>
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

          <ConnectorGrid connectors={connectors} userPlan={userPlan} />
        </div>
      </section>
    </main>
  );
}

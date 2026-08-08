import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "Connectors — SkillOS",
  description: "Connect SkillOS skills to your tools. GitHub, Slack, Stripe, M-Pesa, Paystack, Flutterwave and more — global-first connectors.",
};

// Seed connectors if DB is empty — no separate migration needed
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
  { name: "M-Pesa (Daraja)", slug: "mpesa",      category: "Finance",         authType: "api_key",           status: "active",      region: "africa", icon: "🇰🇪", description: "Safaricom Daraja API — STK Push, B2C, C2B payments." },
  { name: "Paystack",      slug: "paystack",     category: "Finance",         authType: "api_key",           status: "active",      region: "africa", icon: "🟢", description: "Accept payments from customers across Africa." },
  { name: "Flutterwave",   slug: "flutterwave",  category: "Finance",         authType: "api_key",           status: "active",      region: "africa", icon: "🦋", description: "Pan-African payments — 30+ currencies, 6 countries." },
  { name: "Resend",        slug: "resend",       category: "Communication",   authType: "api_key",           status: "active",      region: "global", icon: "✉️", description: "Modern transactional email API built for developers." },
  { name: "PlanetScale",   slug: "planetscale",  category: "Data",            authType: "connection_string", status: "coming_soon", region: "global", icon: "🌍", description: "Serverless MySQL with branching and zero-downtime schema changes." },
  { name: "Neon",          slug: "neon",         category: "Data",            authType: "connection_string", status: "coming_soon", region: "global", icon: "⚡", description: "Serverless Postgres with branching and auto-suspend." },
] as const;

type AuthTypeLabel = "OAuth2" | "API Key" | "Connection String" | "Webhook";
const AUTH_LABELS: Record<string, AuthTypeLabel> = {
  oauth2:            "OAuth2",
  api_key:           "API Key",
  connection_string: "Connection String",
  webhook:           "Webhook",
};

const CATEGORIES = ["All", "Developer Tools", "Communication", "Productivity", "Finance", "Data"] as const;

async function getConnectors() {
  // Seed on first visit if table is empty (SQLite doesn't support skipDuplicates — use upsert)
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

  return prisma.connector.findMany({
    where:   { status: { not: "deprecated" } },
    orderBy: [{ status: "asc" }, { category: "asc" }, { name: "asc" }],
    select: {
      id:          true,
      name:        true,
      slug:        true,
      description: true,
      category:    true,
      authType:    true,
      status:      true,
      region:      true,
      logoUrl:     true,  // stores emoji icon for now
    },
  });
}

export default async function ConnectorsPage() {
  const connectors = await getConnectors();

  const active       = connectors.filter(c => c.status === "active");
  const comingSoon   = connectors.filter(c => c.status === "coming_soon");
  const africaFirst  = connectors.filter(c => c.region === "africa" && c.status === "active");

  return (
    <div style={{ paddingTop: 64 }}>
      {/* Hero */}
      <div style={{ background: "var(--surface-1)", borderBottom: "1px solid var(--surface-2)", padding: "var(--space-16) 0 var(--space-12)" }}>
        <div className="container" style={{ textAlign: "center" }}>
          <div style={{ display: "inline-block", background: "var(--accent)18", border: "1px solid var(--accent)30", borderRadius: "var(--radius-xl)", padding: "var(--space-2) var(--space-4)", fontSize: "var(--text-xs)", fontWeight: 700, color: "var(--accent)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: "var(--space-5)" }}>
            {active.length} Active Connectors
          </div>
          <h1 style={{ marginBottom: "var(--space-5)" }}>Connectors</h1>
          <p style={{ maxWidth: "54ch", marginInline: "auto", fontSize: "var(--text-lg)", marginBottom: "var(--space-8)" }}>
            Connect your tools to SkillOS skills. Once linked, any activated skill can read from
            and write to your real data — no copy-paste required.
          </p>
          <Link href="/dashboard/api-keys" className="btn btn--primary" id="connectors-get-key-btn">
            Get API Key to connect →
          </Link>
        </div>
      </div>

      <div className="container" style={{ paddingBlock: "var(--space-12)" }}>
        {/* African connectors callout */}
        {africaFirst.length > 0 && (
          <div className="card" style={{ marginBottom: "var(--space-10)", background: "linear-gradient(135deg, #1a2a1a, var(--surface-1))", border: "1px solid #2d5a2d", display: "flex", alignItems: "center", gap: "var(--space-6)", flexWrap: "wrap" }}>
            <div style={{ fontSize: "2.5rem", flexShrink: 0 }}>🌍</div>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontWeight: 700, fontSize: "var(--text-base)", marginBottom: "var(--space-2)", color: "var(--text-primary)" }}>
                African payment connectors — first class, not afterthoughts
              </div>
              <p style={{ margin: 0, fontSize: "var(--text-sm)" }}>
                {africaFirst.map(c => c.name).join(", ")} are fully supported at launch.
                Financial skills work natively with M-Pesa STK Push, Paystack, and Flutterwave — covering 30+ currencies across 6 countries.
              </p>
            </div>
            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", flexShrink: 0 }}>
              {africaFirst.map(c => (
                <Link key={c.slug} href={`/connectors/${c.slug}`} className="btn btn--secondary btn--sm" id={`africa-connector-${c.slug}`}>
                  {c.logoUrl} {c.name}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Category filter */}
        <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", marginBottom: "var(--space-8)" }}>
          {CATEGORIES.map(cat => (
            <Link
              key={cat}
              href={cat === "All" ? "/connectors" : `/connectors?category=${encodeURIComponent(cat)}`}
              className="btn btn--secondary btn--sm"
              id={`filter-${cat.toLowerCase().replace(/\s+/g, "-")}`}
            >
              {cat}
            </Link>
          ))}
        </div>

        {/* Active connectors grid */}
        <h2 style={{ fontSize: "var(--text-xl)", marginBottom: "var(--space-6)" }}>
          Active Connectors
          <span style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)", fontWeight: 400, marginLeft: "var(--space-3)" }}>{active.length} available</span>
        </h2>
        <div className="grid--skills" style={{ marginBottom: "var(--space-12)" }}>
          {active.map(connector => (
            <Link
              key={connector.slug}
              href={`/connectors/${connector.slug}`}
              className="card"
              id={`connector-${connector.slug}`}
              style={{ textDecoration: "none", display: "flex", flexDirection: "column" }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-4)", marginBottom: "var(--space-4)" }}>
                <div style={{ fontSize: "2rem", flexShrink: 0, lineHeight: 1 }}>{connector.logoUrl}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: "var(--text-base)", marginBottom: "var(--space-2)" }}>{connector.name}</div>
                  <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                    <span className="badge badge--free">{connector.category}</span>
                    <span className="badge badge--free">{AUTH_LABELS[connector.authType] ?? connector.authType}</span>
                    {connector.region === "africa" && <span className="badge badge--success">Africa 🌍</span>}
                  </div>
                </div>
              </div>
              <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.6, flex: 1, margin: 0 }}>
                {connector.description}
              </p>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "var(--space-4)", paddingTop: "var(--space-4)", borderTop: "1px solid var(--surface-2)" }}>
                <span style={{ color: "var(--success)", fontWeight: 600, fontSize: "var(--text-xs)" }}>● Active</span>
                <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>Connect →</span>
              </div>
            </Link>
          ))}
        </div>

        {/* Coming soon */}
        {comingSoon.length > 0 && (
          <>
            <h2 style={{ fontSize: "var(--text-xl)", marginBottom: "var(--space-6)" }}>
              Coming Soon
              <span style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)", fontWeight: 400, marginLeft: "var(--space-3)" }}>{comingSoon.length} in progress</span>
            </h2>
            <div className="grid--skills">
              {comingSoon.map(connector => (
                <div
                  key={connector.slug}
                  className="card"
                  id={`connector-soon-${connector.slug}`}
                  style={{ opacity: 0.6, cursor: "default" }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-4)", marginBottom: "var(--space-4)" }}>
                    <div style={{ fontSize: "2rem", flexShrink: 0, lineHeight: 1 }}>{connector.logoUrl}</div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: "var(--text-base)", marginBottom: "var(--space-2)" }}>{connector.name}</div>
                      <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                        <span className="badge badge--free">{connector.category}</span>
                        <span className="badge" style={{ background: "var(--warning)18", color: "var(--warning)", borderColor: "var(--warning)30" }}>Coming soon</span>
                      </div>
                    </div>
                  </div>
                  <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.6, margin: 0 }}>
                    {connector.description}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Request a connector CTA */}
        <div className="card" style={{ marginTop: "var(--space-12)", textAlign: "center", padding: "var(--space-12)", background: "var(--surface-0)" }}>
          <div style={{ fontSize: "2rem", marginBottom: "var(--space-4)" }}>🔌</div>
          <h2 style={{ fontSize: "var(--text-xl)", marginBottom: "var(--space-3)" }}>Need a different connector?</h2>
          <p style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-6)", maxWidth: "48ch", marginInline: "auto" }}>
            SkillOS is open-source. Request a connector on GitHub or submit a PR — community contributions are welcome.
          </p>
          <div style={{ display: "flex", gap: "var(--space-3)", justifyContent: "center", flexWrap: "wrap" }}>
            <a href="https://github.com/joshuamwangangi/skillos/issues/new?template=new_skill_proposal.yml" target="_blank" rel="noopener noreferrer" className="btn btn--primary" id="request-connector-btn">
              Request on GitHub →
            </a>
            <Link href="/docs" className="btn btn--secondary" id="connectors-docs-btn">
              Connector docs
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

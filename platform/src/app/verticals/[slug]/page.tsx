import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllSkills } from "@/lib/skill-reader";
import { matchesSkillVertical } from "@/lib/vertical-taxonomy";
import { prisma } from "@/lib/prisma";
import { ArrowRight, Bank, Briefcase, CreditCard, Factory, FirstAid, Flask, Gear, GraduationCap, LockKey, Megaphone, Package, Scales, ShoppingCart, Sun, Wrench } from "@phosphor-icons/react/dist/ssr";

export const dynamic = "force-dynamic";

const VERTICAL_META = {
  "software-engineering": {
    label: "Software Engineering", icon: Gear,
    connectorSlugs: ["github", "linear", "jira", "supabase", "postgresql"],
  },
  "healthcare": {
    label: "Healthcare", icon: FirstAid,
    connectorSlugs: ["epic-fhir", "aws-healthlake"],
  },
  "fintech": {
    label: "Fintech", icon: CreditCard,
    connectorSlugs: ["stripe", "mpesa", "paystack", "flutterwave"],
  },
  "legal": {
    label: "Legal", icon: Scales,
    connectorSlugs: [],
  },
  "cybersecurity": {
    label: "Cybersecurity", icon: LockKey,
    connectorSlugs: ["snyk", "owasp-zap"],
  },
  "education": {
    label: "Education", icon: GraduationCap,
    connectorSlugs: [],
  },
  "government": {
    label: "Government", icon: Bank,
    connectorSlugs: [],
  },
  "research": {
    label: "Research & Science", icon: Flask,
    connectorSlugs: [],
  },
  "media": {
    label: "Media & Marketing", icon: Megaphone,
    connectorSlugs: [],
  },
  "manufacturing": {
    label: "Manufacturing", icon: Factory,
    connectorSlugs: [],
  },
  agriculture: { label: "Agriculture", icon: Sun, connectorSlugs: [] },
  logistics: { label: "Logistics & Trade", icon: Package, connectorSlugs: [] },
  energy: { label: "Energy", icon: Briefcase, connectorSlugs: [] },
  retail: { label: "Retail & Commerce", icon: ShoppingCart, connectorSlugs: ["stripe", "mpesa", "paystack"] },
  "real-estate": { label: "Real Estate", icon: Briefcase, connectorSlugs: [] },
} as const;

interface ConnectorCatalogEntry {
  slug: string;
  name: string;
  status: string;
}

async function getCatalogConnectors(connectorSlugs: readonly string[]): Promise<{ entries: ConnectorCatalogEntry[]; available: boolean }> {
  if (connectorSlugs.length === 0) return { entries: [], available: true };

  try {
    const entries = await prisma.connector.findMany({
      where: { slug: { in: [...connectorSlugs] }, status: { not: "deprecated" } },
      select: { slug: true, name: true, status: true },
      orderBy: { name: "asc" },
    });
    return { entries, available: true };
  } catch (error) {
    console.error("[verticals] Connector catalog lookup failed.", { errorType: error instanceof Error ? error.name : "unknown" });
    return { entries: [], available: false };
  }
}

export async function generateStaticParams() {
  return Object.keys(VERTICAL_META).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const meta = VERTICAL_META[slug as keyof typeof VERTICAL_META];
  if (!meta) return { title: "Not found" };
  return {
    title: `${meta.label} Skills — SkillOS Labs Inc`,
    description: `Browse SkillOS registry entries related to ${meta.label}. Check each skill's status and scope before use.`,
  };
}

export default async function VerticalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const meta = VERTICAL_META[slug as keyof typeof VERTICAL_META];
  if (!meta) notFound();

  const [allSkills, connectorCatalog] = await Promise.all([
    getAllSkills(),
    getCatalogConnectors(meta.connectorSlugs),
  ]);
  const displaySkills = allSkills.filter((skill) => matchesSkillVertical(skill, slug));
  const VerticalIcon = meta.icon;
  const verticalDescription = `Browse registry entries related to ${meta.label}. Their status, access level, scope, and review state vary; check each artifact before using it for consequential work.`;

  const TIER_LABELS: Record<number, string> = { 0: "Core", 1: "Domain", 2: "Specialist", 3: "Advanced", 4: "Enterprise" };

  return (
    <div className="container section" style={{ paddingTop: "var(--space-20)" }}>
      {/* Breadcrumb */}
      <div style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)", marginBottom: "var(--space-6)", display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
        <Link href="/skills" style={{ color: "var(--text-tertiary)" }}>Skills</Link>
        <span>›</span>
        <span style={{ color: "var(--text-secondary)" }}>{meta.label}</span>
      </div>

      {/* Header */}
      <div style={{ marginBottom: "var(--space-12)" }}>
        <div style={{ marginBottom: "var(--space-4)", lineHeight: 1, color: "var(--accent)" }}><VerticalIcon size={56} weight="duotone" aria-hidden="true" /></div>
        <h1 style={{ marginBottom: "var(--space-4)" }}>{meta.label}</h1>
        <p style={{ fontSize: "var(--text-lg)", maxWidth: "60ch", marginBottom: "var(--space-6)" }}>{verticalDescription}</p>
        <div style={{ display: "flex", gap: "var(--space-4)", flexWrap: "wrap" }}>
          <Link href="/studio" className="btn btn--primary" id={`vertical-${slug}-studio-cta`}>Record a {meta.label} skill</Link>
          <Link href="/skills" className="btn btn--secondary">Browse all skills</Link>
        </div>
      </div>

      {/* Skills from real registry */}
      <section style={{ marginBottom: "var(--space-12)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-6)" }}>
          <h2 style={{ fontSize: "var(--text-2xl)" }}>Matching Registry Entries</h2>
          <span style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)", fontWeight: 500 }}>
            {displaySkills.length} skill{displaySkills.length !== 1 ? "s" : ""}
          </span>
        </div>

        {displaySkills.length > 0 ? (
          <div className="grid--skills">
            {displaySkills.map((s) => (
              <Link
                key={s.skillName}
                href={`/skills/${s.skillName}`}
                className={`skill-card ${s.accessLevel !== "ordinary" ? "skill-card--premium" : "skill-card--ordinary"}`}
                id={`vertical-skill-${s.skillName}`}
              >
                <div className="skill-card__domain">{s.domain}</div>
                <div className="skill-card__title">{s.displayName}</div>
                <p className="skill-card__desc">{s.description}</p>
                <div className="skill-card__footer">
                  <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                    <span className={`badge badge--tier-${s.tier}`}>Tier {s.tier} · {TIER_LABELS[s.tier]}</span>
                    <span className="badge">{s.status}</span>
                    <span className={`badge badge--${s.accessLevel === "ordinary" ? "free" : s.accessLevel === "premium" ? "pro" : "enterprise"}`}>
                      {s.accessLevel === "ordinary" ? "Standard access" : s.accessLevel === "premium" ? "Premium access" : "Enterprise access"}
                    </span>
                  </div>
                  <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 600 }}>v{s.version}</span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="card" style={{ textAlign: "center", padding: "var(--space-16)" }}>
            <div style={{ marginBottom: "var(--space-4)", color: "var(--accent)" }}><Wrench size={32} weight="duotone" aria-hidden="true" /></div>
            <h3 style={{ marginBottom: "var(--space-3)" }}>No matching skills are currently in the registry</h3>
            <p style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-6)" }}>
              No current registry entries match this category&apos;s metadata. This page will reflect new entries when their domain, skill name, or vertical tags match.
            </p>
            <Link href="/studio" className="btn btn--primary">Record a skill <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        )}
      </section>

      {/* Connector catalog entries that exist in the configured catalog */}
      {connectorCatalog.available && connectorCatalog.entries.length > 0 && (
        <section>
          <h2 style={{ fontSize: "var(--text-2xl)", marginBottom: "var(--space-3)" }}>Related Connector Catalog Entries</h2>
          <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", marginBottom: "var(--space-6)" }}>Availability and credential setup are determined on the connector page.</p>
          <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
            {connectorCatalog.entries.map((connector) => (
              <Link key={connector.slug} href="/connectors" className="card" style={{ padding: "var(--space-3) var(--space-5)", fontSize: "var(--text-sm)", fontWeight: 600, textDecoration: "none" }}>
                {connector.name} <span style={{ color: "var(--text-tertiary)", fontWeight: 500 }}>· catalog status: {connector.status}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {connectorCatalog.available && connectorCatalog.entries.length === 0 && meta.connectorSlugs.length > 0 && (
        <p role="status" style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>
          No connectors from this category&apos;s mapping are currently present in the catalog.
        </p>
      )}
      {!connectorCatalog.available && meta.connectorSlugs.length > 0 && (
        <p role="status" style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>
          Connector catalog state could not be loaded. Refresh to try again.
        </p>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllSkills } from "@/lib/skill-reader";
import { prisma } from "@/lib/prisma";
import { ArrowRight, Bank, CreditCard, Factory, FirstAid, Flask, Gear, GraduationCap, LockKey, Megaphone, Scales, Wrench } from "@phosphor-icons/react/dist/ssr";

export const dynamic = "force-dynamic";

const VERTICAL_META = {
  "software-engineering": {
    label: "Software Engineering", icon: Gear,
    description: "Full-stack architecture, frontend, backend, DevOps, mobile, ML/AI and database skills — all SDS-validated and tier-structured.",
    connectorSlugs: ["github", "linear", "jira", "supabase", "postgresql"],
  },
  "healthcare": {
    label: "Healthcare", icon: FirstAid,
    description: "HIPAA compliance, HL7 FHIR integration, clinical documentation, and patient safety — premium skills requiring the Healthcare Pack.",
    connectorSlugs: ["epic-fhir", "aws-healthlake"],
  },
  "fintech": {
    label: "Fintech", icon: CreditCard,
    description: "Financial compliance, payment integration across Africa and globally, PCI-DSS review, and open banking specialists.",
    connectorSlugs: ["stripe", "mpesa", "paystack", "flutterwave"],
  },
  "legal": {
    label: "Legal", icon: Scales,
    description: "Contract review, legal research, document drafting, and compliance monitoring. Jurisdiction-aware and globally scoped.",
    connectorSlugs: [],
  },
  "cybersecurity": {
    label: "Cybersecurity", icon: LockKey,
    description: "Threat modelling, penetration testing guidance, vulnerability assessment, and OWASP/NIST-aligned security reviews.",
    connectorSlugs: ["snyk", "owasp-zap"],
  },
  "education": {
    label: "Education", icon: GraduationCap,
    description: "Curriculum design, learning assessment, adaptive instruction, and accessibility-first educational content creation.",
    connectorSlugs: [],
  },
  "government": {
    label: "Government", icon: Bank,
    description: "Policy analysis, regulatory impact assessment, public procurement, and open-data specialists.",
    connectorSlugs: [],
  },
  "research": {
    label: "Research & Science", icon: Flask,
    description: "Literature synthesis, study design, statistical analysis, peer review guidance, and knowledge mapping specialists.",
    connectorSlugs: [],
  },
  "media": {
    label: "Media & Marketing", icon: Megaphone,
    description: "SEO optimisation, content strategy, brand voice, social media, and campaign analytics specialists.",
    connectorSlugs: [],
  },
  "manufacturing": {
    label: "Manufacturing", icon: Factory,
    description: "Supply chain optimisation, quality control, ISO standards compliance, and production efficiency specialists.",
    connectorSlugs: [],
  },
} as const;

const VERTICAL_DOMAIN_KEYWORDS: Record<string, string[]> = {
  "software-engineering": ["software", "frontend", "backend", "devops", "database", "mobile", "javascript", "typescript", "systems", "architecture"],
  healthcare: ["healthcare", "clinical", "medical", "hipaa"],
  fintech: ["fintech", "financial", "finance", "payment"],
  legal: ["legal", "law", "contract"],
  cybersecurity: ["cybersecurity", "security"],
  education: ["education", "learning"],
  government: ["government", "public sector", "policy"],
  research: ["research", "science", "statistics"],
  media: ["media", "marketing", "content"],
  manufacturing: ["manufacturing", "supply chain", "production"],
};

async function getCatalogConnectors(connectorSlugs: readonly string[]) {
  if (connectorSlugs.length === 0) return [];

  try {
    return await prisma.connector.findMany({
      where: { slug: { in: [...connectorSlugs] }, status: { not: "deprecated" } },
      select: { slug: true, name: true, status: true },
      orderBy: { name: "asc" },
    });
  } catch (error) {
    console.error("[verticals] Connector catalog lookup failed.", error);
    return [];
  }
}

export async function generateStaticParams() {
  return Object.keys(VERTICAL_META).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const meta = VERTICAL_META[slug as keyof typeof VERTICAL_META];
  if (!meta) return { title: "Not found" };
  return { title: `${meta.label} Skills — SkillOS`, description: meta.description };
}

export default async function VerticalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const meta = VERTICAL_META[slug as keyof typeof VERTICAL_META];
  if (!meta) notFound();

  const [allSkills, catalogConnectors] = await Promise.all([
    getAllSkills(),
    getCatalogConnectors(meta.connectorSlugs),
  ]);
  const domainKeywords = VERTICAL_DOMAIN_KEYWORDS[slug] ?? [];
  const displaySkills = allSkills.filter((skill) =>
    skill.vertical === slug || domainKeywords.some((keyword) => skill.domain.toLowerCase().includes(keyword)),
  );
  const VerticalIcon = meta.icon;

  const TIER_LABELS: Record<number, string> = { 0: "Core", 1: "Domain", 2: "Specialist", 3: "Advanced", 4: "Enterprise" };

  return (
    <div className="container section" style={{ paddingTop: "calc(var(--space-20) + 64px)" }}>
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
        <p style={{ fontSize: "var(--text-lg)", maxWidth: "60ch", marginBottom: "var(--space-6)" }}>{meta.description}</p>
        <div style={{ display: "flex", gap: "var(--space-4)", flexWrap: "wrap" }}>
          <Link href="/studio" className="btn btn--primary" id={`vertical-${slug}-studio-cta`}>Record a {meta.label} skill</Link>
          <Link href="/skills" className="btn btn--secondary">Browse all skills</Link>
        </div>
      </div>

      {/* Skills from real registry */}
      <section style={{ marginBottom: "var(--space-12)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-6)" }}>
          <h2 style={{ fontSize: "var(--text-2xl)" }}>Available Skills</h2>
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
                    <span className={`badge badge--${s.accessLevel === "ordinary" ? "free" : s.accessLevel === "premium" ? "pro" : "enterprise"}`}>
                      {s.accessLevel === "ordinary" ? "Free" : s.accessLevel === "premium" ? "PRO" : "Enterprise"}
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
              This vertical will show canonical registry skills as soon as they are added with matching domain or vertical metadata.
            </p>
            <Link href="/studio" className="btn btn--primary">Record a skill <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        )}
      </section>

      {/* Connector catalog entries that exist in the configured catalog */}
      {catalogConnectors.length > 0 && (
        <section>
          <h2 style={{ fontSize: "var(--text-2xl)", marginBottom: "var(--space-3)" }}>Related Connector Catalog Entries</h2>
          <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", marginBottom: "var(--space-6)" }}>Availability and credential setup are determined on the connector page.</p>
          <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
            {catalogConnectors.map((connector) => (
              <Link key={connector.slug} href="/connectors" className="card" style={{ padding: "var(--space-3) var(--space-5)", fontSize: "var(--text-sm)", fontWeight: 600, textDecoration: "none" }}>
                {connector.name} <span style={{ color: "var(--text-tertiary)", fontWeight: 500 }}>· {connector.status === "active" ? "Catalogued" : "Coming soon"}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

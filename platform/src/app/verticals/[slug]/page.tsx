import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllSkills } from "@/lib/skill-reader";

export const dynamic = "force-dynamic";

const VERTICAL_META: Record<string, { label: string; icon: string; description: string; connectors: string[] }> = {
  "software-engineering": {
    label: "Software Engineering", icon: "⚙️",
    description: "Full-stack architecture, frontend, backend, DevOps, mobile, ML/AI and database skills — all SDS-validated and tier-structured.",
    connectors: ["GitHub", "Linear", "Jira", "Supabase", "PostgreSQL"],
  },
  "healthcare": {
    label: "Healthcare", icon: "🏥",
    description: "HIPAA compliance, HL7 FHIR integration, clinical documentation, and patient safety — premium skills requiring the Healthcare Pack.",
    connectors: ["Epic FHIR", "AWS HealthLake"],
  },
  "fintech": {
    label: "Fintech", icon: "💳",
    description: "Financial compliance, payment integration across Africa and globally, PCI-DSS review, and open banking specialists.",
    connectors: ["Stripe", "M-Pesa (Daraja)", "Paystack", "Flutterwave"],
  },
  "legal": {
    label: "Legal", icon: "⚖️",
    description: "Contract review, legal research, document drafting, and compliance monitoring. Jurisdiction-aware and globally scoped.",
    connectors: [],
  },
  "cybersecurity": {
    label: "Cybersecurity", icon: "🔐",
    description: "Threat modelling, penetration testing guidance, vulnerability assessment, and OWASP/NIST-aligned security reviews.",
    connectors: ["Snyk", "OWASP ZAP"],
  },
  "education": {
    label: "Education", icon: "🎓",
    description: "Curriculum design, learning assessment, adaptive instruction, and accessibility-first educational content creation.",
    connectors: [],
  },
  "government": {
    label: "Government", icon: "🏛️",
    description: "Policy analysis, regulatory impact assessment, public procurement, and open-data specialists.",
    connectors: [],
  },
  "research": {
    label: "Research & Science", icon: "🔬",
    description: "Literature synthesis, study design, statistical analysis, peer review guidance, and knowledge mapping specialists.",
    connectors: [],
  },
  "media": {
    label: "Media & Marketing", icon: "📣",
    description: "SEO optimisation, content strategy, brand voice, social media, and campaign analytics specialists.",
    connectors: [],
  },
  "manufacturing": {
    label: "Manufacturing", icon: "🏭",
    description: "Supply chain optimisation, quality control, ISO standards compliance, and production efficiency specialists.",
    connectors: [],
  },
};

// Domain → vertical slug mapping (for filtering real skills)
const DOMAIN_TO_VERTICAL: Record<string, string> = {
  "Software Engineering": "software-engineering",
  "Healthcare":           "healthcare",
  "Fintech":              "fintech",
  "Legal":                "legal",
  "Cybersecurity":        "cybersecurity",
  "Education":            "education",
  "Government":           "government",
  "Research":             "research",
  "Media":                "media",
  "Manufacturing":        "manufacturing",
};

export async function generateStaticParams() {
  return Object.keys(VERTICAL_META).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const meta = VERTICAL_META[slug];
  if (!meta) return { title: "Not found" };
  return { title: `${meta.label} Skills — SkillOS`, description: meta.description };
}

export default async function VerticalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const meta = VERTICAL_META[slug];
  if (!meta) notFound();

  // Real skills from registry, filtered by vertical domain
  const allSkills = await getAllSkills();
  const verticalSkills = allSkills.filter((s) => {
    if (DOMAIN_TO_VERTICAL[s.domain] === slug) return true;
    if (s.vertical === slug) return true;
    return false;
  });

  // Also include General skills on software-engineering vertical
  const displaySkills = slug === "software-engineering"
    ? allSkills.filter((s) => ["Software Engineering", "General"].includes(s.domain) || DOMAIN_TO_VERTICAL[s.domain] === slug)
    : verticalSkills;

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
        <div style={{ fontSize: "3.5rem", marginBottom: "var(--space-4)", lineHeight: 1 }}>{meta.icon}</div>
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
            <div style={{ fontSize: "2rem", marginBottom: "var(--space-4)" }}>🚧</div>
            <h3 style={{ marginBottom: "var(--space-3)" }}>Skills coming soon</h3>
            <p style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-6)" }}>
              We're building {meta.label} skills. Be the first — record your expertise.
            </p>
            <Link href="/studio" className="btn btn--primary">Record a skill →</Link>
          </div>
        )}
      </section>

      {/* Connectors */}
      {meta.connectors.length > 0 && (
        <section>
          <h2 style={{ fontSize: "var(--text-2xl)", marginBottom: "var(--space-6)" }}>Supported Connectors</h2>
          <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
            {meta.connectors.map((c) => (
              <div key={c} className="card" style={{ padding: "var(--space-3) var(--space-5)", fontSize: "var(--text-sm)", fontWeight: 600 }}>{c}</div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

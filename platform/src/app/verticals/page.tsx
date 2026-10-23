import type { Metadata } from "next";
import Link from "next/link";
import { getAllSkills } from "@/lib/skill-reader";
import { matchesSkillVertical } from "@/lib/vertical-taxonomy";
import {
  ArrowRight,
  Bank,
  Briefcase,
  CreditCard,
  Factory,
  FirstAid,
  Flask,
  Gear,
  GraduationCap,
  LockKey,
  MagnifyingGlass,
  Megaphone,
  Package,
  Scales,
  ShoppingCart,
  Sun,
} from "@phosphor-icons/react/dist/ssr";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Industry Verticals — SkillOS Labs Inc",
  description: "Browse SkillOS registry coverage across industry and professional domains.",
  openGraph: {
    title: "Industry Verticals — SkillOS Labs Inc",
    description: "Explore current registry entries by domain and inspect their status and scope.",
  },
};

const VERTICALS = [
  {
    slug: "software-engineering",
    label: "Software Engineering",
    icon: Gear,
    accentColor: "#6366f1",
  },
  {
    slug: "healthcare",
    label: "Healthcare",
    icon: FirstAid,
    accentColor: "#ef4444",
  },
  {
    slug: "fintech",
    label: "Fintech & Payments",
    icon: CreditCard,
    accentColor: "#22c55e",
  },
  {
    slug: "legal",
    label: "Legal",
    icon: Scales,
    accentColor: "#f59e0b",
  },
  {
    slug: "cybersecurity",
    label: "Cybersecurity",
    icon: LockKey,
    accentColor: "#8b5cf6",
  },
  {
    slug: "education",
    label: "Education",
    icon: GraduationCap,
    accentColor: "#0ea5e9",
  },
  {
    slug: "government",
    label: "Government & Public Sector",
    icon: Bank,
    accentColor: "#64748b",
  },
  {
    slug: "manufacturing",
    label: "Manufacturing",
    icon: Factory,
    accentColor: "#f97316",
  },
  {
    slug: "agriculture",
    label: "Agriculture",
    icon: Sun,
    accentColor: "#84cc16",
  },
  {
    slug: "logistics",
    label: "Logistics & Trade",
    icon: Package,
    accentColor: "#14b8a6",
  },
  {
    slug: "energy",
    label: "Energy",
    icon: Briefcase,
    accentColor: "#eab308",
  },
  {
    slug: "media",
    label: "Media & Creative",
    icon: Megaphone,
    accentColor: "#ec4899",
  },
  {
    slug: "retail",
    label: "Retail & Commerce",
    icon: ShoppingCart,
    accentColor: "#f43f5e",
  },
  {
    slug: "research",
    label: "Research & Science",
    icon: Flask,
    accentColor: "#06b6d4",
  },
  {
    slug: "real-estate",
    label: "Real Estate",
    icon: Briefcase,
    accentColor: "#a78bfa",
  },
] as const;

export default async function VerticalsPage() {
  const allSkills = await getAllSkills();
  const registryDomainCount = new Set(allSkills.map((skill) => skill.domain.trim()).filter(Boolean)).size;
  const stableSkillCount = allSkills.filter((skill) => skill.status === "stable").length;
  const coveredTierCount = new Set(allSkills.map((skill) => skill.tier)).size;

  return (
    <div className="page-body">
      {/* ── Hero ──────────────────────────────────────────────────────────────── */}
      <section
        style={{
          background:
            "linear-gradient(135deg, var(--surface-0) 0%, var(--surface-1) 100%)",
          borderBottom: "1px solid var(--surface-2)",
          padding: "var(--space-20) 0 var(--space-16)",
        }}
      >
        <div className="container" style={{ maxWidth: 760, textAlign: "center" }}>
          <p
            style={{
              fontSize: "var(--text-xs)",
              fontWeight: 700,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "var(--accent)",
              marginBottom: "var(--space-4)",
            }}
          >
            {allSkills.length.toLocaleString()} Registry Entries · {VERTICALS.length} Browse Categories
          </p>
          <h1
            style={{
              fontSize: "var(--text-4xl)",
              fontFamily: "var(--font-serif)",
              marginBottom: "var(--space-5)",
              lineHeight: 1.15,
            }}
          >
            Browse by domain.<br />
            <em style={{ color: "var(--accent)" }}>Inspect each skill&apos;s scope.</em>
          </h1>
          <p
            style={{
              fontSize: "var(--text-lg)",
              color: "var(--text-secondary)",
              marginBottom: "var(--space-8)",
              lineHeight: 1.6,
              maxWidth: 580,
              margin: "0 auto var(--space-8)",
            }}
          >
            These categories are matched from registry metadata. Skill scope, status, review level, and availability vary; a structured skill artifact does not certify facts, professional qualifications, or regulatory compliance.
          </p>
          <div style={{ display: "flex", gap: "var(--space-3)", justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/marketplace" className="btn btn--primary btn--lg">
              Browse All Skills <ArrowRight size={16} weight="bold" />
            </Link>
            <Link href="/skills" className="btn btn--secondary btn--lg">
              <MagnifyingGlass size={16} /> Search Registry
            </Link>
          </div>
        </div>
      </section>

      {/* ── Vertical Grid ─────────────────────────────────────────────────────── */}
      <section className="section">
        <div className="container">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
              gap: "var(--space-4)",
            }}
          >
            {VERTICALS.map(({ slug, label, icon: Icon, accentColor }) => {
              const matchedSkills = allSkills.filter((skill) => matchesSkillVertical(skill, slug));
              const skillCount = matchedSkills.length;
              const tiers = [...new Set(matchedSkills.map((skill) => skill.tier))].sort((left, right) => left - right);
              const tierLabel = tiers.length === 0 ? "No matched tiers" : tiers.length === 1 ? `Tier ${tiers[0]}` : `Tiers ${tiers[0]}–${tiers[tiers.length - 1]}`;

              return (
                <Link
                  key={slug}
                  href={`/verticals/${slug}`}
                  style={{ textDecoration: "none" }}
                  id={`vertical-card-${slug}`}
                >
                  <article
                    className="card"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "var(--space-3)",
                      height: "100%",
                      transition: "transform 0.15s ease, box-shadow 0.15s ease",
                      cursor: "pointer",
                      borderTop: `3px solid ${accentColor}`,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                      }}
                    >
                      <div
                        style={{
                          display: "inline-flex",
                          background: `${accentColor}18`,
                          padding: "var(--space-2)",
                          borderRadius: "var(--radius-md)",
                        }}
                      >
                        <Icon size={22} weight="duotone" color={accentColor} aria-hidden="true" />
                      </div>
                      <span
                        style={{
                          fontSize: "var(--text-xs)",
                          color: "var(--text-tertiary)",
                          fontFamily: "var(--font-mono)",
                          background: "var(--surface-2)",
                          padding: "2px 8px",
                          borderRadius: "var(--radius-full)",
                        }}
                      >
                        {tierLabel}
                      </span>
                    </div>

                    <div>
                      <h2
                        style={{
                          fontSize: "var(--text-base)",
                          fontWeight: 700,
                          marginBottom: "var(--space-2)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {label}
                      </h2>
                      <p
                        style={{
                          fontSize: "var(--text-sm)",
                          color: "var(--text-secondary)",
                          margin: 0,
                          lineHeight: 1.6,
                        }}
                      >
                        {skillCount} current registry {skillCount === 1 ? "entry" : "entries"} matched by domain, skill name, or vertical tag. Open to inspect each skill&apos;s status and scope.
                      </p>
                    </div>

                    <div
                      style={{
                        marginTop: "auto",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        paddingTop: "var(--space-3)",
                        borderTop: "1px solid var(--surface-2)",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "var(--text-xs)",
                          color: accentColor,
                          fontWeight: 600,
                        }}
                      >
                        View vertical →
                      </span>
                    </div>
                  </article>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Registry Stats ────────────────────────────────────────────────────── */}
      <section
        style={{
          background: "var(--surface-1)",
          borderTop: "1px solid var(--surface-2)",
          padding: "var(--space-16) 0",
        }}
      >
        <div
          className="container"
          style={{ maxWidth: 760, textAlign: "center" }}
        >
          <h2
            style={{
              fontSize: "var(--text-2xl)",
              fontFamily: "var(--font-serif)",
              marginBottom: "var(--space-4)",
            }}
          >
            Registry structure and review
          </h2>
          <p
            style={{
              fontSize: "var(--text-base)",
              color: "var(--text-secondary)",
              marginBottom: "var(--space-8)",
              lineHeight: 1.6,
            }}
          >
            Registry entries are structured artifacts. Automated admission checks cover required metadata and substantive component presence; they do not certify semantic quality, model behavior, factual correctness, or compliance. Review and evidence practices vary by skill.
          </p>
          <div
            style={{
              display: "flex",
              gap: "var(--space-8)",
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            {[
              { value: allSkills.length.toString(), label: "Registry Entries" },
              { value: stableSkillCount.toString(), label: "Marked Stable" },
              { value: registryDomainCount.toString(), label: "Metadata Domains" },
              { value: coveredTierCount.toString(), label: "Tiers Represented" },
            ].map(({ value, label }) => (
              <div key={label} style={{ textAlign: "center" }}>
                <div
                  style={{
                    fontSize: "var(--text-3xl)",
                    fontFamily: "var(--font-mono)",
                    fontWeight: 700,
                    color: "var(--accent)",
                    marginBottom: "var(--space-1)",
                  }}
                >
                  {value}
                </div>
                <div
                  style={{
                    fontSize: "var(--text-xs)",
                    color: "var(--text-tertiary)",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                  }}
                >
                  {label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

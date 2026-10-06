import type { Metadata } from "next";
import Link from "next/link";
import { getAllSkills } from "@/lib/skill-reader";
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
  description:
    "SkillOS Labs Inc provides SDS v1.1 specialist AI skills for 12 industry verticals — from healthcare and fintech to legal, education, and government.",
  openGraph: {
    title: "Industry Verticals — SkillOS Labs Inc",
    description:
      "53+ specialist AI skills across healthcare, fintech, legal, cybersecurity, education, government, manufacturing, agriculture, logistics, energy, real estate, tourism, hospitality, and media.",
  },
};

const VERTICALS = [
  {
    slug: "software-engineering",
    label: "Software Engineering",
    icon: Gear,
    description:
      "Full-stack architecture, frontend, backend, DevOps, mobile, ML/AI, and database skills — tier-structured and SDS-validated.",
    tierRange: "Tier 2–3",
    accentColor: "#6366f1",
  },
  {
    slug: "healthcare",
    label: "Healthcare",
    icon: FirstAid,
    description:
      "HIPAA compliance, HL7 FHIR integration, clinical documentation, patient safety — premium skills for regulated deployment.",
    tierRange: "Tier 1",
    accentColor: "#ef4444",
  },
  {
    slug: "fintech",
    label: "Fintech & Payments",
    icon: CreditCard,
    description:
      "Financial compliance, PCI-DSS review, Stripe, Paystack, M-Pesa, Open Banking, and ISO 20022 — payment rails across every major market.",
    tierRange: "Tier 1",
    accentColor: "#22c55e",
  },
  {
    slug: "legal",
    label: "Legal",
    icon: Scales,
    description:
      "Contract review, legal research, GDPR/NDPR/PDPA data protection, AI Act compliance, and multi-jurisdiction legal framework analysis.",
    tierRange: "Tier 1",
    accentColor: "#f59e0b",
  },
  {
    slug: "cybersecurity",
    label: "Cybersecurity",
    icon: LockKey,
    description:
      "Threat modelling, penetration testing guidance, vulnerability assessment, and OWASP/NIST-aligned security reviews.",
    tierRange: "Tier 1",
    accentColor: "#8b5cf6",
  },
  {
    slug: "education",
    label: "Education",
    icon: GraduationCap,
    description:
      "Curriculum design, learning assessment, adaptive instruction, IB/WAEC/CBC/Common Core, and low-bandwidth EdTech architectures for emerging markets.",
    tierRange: "Tier 1",
    accentColor: "#0ea5e9",
  },
  {
    slug: "government",
    label: "Government & Public Sector",
    icon: Bank,
    description:
      "Policy analysis, public procurement law, Digital Public Infrastructure, FOI compliance, and anti-corruption governance.",
    tierRange: "Tier 1",
    accentColor: "#64748b",
  },
  {
    slug: "manufacturing",
    label: "Manufacturing",
    icon: Factory,
    description:
      "Lean manufacturing, Six Sigma DMAIC, TPM/OEE, root cause analysis, ISO 9001/45001, and Industry 4.0 automation.",
    tierRange: "Tier 1",
    accentColor: "#f97316",
  },
  {
    slug: "agriculture",
    label: "Agriculture",
    icon: Sun,
    description:
      "Crop science, soil nutrition, Integrated Pest Management, smallholder economics, and global agricultural value chains.",
    tierRange: "Tier 1",
    accentColor: "#84cc16",
  },
  {
    slug: "logistics",
    label: "Logistics & Trade",
    icon: Package,
    description:
      "International freight forwarding, Incoterms 2020, HS classification, AfCFTA, cold-chain GDP, and last-mile delivery.",
    tierRange: "Tier 1",
    accentColor: "#14b8a6",
  },
  {
    slug: "energy",
    label: "Energy",
    icon: Briefcase,
    description:
      "Solar PV yield modelling, BESS/LFP chemistry, C&I microgrids, utility tariffs, and global energy transition strategies.",
    tierRange: "Tier 1",
    accentColor: "#eab308",
  },
  {
    slug: "media",
    label: "Media & Creative",
    icon: Megaphone,
    description:
      "Copyright law (Berne Convention), music licensing (sync vs. master), film chain-of-title, and DMCA/DSA platform liability.",
    tierRange: "Tier 1",
    accentColor: "#ec4899",
  },
  {
    slug: "retail",
    label: "Retail & Commerce",
    icon: ShoppingCart,
    description:
      "GMROI, Sell-Through Rate, consumer protection law, PCI-DSS v4.0 tokenization, and mobile money checkout rails.",
    tierRange: "Tier 1",
    accentColor: "#f43f5e",
  },
  {
    slug: "research",
    label: "Research & Science",
    icon: Flask,
    description:
      "Literature synthesis, study design, statistical analysis, peer review guidance, and knowledge mapping specialists.",
    tierRange: "Tier 1–2",
    accentColor: "#06b6d4",
  },
  {
    slug: "real-estate",
    label: "Real Estate",
    icon: Briefcase,
    description:
      "Land tenure (freehold/leasehold/customary), conveyancing due diligence, IVS valuation models, and zoning analysis.",
    tierRange: "Tier 1",
    accentColor: "#a78bfa",
  },
] as const;

export default async function VerticalsPage() {
  const allSkills = await getAllSkills();

  // Count skills per domain
  const domainCounts = allSkills.reduce<Record<string, number>>((acc, skill) => {
    const domain = skill.domain?.toLowerCase() ?? "";
    acc[domain] = (acc[domain] ?? 0) + 1;
    return acc;
  }, {});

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
            53+ Skills · 12+ Industry Verticals
          </p>
          <h1
            style={{
              fontSize: "var(--text-4xl)",
              fontFamily: "var(--font-serif)",
              marginBottom: "var(--space-5)",
              lineHeight: 1.15,
            }}
          >
            Every industry.<br />
            <em style={{ color: "var(--accent)" }}>Governed AI skills</em> for each.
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
            SkillOS Labs Inc provides SDS v1.1 specialist AI skills across every major
            industry — with domain-specific failure modes, ethical constraints,
            and quality gates baked in from day one.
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
            {VERTICALS.map(({ slug, label, icon: Icon, description, tierRange, accentColor }) => {
              // Find skill count from registry
              const skillCount = allSkills.filter((s) =>
                s.domain?.toLowerCase().includes(label.toLowerCase().split(" ")[0].toLowerCase()) ||
                s.skillName?.toLowerCase().includes(slug.replace("-", "_"))
              ).length;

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
                        {tierRange}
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
                        {description}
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
            Governance built into every skill
          </h2>
          <p
            style={{
              fontSize: "var(--text-base)",
              color: "var(--text-secondary)",
              marginBottom: "var(--space-8)",
              lineHeight: 1.6,
            }}
          >
            Every SkillOS Labs Inc skill includes a 15-item failure mode library, domain
            ethics layer, AOPS v1.0 evidence state tagging, and a 13-component
            SDS v1.1 validation record. No general-purpose prompts — every skill
            is purpose-built for its industry.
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
              { value: allSkills.length.toString(), label: "Published Skills" },
              { value: "13", label: "SDS Components / Skill" },
              { value: "15", label: "Failure Modes / Skill" },
              { value: "5", label: "Governance Tiers" },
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

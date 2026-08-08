import type { Metadata } from "next";
import Link from "next/link";
import { ThreeHero } from "@/components/ThreeHero";
import { RevealSection } from "@/components/RevealSection";
import { SkillCardPreview } from "@/components/SkillCardPreview";
import { getFeaturedSkills, getAllSkills } from "@/lib/skill-reader";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "SkillOS — The Open AI Skills Operating System",
  description: "Encode any domain expert as a structured, tier-graded AI skill. From software engineering to healthcare, fintech, and legal — SkillOS installs expertise into AI models.",
  openGraph: {
    title: "SkillOS — The Open AI Skills Operating System",
    description: "Encode any domain expert as a structured, tier-graded AI skill.",
    type: "website",
  },
};


const VERTICALS = [
  { slug: "software-engineering", icon: "⚙️", label: "Software Engineering" },
  { slug: "healthcare",           icon: "🏥", label: "Healthcare"           },
  { slug: "fintech",              icon: "💳", label: "Fintech"              },
  { slug: "legal",                icon: "⚖️", label: "Legal"               },
  { slug: "cybersecurity",        icon: "🔐", label: "Cybersecurity"       },
  { slug: "education",            icon: "🎓", label: "Education"           },
  { slug: "government",           icon: "🏛️", label: "Government"         },
  { slug: "research",             icon: "🔬", label: "Research & Science"  },
  { slug: "media",                icon: "📣", label: "Media & Marketing"   },
  { slug: "manufacturing",        icon: "🏭", label: "Manufacturing"       },
];

export default async function HomePage() {
  const [featuredSkills, allSkills, totalUsers, totalActivations, connectorCount] = await Promise.all([
    getFeaturedSkills(6),
    getAllSkills(),
    prisma.user.count(),
    prisma.skillActivation.count(),
    prisma.connector.count({ where: { status: "active" } }),
  ]);

  const totalSkills = allSkills.length;
  const freeSkills  = allSkills.filter((s) => s.accessLevel === "ordinary").length;

  // Count unique industries from vertical field across all skills
  const allTags = allSkills.flatMap((s) => (s.vertical ?? "").split(",").map((t: string) => t.trim()).filter(Boolean));
  const uniqueIndustries = new Set(allTags).size || 12; // fallback to 12 from industry_knowledge_anchor

  const STATS = [
    { value: totalSkills.toString(),          label: "Skills in Registry" },
    { value: totalUsers.toLocaleString(),     label: "Registered Users"   },
    { value: totalActivations.toLocaleString(), label: "Total Activations"  },
    { value: `${uniqueIndustries}+`,          label: "Industries Covered" },
  ];

  return (
    <>
      {/* ── Hero ──────────────────────────────────────────────────────────── */}
      <section className="hero">
        {/* Background node graph */}
        <div className="hero__canvas" aria-hidden>
          <ThreeHero />
        </div>

        <div className="container">
          <div className="hero__content">
            <div className="hero__eyebrow animate-fade-up">
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--accent)", display: "inline-block" }} />
              Open Source · Freemium · MCP-Native
            </div>

            <h1 className="hero__title animate-fade-up delay-1">
              Skills that{" "}
              <span className="hero__title--accent">install expertise</span>
              {" "}into AI models.
            </h1>

            <p className="hero__desc animate-fade-up delay-2">
              SkillOS encodes domain experts as structured, tier-graded AI skills.
              Activate any skill in Claude, GPT, or any MCP-compatible AI — and
              immediately work with the depth and discipline of a senior specialist.
            </p>

            <div className="hero__actions animate-fade-up delay-3">
              <Link href="/skills" className="btn btn--primary btn--lg" id="hero-browse-cta">
                Browse {totalSkills} Skills
              </Link>
              <Link href="/pricing" className="btn btn--secondary btn--lg" id="hero-pricing-cta">
                See Pricing
              </Link>
            </div>

            {/* Quick trust stats */}
            <div style={{ display: "flex", gap: "var(--space-8)", marginTop: "var(--space-10)", flexWrap: "wrap" }} className="animate-fade-up delay-4">
              <div className="hero__stat">
                <strong>{freeSkills}</strong> free skills · no card
              </div>
              <div className="hero__stat">
                <strong>{totalSkills}</strong> total in registry
              </div>
              <div className="hero__stat">
                <strong>10</strong> industries
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Stats bar ─────────────────────────────────────────────────────── */}
      <section style={{ borderBlock: "1px solid var(--surface-2)", background: "var(--surface-1)" }}>
        <div className="container" style={{ padding: 0 }}>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${STATS.length}, 1fr)` }}>
            {STATS.map((s) => (
              <div key={s.label} className="stat-card">
                <div className="stat-card__value">{s.value}</div>
                <div className="stat-card__label">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Featured Skills ───────────────────────────────────────────────── */}
      <RevealSection>
        <section className="section">
          <div className="container">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "var(--space-10)", flexWrap: "wrap", gap: "var(--space-4)" }}>
              <div>
                <div className="hero__eyebrow" style={{ marginBottom: "var(--space-4)" }}>Skills Registry</div>
                <h2 style={{ marginBottom: "var(--space-3)" }}>Expertise, structured.</h2>
                <p style={{ maxWidth: "52ch" }}>
                  Each skill encodes a domain expert's knowledge across 13 SDS components — with tier grading, failure modes, and quality gates.
                </p>
              </div>
              <Link href="/skills" className="btn btn--secondary">View all {totalSkills} →</Link>
            </div>

            <div className="grid--skills">
              {featuredSkills.map((skill) => (
                <SkillCardPreview key={skill.skillName} skill={skill} />
              ))}
            </div>
          </div>
        </section>
      </RevealSection>

      {/* ── Verticals ─────────────────────────────────────────────────────── */}
      <RevealSection>
        <section className="section" style={{ background: "var(--surface-1)", borderBlock: "1px solid var(--surface-2)" }}>
          <div className="container">
            <div style={{ textAlign: "center", marginBottom: "var(--space-12)" }}>
              <div className="hero__eyebrow" style={{ marginBottom: "var(--space-4)", justifyContent: "center" }}>10 Industries</div>
              <h2 style={{ marginBottom: "var(--space-4)" }}>Beyond coding.</h2>
              <p style={{ maxWidth: "52ch", marginInline: "auto" }}>
                SkillOS covers the full professional world — not just software. Each industry vertical has its own skills, connectors, and compliance models.
              </p>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: "var(--space-4)" }}>
              {VERTICALS.map((v) => (
                <Link
                  key={v.slug}
                  href={`/verticals/${v.slug}`}
                  className="card card--interactive"
                  id={`vertical-${v.slug}`}
                  style={{ textAlign: "center", padding: "var(--space-6)", color: "inherit" }}
                >
                  <div style={{ fontSize: "2rem", marginBottom: "var(--space-3)" }}>{v.icon}</div>
                  <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "var(--text-sm)" }}>{v.label}</div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </RevealSection>

      {/* ── How it works ──────────────────────────────────────────────────── */}
      <RevealSection>
        <section className="section">
          <div className="container">
            <div style={{ textAlign: "center", marginBottom: "var(--space-12)" }}>
              <div className="hero__eyebrow" style={{ marginBottom: "var(--space-4)", justifyContent: "center" }}>How it works</div>
              <h2 style={{ marginBottom: "var(--space-4)" }}>Plug in. Think differently.</h2>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "var(--space-6)" }}>
              {[
                { step: "01", title: "Connect the MCP runtime",     desc: "Install the SkillOS MCP server into Claude Desktop, Cursor, or any MCP host in under 2 minutes."          },
                { step: "02", title: "Activate a skill",             desc: "Say 'activate Software Architect' — the skill loads instantly, enriching the model with domain structure." },
                { step: "03", title: "Work with depth",              desc: "Your AI now thinks with 13 structured components: frameworks, failure modes, quality gates, and more."     },
                { step: "04", title: "Build or unlock more",         desc: "Use Skill Studio to record your expertise, or upgrade for access to premium industry skills."             },
              ].map(({ step, title, desc }) => (
                <div key={step} className="card" style={{ position: "relative", overflow: "hidden" }}>
                  <div style={{
                    position: "absolute", top: "var(--space-4)", right: "var(--space-4)",
                    fontFamily: "var(--font-display)", fontSize: "var(--text-4xl)", fontWeight: 900,
                    color: "var(--surface-2)", lineHeight: 1, letterSpacing: "-0.05em",
                    pointerEvents: "none", userSelect: "none",
                  }}>
                    {step}
                  </div>
                  <h3 style={{ fontSize: "var(--text-lg)", marginBottom: "var(--space-3)", position: "relative" }}>{title}</h3>
                  <p style={{ fontSize: "var(--text-sm)", position: "relative" }}>{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </RevealSection>

      {/* ── CTA ───────────────────────────────────────────────────────────── */}
      <RevealSection>
        <section className="section--sm" style={{ borderTop: "1px solid var(--surface-2)" }}>
          <div className="container" style={{ textAlign: "center" }}>
            <div style={{
              background: "var(--accent-subtle)",
              border: "1px solid var(--accent-border)",
              borderRadius: "var(--radius-2xl)",
              padding: "var(--space-16) var(--space-8)",
              position: "relative",
              overflow: "hidden",
            }}>
              {/* Decorative orb */}
              <div style={{
                position: "absolute", width: 400, height: 400,
                borderRadius: "50%", background: "radial-gradient(circle, rgba(232,96,31,0.15) 0%, transparent 70%)",
                top: "50%", left: "50%", transform: "translate(-50%,-50%)",
                pointerEvents: "none",
              }} />
              <div style={{ position: "relative" }}>
                <h2 style={{ marginBottom: "var(--space-4)" }}>Start for free. No credit card.</h2>
                <p style={{ marginBottom: "var(--space-8)", maxWidth: "48ch", marginInline: "auto" }}>
                  {freeSkills} ordinary skills are free forever with 10 activations per day. Upgrade for premium industry skills.
                </p>
                <div style={{ display: "flex", gap: "var(--space-4)", justifyContent: "center", flexWrap: "wrap" }}>
                  <Link href="/login" className="btn btn--primary btn--lg" id="cta-signup-btn">Get started free</Link>
                  <Link href="/skills" className="btn btn--secondary btn--lg">Browse skills</Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </RevealSection>
    </>
  );
}

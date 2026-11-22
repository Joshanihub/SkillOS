import type { Metadata } from "next";
import Link from "next/link";
import { HeroAssistantDock } from "@/components/HeroAssistantDock";
import { RevealSection } from "@/components/RevealSection";
import { WaitlistForm } from "@/components/WaitlistForm";
import { MarketingScrollProvider } from "@/components/MarketingScrollProvider";
import styles from "./page.module.css";
import { getFeaturedSkills, getAllSkills } from "@/lib/skill-reader";
import { prisma } from "@/lib/prisma";
import {
  Brain,
  Stack,
  Lightning,
  ShieldCheck,
  ArrowRight,
  Code,
  TreeStructure,
  Rocket,
  Gear,
  FirstAid,
  CreditCard,
  Scales,
  LockKey,
  GraduationCap,
  Bank,
  Flask,
  Megaphone,
  Factory,
  ArrowUpRight,
  List,
} from "@phosphor-icons/react/dist/ssr";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "SkillOS Labs — Structured Skills for AI Workflows",
  description:
    "Build, review, and use structured AI skills through the SkillOS registry and MCP gateway.",
  openGraph: {
    title: "SkillOS Labs — Structured Skills for AI Workflows",
    description: "Build, review, and use structured AI skills through the SkillOS registry and MCP gateway.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "SkillOS Labs — Structured Skills for AI Workflows",
    description: "Build, review, and use structured AI skills through the SkillOS registry and MCP gateway.",
  },
};

const VERTICALS = [
  { slug: "software-engineering", icon: <Gear weight="duotone" />, label: "Software Engineering" },
  { slug: "healthcare", icon: <FirstAid weight="duotone" />, label: "Healthcare" },
  { slug: "fintech", icon: <CreditCard weight="duotone" />, label: "Fintech" },
  { slug: "legal", icon: <Scales weight="duotone" />, label: "Legal" },
  { slug: "cybersecurity", icon: <LockKey weight="duotone" />, label: "Cybersecurity" },
  { slug: "education", icon: <GraduationCap weight="duotone" />, label: "Education" },
  { slug: "government", icon: <Bank weight="duotone" />, label: "Government" },
  { slug: "research", icon: <Flask weight="duotone" />, label: "Research & Science" },
  { slug: "media", icon: <Megaphone weight="duotone" />, label: "Media & Marketing" },
  { slug: "manufacturing", icon: <Factory weight="duotone" />, label: "Manufacturing" },
];

const TIER_LABELS: Record<number, string> = {
  0: "Foundation",
  1: "Domain",
  2: "Technology",
  3: "Pattern",
  4: "Orchestration",
};

interface PublicPlatformMetrics {
  totalUsers: number;
  totalActivations: number;
  activeConnectors: number;
}

/**
 * Returns public, aggregate metrics when the database is available.
 *
 * Failure mode: a database outage returns null so that the public homepage
 * remains usable without exposing connection details or stale counts.
 */
async function getPublicPlatformMetrics(): Promise<PublicPlatformMetrics | null> {
  try {
    const [totalUsers, totalActivations, activeConnectors] = await Promise.all([
      prisma.user.count(),
      prisma.skillActivation.count(),
      prisma.connector.count({ where: { status: "active" } }),
    ]);

    return { totalUsers, totalActivations, activeConnectors };
  } catch (databaseError) {
    console.warn("[home] public metrics unavailable", {
      errorType: databaseError instanceof Error ? databaseError.name : "unknown",
    });
    return null;
  }
}

function fmt(n: number | null): string {
  if (n === null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

export default async function HomePage() {
  const [featuredSkills, allSkills, publicMetrics] =
    await Promise.all([
      getFeaturedSkills(6),
      getAllSkills(),
      getPublicPlatformMetrics(),
    ]);

  const tierCounts: Record<number, number> = {};
  allSkills.forEach((s) => {
    tierCounts[s.tier] = (tierCounts[s.tier] ?? 0) + 1;
  });

  return (
    <MarketingScrollProvider>
      {/* ── HERO (Stitch Drafting Editorial Layout) ── */}
      <section
        className={`${styles.draftHero} noise-overlay`}
        aria-label="SkillOS Labs — platform overview and specification hero"
        id="main-hero"
      >
        {/* Decorative Architectural Drafting Accents — absolutely positioned, aria-hidden */}

        {/* ── THEMATIC BLUEPRINT SVG DIAGRAMS ── */}

        {/* Left: Skill Graph & Merkle Provenance Consensus Architecture */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            top: "16%",
            left: "clamp(8px, 4vw, 55px)",
            width: "clamp(180px, 20vw, 260px)",
            height: "clamp(180px, 20vw, 260px)",
            pointerEvents: "none",
            zIndex: 1,
            opacity: 0.9,
          }}
        >
          <svg viewBox="0 0 240 240" width="100%" height="100%" fill="none">
            {/* Outer coordinate boundary ring */}
            <circle cx="120" cy="120" r="105" stroke="var(--border-default)" strokeWidth="0.8" strokeDasharray="3 3"/>
            <circle cx="120" cy="120" r="88" stroke="var(--text-tertiary)" strokeWidth="0.7" opacity="0.6"/>

            {/* Merkle / Skill DAG Directed Edges */}
            <line x1="120" y1="45" x2="65" y2="105" stroke="var(--border-strong)" strokeWidth="1"/>
            <line x1="120" y1="45" x2="175" y2="105" stroke="var(--border-strong)" strokeWidth="1"/>
            <line x1="65" y1="105" x2="45" y2="175" stroke="var(--accent)" strokeWidth="1" strokeDasharray="2 2"/>
            <line x1="65" y1="105" x2="95" y2="175" stroke="var(--accent)" strokeWidth="1"/>
            <line x1="175" y1="105" x2="145" y2="175" stroke="var(--accent)" strokeWidth="1"/>
            <line x1="175" y1="105" x2="195" y2="175" stroke="var(--accent)" strokeWidth="1" strokeDasharray="2 2"/>

            {/* Root Anchor: Merkle Root Hash Node */}
            <circle cx="120" cy="45" r="14" stroke="var(--accent)" strokeWidth="1.5" fill="var(--bg-surface)"/>
            <circle cx="120" cy="45" r="5" fill="var(--accent)"/>
            <text x="120" y="24" textAnchor="middle" fontSize="8" fontFamily="monospace" fill="var(--accent)" letterSpacing="0.08em">ROOT // SHA-256</text>

            {/* Intermediate Skill Cluster Nodes */}
            <rect x="52" y="93" width="26" height="24" rx="4" stroke="var(--border-strong)" strokeWidth="1.2" fill="var(--bg-surface)"/>
            <text x="65" y="108" textAnchor="middle" fontSize="7" fontFamily="monospace" fill="var(--text-secondary)">T1</text>

            <rect x="162" y="93" width="26" height="24" rx="4" stroke="var(--border-strong)" strokeWidth="1.2" fill="var(--bg-surface)"/>
            <text x="175" y="108" textAnchor="middle" fontSize="7" fontFamily="monospace" fill="var(--text-secondary)">T2</text>

            {/* Leaf Evidence Tokens */}
            <circle cx="45" cy="175" r="7" stroke="var(--accent)" strokeWidth="1" fill="var(--bg-base)"/>
            <circle cx="45" cy="175" r="2.5" fill="var(--accent)"/>

            <circle cx="95" cy="175" r="7" stroke="var(--text-tertiary)" strokeWidth="1" fill="var(--bg-base)"/>
            <circle cx="95" cy="175" r="2.5" fill="var(--text-tertiary)"/>

            <circle cx="145" cy="175" r="7" stroke="var(--text-tertiary)" strokeWidth="1" fill="var(--bg-base)"/>
            <circle cx="145" cy="175" r="2.5" fill="var(--text-tertiary)"/>

            <circle cx="195" cy="175" r="7" stroke="var(--accent)" strokeWidth="1" fill="var(--bg-base)"/>
            <circle cx="195" cy="175" r="2.5" fill="var(--accent)"/>

            {/* Coordinate Label */}
            <text x="120" y="210" textAnchor="middle" fontSize="7.5" fontFamily="monospace" fill="var(--text-tertiary)" letterSpacing="0.1em">
              DAG_TOPOLOGY // MERKLE_POLICY
            </text>
          </svg>
        </div>

        {/* Right: MCP Runtime Isolation & Gateway Protocol Engine */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            top: "18%",
            right: "clamp(8px, 4vw, 55px)",
            width: "clamp(180px, 20vw, 260px)",
            height: "clamp(180px, 20vw, 260px)",
            pointerEvents: "none",
            zIndex: 1,
            opacity: 0.9,
          }}
        >
          <svg viewBox="0 0 240 240" width="100%" height="100%" fill="none">
            {/* Outer Coordinate Target */}
            <circle cx="120" cy="120" r="105" stroke="var(--border-default)" strokeWidth="0.8" strokeDasharray="2 3"/>
            
            {/* Isometric MCP Sandbox Frame */}
            <polygon points="120,38 190,78 190,162 120,202 50,162 50,78" stroke="var(--border-strong)" strokeWidth="1" fill="color-mix(in srgb, var(--accent) 3%, transparent)"/>
            <line x1="120" y1="38" x2="120" y2="120" stroke="var(--border-strong)" strokeWidth="0.8"/>
            <line x1="50" y1="162" x2="120" y2="120" stroke="var(--border-strong)" strokeWidth="0.8"/>
            <line x1="190" y1="162" x2="120" y2="120" stroke="var(--border-strong)" strokeWidth="0.8"/>

            {/* Inner Core: MCP Gateway Kernel */}
            <polygon points="120,95 142,108 120,121 98,108" stroke="var(--accent)" strokeWidth="1.3" fill="var(--accent-muted)"/>
            <polygon points="98,108 120,121 120,144 98,131" stroke="var(--accent)" strokeWidth="1.3" fill="color-mix(in srgb, var(--accent) 25%, transparent)"/>
            <polygon points="120,121 142,108 142,131 120,144" stroke="var(--accent)" strokeWidth="1.3" fill="color-mix(in srgb, var(--accent) 15%, transparent)"/>

            {/* Protocol Bus Connectors */}
            <line x1="120" y1="38" x2="120" y2="18" stroke="var(--accent)" strokeWidth="1.2"/>
            <circle cx="120" cy="18" r="3" fill="var(--accent)"/>
            <text x="120" y="10" textAnchor="middle" fontSize="7" fontFamily="monospace" fill="var(--accent)">JSON-RPC 2.0</text>

            <line x1="190" y1="120" x2="218" y2="120" stroke="var(--text-tertiary)" strokeWidth="0.8" strokeDasharray="2 2"/>
            <circle cx="221" cy="120" r="2" fill="var(--text-tertiary)"/>
            <text x="215" y="132" fontSize="6.5" fontFamily="monospace" fill="var(--text-tertiary)">SSE_TRANSPORT</text>

            <line x1="50" y1="120" x2="22" y2="120" stroke="var(--text-tertiary)" strokeWidth="0.8" strokeDasharray="2 2"/>
            <circle cx="19" cy="120" r="2" fill="var(--text-tertiary)"/>
            <text x="5" y="132" fontSize="6.5" fontFamily="monospace" fill="var(--text-tertiary)">STDIO_PIPE</text>

            {/* Verification Hash Stamp */}
            <text x="120" y="222" textAnchor="middle" fontSize="7.5" fontFamily="monospace" fill="var(--text-tertiary)" letterSpacing="0.08em">
              MCP_RUNTIME // V1.2_COMPLIANT
            </text>
          </svg>
        </div>

        {/* Lower-left: Deterministic Attestation Reticle */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            bottom: "16%",
            left: "clamp(12px, 7vw, 100px)",
            width: "clamp(140px, 15vw, 210px)",
            height: "auto",
            pointerEvents: "none",
            zIndex: 1,
            opacity: 0.8,
          }}
        >
          <svg viewBox="0 0 180 50" width="100%" height="100%" fill="none">
            <path d="M 15 35 A 18 18 0 0 1 51 35 Z" stroke="var(--accent)" strokeWidth="1.2" fill="var(--accent-muted)"/>
            <circle cx="33" cy="35" r="3" fill="var(--accent)"/>
            <line x1="5" y1="35" x2="65" y2="35" stroke="var(--accent)" strokeWidth="0.75" strokeDasharray="2 2"/>
            <polyline points="51,35 68,35 76,26 160,26" stroke="var(--accent)" strokeWidth="0.75"/>
            <text x="80" y="21" fontSize="7.5" fontFamily="monospace" letterSpacing="0.8" fill="var(--accent)">
              ATTESTATION // INCONCLUSIVE_DISCIPLINE
            </text>
          </svg>
        </div>

        {/* Bottom-right: 5-Tier Hierarchy Hexagram Constellation */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            bottom: "18%",
            right: "clamp(12px, 8vw, 110px)",
            width: "clamp(80px, 8vw, 100px)",
            height: "clamp(80px, 8vw, 100px)",
            pointerEvents: "none",
            zIndex: 1,
            opacity: 0.75,
          }}
        >
          <svg viewBox="0 0 80 80" width="100%" height="100%" fill="none">
            <circle cx="40" cy="40" r="34" stroke="var(--border-default)" strokeWidth="0.7" strokeDasharray="2 2"/>
            <polygon points="40,12 64,52 16,52" stroke="var(--text-tertiary)" strokeWidth="0.8"/>
            <polygon points="40,68 64,28 16,28" stroke="var(--text-tertiary)" strokeWidth="0.8"/>
            <circle cx="40" cy="40" r="5" stroke="var(--accent)" strokeWidth="1.2" fill="var(--bg-base)"/>
            <circle cx="40" cy="40" r="2" fill="var(--accent)"/>
            <text x="40" y="78" textAnchor="middle" fontSize="6.5" fontFamily="monospace" fill="var(--text-tertiary)">5-TIER_HIERARCHY</text>
          </svg>
        </div>

        {/* ── CENTERED EDITORIAL HERO CONTENT ── */}
        <div className={styles.heroCenterFrame}>
          {/* Eyebrow Specification Badge */}
          <div className={styles.specBadge} id="hero-spec-badge" role="note" aria-label="Runtime specification status">
            <span className={styles.badgeBullet} aria-hidden="true" />
            SkillOS Labs — skills, evidence, and decisions in one system
          </div>

          {/* Display Headline */}
          <h1 className={styles.heroTitle}>
            Build answers<br />
            <em>you can defend.</em>
          </h1>

          {/* Subtitle */}
          <p className={styles.heroSubtitle}>
            SkillOS Labs helps teams structure expert practice into skills for AI workflows.
            Inspect sources, route work, and keep people involved in consequential decisions.
          </p>

          {/* CTA Cluster */}
          <div className={styles.ctaCluster} role="group" aria-label="Primary platform actions">
            <Link href="/start" className={`btn btn--primary btn--lg ${styles.heroBtnPrimary}`} id="hero-start-btn">
              Get Started Free
              <ArrowRight size={18} weight="bold" aria-hidden="true" />
            </Link>
            <Link href="/marketplace" className={`btn btn--secondary btn--lg ${styles.heroBtnSecondary}`} id="hero-browse-btn">
              <List size={18} weight="bold" aria-hidden="true" />
              Browse Marketplace
            </Link>
            <Link href="/answers" className={`btn btn--outline btn--lg ${styles.heroBtnTertiary}`} id="hero-contribute-btn">
              Try Answer Studio
              <ArrowUpRight size={16} weight="bold" aria-hidden="true" />
            </Link>
          </div>

          {/* Verification Metrics Hairline Divider */}
          <div className={styles.metricsHairline} role="region" aria-label="Platform verification metrics">
            <span className={styles.metricItem}>
              <span className={styles.metricDot} aria-hidden="true">●</span>
              <strong>{allSkills.length} skills</strong>, each with a published specification
            </span>
            <span className={styles.metricItem}>
              <strong>0% HALLUCINATION</strong> TARGET
            </span>
            <span className={styles.metricItem}>
              <strong>DETERMINISTIC AUDIT</strong> TRAIL
            </span>
            <span className={styles.metricItem}>
              <strong>MCP</strong>-based
            </span>
          </div>
        </div>

        {/* ── FLOATING BOTTOM DOCK — triggers assistant modals on the right ── */}
        <HeroAssistantDock />
      </section>

      {/* ── LIVE STATS (02. Blueprint Coordinate Metrics Bar) ───────────────────────── */}
      <div className={styles.blueprintStatsBar} id="stats-overview" role="region" aria-label="Live platform overview metrics">
        <div className={styles.blueprintStatItem}>
          <span className={styles.blueprintStatTag}>01 // REGISTRY</span>
          <span className={styles.blueprintStatValue}>{allSkills.length}</span>
          <span className={styles.blueprintStatLabel}>Skills Certified</span>{/* claim:test-mcp */}
        </div>
        <div className={styles.blueprintStatItem}>
          <span className={styles.blueprintStatTag}>02 // EXECUTIONS</span>
          <span className={styles.blueprintStatValue}>{fmt(publicMetrics?.totalActivations ?? null)}</span>
          <span className={styles.blueprintStatLabel}>Skill Activations</span>
        </div>
        <div className={styles.blueprintStatItem}>
          <span className={styles.blueprintStatTag}>03 // OPERATORS</span>
          <span className={styles.blueprintStatValue}>{fmt(publicMetrics?.totalUsers ?? null)}</span>
          <span className={styles.blueprintStatLabel}>Registered Builders</span>
        </div>
        <div className={styles.blueprintStatItem}>
          <span className={styles.blueprintStatTag}>04 // PIPELINE</span>
          <span className={styles.blueprintStatValue}>{fmt(publicMetrics?.activeConnectors ?? null)}</span>
          <span className={styles.blueprintStatLabel}>Active Connectors</span>
        </div>
        <div className={styles.blueprintStatItem}>
          <span className={styles.blueprintStatTag}>05 // STANDARD</span>
          <span className={styles.blueprintStatValue}>13</span>
          <span className={styles.blueprintStatLabel}>SDS Core Components</span>
        </div>
      </div>

      {/* ── MARQUEE — Certified Skill Stream ── claim:test-mcp ────────────────── */}
      {allSkills.length > 0 && (
        <div className={styles.blueprintMarqueeContainer}>
          <div className="marquee" aria-label="All available certified skills">{/* claim:test-mcp */}
            <div className="marquee__track">
              {[...allSkills, ...allSkills].map((s, i) => {
                const isDuplicate = i >= allSkills.length;
                return (
                  <Link
                    key={`${s.slug}-${i}`}
                    href={`/skills/${s.slug}`}
                    className={styles.blueprintMarqueeItem}
                    style={{ textDecoration: 'none' }}
                    aria-hidden={isDuplicate ? true : undefined}
                    tabIndex={isDuplicate ? -1 : undefined}
                  >
                    <span className={`marquee__dot marquee__dot--tier-${s.tier}`} />
                    <span className={styles.blueprintMarqueeTier}>T{s.tier}</span>
                    <span>{s.displayName}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── WHAT IS SKILLOS ──────────────────────────────────────────────────────────── */}
      <section className="section">
        <div className="container">
          <RevealSection variant="up">
            <div className={styles.problemIntro}>
              <div>
                <span className="overline">The Problem</span>
                <h2 className={styles.problemHeading}>
                  AI is powerful in isolation.<br />
                  <em>Unreliable at scale.</em>
                </h2>
                <p className="lead">
                  AI workflows often depend on prompts and procedures that are hard to
                  inspect or reuse. Shared formats and visible review can make skills
                  easier to understand and maintain.
                </p>
              </div>
              <aside className={styles.problemPanel} aria-label="The operating gap SkillOS addresses">
                <span className={styles.problemPanelEyebrow}>Without a shared system</span>
                <div className={styles.problemPanelRows}>
                  <div className={styles.problemPanelRow}><span>Prompting</span><strong>Inconsistent outputs</strong></div>
                  <div className={styles.problemPanelRow}><span>Research</span><strong>Uncited assertions</strong></div>
                  <div className={styles.problemPanelRow}><span>Automation</span><strong>Unapproved actions</strong></div>
                </div>
                <p>The gap is not capability. It is control.</p>
              </aside>
            </div>
          </RevealSection>

          <RevealSection variant="up" delay={0.15} stagger>
            <div className="feature-grid">
              {[
                {
                  icon: <Stack size={22} weight="duotone" />,
                  title: "Structured Skill Standard",
                  desc: "The Skill Definition Standard describes 13 components. Validation can surface missing components for review.",
                },
                {
                  icon: <TreeStructure size={22} weight="duotone" />,
                  title: "Five-Tier Hierarchy",
                  desc: "Skills are organized across five tiers, from foundation through orchestration, to make their intended scope easier to inspect.",
                },
                {
                  icon: <ShieldCheck size={22} weight="duotone" />,
                  title: "Built-in Governance",
                  desc: "Skill guidance can include safety, evidence, and oversight requirements. Teams remain responsible for applying relevant policies.",
                },
                {
                  icon: <Lightning size={22} weight="duotone" />,
                  title: "MCP-Native Runtime",
                  desc: "The MCP gateway lets compatible clients discover published skills. Activation depends on access rules and the server configuration.",
                },
                {
                  icon: <Brain size={22} weight="duotone" />,
                  title: "Provider-Neutral Format",
                  desc: "The skill format is not tied to one model provider. Client and model compatibility depends on the integrations you use.",
                },
                {
                  icon: <Code size={22} weight="duotone" />,
                  title: "Skill Studio",
                  desc: "Draft and edit skills in the studio, then submit them through the registry review process.",
                },
              ].map((f) => (
                <article key={f.title} className="feature-card">
                  <div className="feature-card__icon">{f.icon}</div>
                  <h3 className="feature-card__title">{f.title}</h3>
                  <p className="feature-card__desc">{f.desc}</p>
                </article>
              ))}
            </div>
          </RevealSection>
        </div>
      </section>

      {/* ── TIER MAP ─────────────────────────────────────────────────────────── */}
      <section style={{ borderTop: "1px solid var(--border-subtle)", borderBottom: "1px solid var(--border-subtle)", background: "var(--bg-surface)" }}>
        <div className="container section--sm">
          <RevealSection>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--space-8)" }}>
              <div>
                <span className="overline">Tier Architecture</span>
                <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-3xl)", marginTop: "var(--space-2)" }}>
                  Skills collaborate
                </h2>
              </div>
              <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
                {[0, 1, 2, 3, 4].map((tier) => {
                  const colors = ["#fb923c", "#60a5fa", "#4ade80", "#a78bfa", "#f472b6"];
                  return (
                    <div key={tier} style={{
                      padding: "var(--space-3) var(--space-4)",
                      background: "var(--bg-elevated)",
                      border: `1px solid ${colors[tier]}30`,
                      borderRadius: "var(--radius-lg)",
                      textAlign: "center",
                      minWidth: 96,
                    }}>
                      <div style={{ fontSize: "var(--text-xl)", fontWeight: 800, color: colors[tier] }}>
                        {tierCounts[tier] ?? 0}
                      </div>
                      <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginTop: 2 }}>
                        Tier {tier}
                      </div>
                      <div style={{ fontSize: 10, color: "var(--text-tertiary)", marginTop: 1 }}>
                        {TIER_LABELS[tier]}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </RevealSection>
        </div>
      </section>

      {/* ── FEATURED SKILLS ──────────────────────────────────────────────────── */}
      <section className="section">
        <div className="container">
          <RevealSection>
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginBottom: "var(--space-10)", flexWrap: "wrap", gap: "var(--space-4)" }}>
              <div>
                <span className="overline">Featured Skills</span>
                <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "clamp(1.75rem, 4vw, 3rem)", marginTop: "var(--space-2)" }}>
                  Ready to activate
                </h2>
              </div>
              <Link href="/marketplace" className="btn btn--outline" id="home-browse-all-btn">
                Browse Marketplace
                <ArrowRight size={14} />
              </Link>
            </div>
          </RevealSection>

          <RevealSection stagger>
            {featuredSkills.length > 0 ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))", gap: "var(--space-4)" }}>
                {featuredSkills.map((skill) => (
                  <Link key={skill.slug} href={`/skills/${skill.slug}`} style={{ display: "block" }}>
                    <article className="skill-card">
                      <div className="skill-card__header">
                        <div className="skill-card__badges">
                          <span className={`badge badge--tier-${skill.tier}`}>Tier {skill.tier}</span>
                          <span className="badge badge--stable">{skill.status}</span>
                        </div>
                        <span className="badge badge--free">
                          {skill.accessLevel === "ordinary" ? "Free" : "Premium"}
                        </span>
                      </div>

                      <div>
                        <h3 className="skill-card__title">{skill.displayName}</h3>
                        <p className="skill-card__domain">{skill.domain}</p>
                      </div>

                      <div className="skill-card__footer">
                        <span className="skill-card__activations">
                          {fmt(skill.activationCount ?? 0)} activations
                        </span>
                        <span className={styles.skillCardAction}>Open skill <ArrowRight size={13} weight="bold" /></span>
                      </div>
                    </article>
                  </Link>
                ))}
              </div>
            ) : (
              <div className={styles.emptyState} role="status">
                <Stack size={28} weight="duotone" aria-hidden="true" />
                <h3>Featured skills are unavailable right now.</h3>
                <p>The local registry did not return a featured set. Browse the registry directly when it is available.</p>
                <Link href="/skills" className="btn btn--outline">Open registry <ArrowRight size={14} /></Link>
              </div>
            )}
          </RevealSection>
        </div>
      </section>

      {/* ── VERTICALS ────────────────────────────────────────────────────────── */}
      <section style={{ background: "var(--bg-surface)", borderTop: "1px solid var(--border-subtle)" }}>
        <div className="container section--sm">
          <RevealSection>
            <div style={{ textAlign: "center", marginBottom: "var(--space-10)" }}>
              <span className="overline">Industry Coverage</span>
              <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "clamp(1.75rem, 4vw, 3rem)", marginTop: "var(--space-2)" }}>
                Every industry. Every domain.
              </h2>
            </div>
          </RevealSection>

          <RevealSection stagger>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: "var(--space-3)" }}>
              {VERTICALS.map((v) => (
                <Link
                  key={v.slug}
                  href={`/verticals/${v.slug}`}
                  id={`vertical-${v.slug}`}
                  className="vertical-card"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "var(--space-2)",
                    padding: "var(--space-5)",
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "var(--radius-xl)",
                    textAlign: "center",
                    transition: "border-color 0.25s, transform 0.5s cubic-bezier(0.16,1,0.3,1), box-shadow 0.5s",
                    cursor: "pointer",
                  }}
                >
                  <span style={{ fontSize: "1.75rem" }}>{v.icon}</span>
                  <span style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-secondary)" }}>
                    {v.label}
                  </span>
                </Link>
              ))}
            </div>
          </RevealSection>
        </div>
      </section>

      {/* ── MCP QUICK START ──────────────────────────────────────────────────── */}
      <section className="section">
        <div className="container container--narrow">
          <RevealSection>
            <div style={{ textAlign: "center", marginBottom: "var(--space-10)" }}>
              <span className="overline">3-step setup</span>
              <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "clamp(1.75rem, 4vw, 3rem)", marginTop: "var(--space-2)" }}>
                Connect in minutes
              </h2>
            </div>
          </RevealSection>

          <RevealSection>
            <div className="code-block">
              <div className="code-block__header">
                <span className="code-block__lang">Cursor / Claude / VS Code / Zed Configuration</span>
              </div>
              <div className="code-block__body">
                <pre style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "var(--text-primary)", lineHeight: 1.7, margin: 0 }}><code>{`{
  "mcpServers": {
    "skillos": {
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer \${env:SKILLOS_API_KEY}"
      }
    }
  }
}`}</code></pre>
              </div>
              <div style={{ padding: "var(--space-2) var(--space-4)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)", borderTop: "1px solid var(--border-subtle)" }}>
                Note: Cursor &amp; VS Code use <code>\${"{env:VAR}"}</code>; Zed uses <code>\${"{VAR}"}</code>; Claude Desktop requires either passing the key in the connector UI or using literal token format.
              </div>
            </div>
          </RevealSection>

          <RevealSection delay={0.1}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "var(--space-4)", marginTop: "var(--space-6)" }}>
              {[
                { step: "01", title: "Get API Key", desc: "Sign up at founderskillos.xyz → Settings → API Keys. Copy your key (sk-os_...)." },
                { step: "02", title: "Set Environment Variable", desc: "Export SKILLOS_API_KEY=your_key in your shell profile. This keeps credentials secure. /* claim:test-mcp */" },
                { step: "03", title: "Configure MCP Client", desc: "Add the JSON config to your AI editor. Restart the editor and activate skills." },
              ].map((s) => (
                <div key={s.step} style={{ padding: "var(--space-5)", background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-xl)" }}>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--accent)", fontWeight: 700, marginBottom: "var(--space-3)" }}>
                    {s.step}
                  </div>
                  <h3 style={{ fontSize: "var(--text-base)", fontWeight: 700, marginBottom: "var(--space-2)" }}>{s.title}</h3>
                  <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.6 }}>{s.desc}</p>
                </div>
              ))}
            </div>
            <div style={{ marginTop: "var(--space-5)", textAlign: "center" }}>
              <Link href="/docs/getting-started" className="btn btn--secondary" id="install-section-tutorial-link">
                Full interactive tutorial →
              </Link>
            </div>
          </RevealSection>
        </div>
      </section>

      {/* ── CTA BANNER ───────────────────────────────────────────────────────── */}
      <section style={{ borderTop: "1px solid var(--border-subtle)" }}>
        <div className="container section">
          <RevealSection variant="scale">
            <div style={{
              background: "linear-gradient(135deg, var(--accent) 0%, #c04a10 100%)",
              borderRadius: "var(--radius-2xl)",
              padding: "clamp(var(--space-10), 6vw, var(--space-20))",
              textAlign: "center",
              position: "relative",
              overflow: "hidden",
            }}>
              <div style={{ position: "relative", zIndex: 1 }}>
                <Rocket size={40} weight="duotone" style={{ color: "rgba(255,255,255,0.8)", marginBottom: "var(--space-4)" }} />
                <h2 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(2rem, 5vw, 4rem)", fontWeight: 400, color: "#fff", letterSpacing: "-0.02em", lineHeight: 1.1, marginBottom: "var(--space-5)" }}>
                  Encode once.<br />Verify everywhere.
                </h2>
                <p style={{ color: "rgba(255,255,255,0.75)", fontSize: "var(--text-lg)", marginBottom: "var(--space-8)", maxWidth: "42ch", marginInline: "auto" }}>
                  Contribute a skill to the open registry.
                  Keep the workflow accountable — not opaque.
                </p>
                <div style={{ display: "flex", gap: "var(--space-4)", justifyContent: "center", flexWrap: "wrap" }}>
                  <Link href="/docs/getting-started" className="btn btn--xl" id="cta-getstarted-btn" style={{ background: "#fff", color: "var(--accent)", fontWeight: 700 }}>
                    Get started free →
                  </Link>
                  <Link href="/contribute" className="btn btn--xl btn--outline" id="cta-contribute-btn" style={{ borderColor: "rgba(255,255,255,0.35)", color: "#fff" }}>
                    Contribute a skill
                  </Link>
                  <Link href="/studio" className="btn btn--xl btn--outline" id="cta-studio-btn" style={{ borderColor: "rgba(255,255,255,0.2)", color: "rgba(255,255,255,0.7)" }}>
                    Open Skill Studio
                  </Link>
                </div>

                {/* Waitlist — for visitors not ready to connect GitHub */}
                <div style={{ marginTop: "var(--space-10)", paddingTop: "var(--space-8)", borderTop: "1px solid rgba(255,255,255,0.15)" }}>
                  <p style={{ fontSize: "var(--text-sm)", color: "rgba(255,255,255,0.65)", marginBottom: "var(--space-4)" }}>
                    Not ready to connect GitHub yet?
                  </p>
                  <div style={{ display: "flex", justifyContent: "center" }}>
                    <WaitlistForm source="homepage" compact />
                  </div>
                </div>
              </div>
            </div>
          </RevealSection>
        </div>
      </section>

      <p className="container" style={{ paddingBlock: "var(--space-4)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
        SkillOS Labs is distinct from the research paper{" "}
        <a href="https://arxiv.org/abs/2605.06614" target="_blank" rel="noreferrer noopener">
          “SkillOS: Learning Skill Curation for Self-Evolving Agents”
        </a>.
      </p>
    </MarketingScrollProvider>
  );
}

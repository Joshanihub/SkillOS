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

        {/* Left Astrolabe Celestial Rings */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            top: "20%",
            left: "clamp(12px, 5vw, 70px)",
            width: "clamp(160px, 18vw, 240px)",
            height: "clamp(160px, 18vw, 240px)",
            pointerEvents: "none",
            zIndex: 1,
            opacity: 0.85,
          }}
        >
          <svg viewBox="0 0 220 220" width="100%" height="100%" fill="none">
            <circle cx="110" cy="110" r="95" stroke="var(--accent)" strokeWidth="0.75" strokeDasharray="3 3" opacity="0.6"/>
            <circle cx="110" cy="110" r="82" stroke="var(--text-tertiary)" strokeWidth="0.8" opacity="0.5"/>
            <circle cx="110" cy="110" r="68" stroke="var(--accent)" strokeWidth="1" opacity="0.75"/>
            <ellipse cx="110" cy="110" rx="95" ry="38" stroke="var(--text-tertiary)" strokeWidth="0.85" opacity="0.6" transform="rotate(-18 110 110)"/>
            <ellipse cx="110" cy="110" rx="95" ry="38" stroke="var(--accent)" strokeWidth="0.85" opacity="0.7" transform="rotate(72 110 110)"/>
            <polygon points="110,75 140,128 80,128" stroke="var(--accent)" strokeWidth="1.2" fill="var(--accent-muted)"/>
            <polygon points="110,145 140,92 80,92" stroke="var(--accent)" strokeWidth="1.2" fill="var(--accent-muted)"/>
            <circle cx="110" cy="110" r="8" stroke="var(--accent)" strokeWidth="1.5" fill="var(--bg-base)"/>
            <circle cx="110" cy="110" r="2.5" fill="var(--accent)"/>
            <line x1="10" y1="110" x2="210" y2="110" stroke="var(--text-tertiary)" strokeWidth="0.6" strokeDasharray="2 2" opacity="0.5"/>
            <line x1="110" y1="10" x2="110" y2="210" stroke="var(--text-tertiary)" strokeWidth="0.6" strokeDasharray="2 2" opacity="0.5"/>
            <polyline points="150,110 175,100 205,100" stroke="var(--text-tertiary)" strokeWidth="0.75"/>
            <circle cx="150" cy="110" r="2" fill="var(--accent)"/>
            <text x="175" y="93" fontSize="8" fontFamily="monospace" letterSpacing="0.8" fill="var(--text-tertiary)">ANCHOR_TERRA // N · REL 0.88</text>
          </svg>
        </div>

        {/* Right Isometric 3D Wireframe Cube Accent */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            top: "22%",
            right: "clamp(12px, 5vw, 70px)",
            width: "clamp(160px, 18vw, 240px)",
            height: "clamp(160px, 18vw, 240px)",
            pointerEvents: "none",
            zIndex: 1,
            opacity: 0.85,
          }}
        >
          <svg viewBox="0 0 220 220" width="100%" height="100%" fill="none">
            <circle cx="110" cy="110" r="95" stroke="var(--text-tertiary)" strokeWidth="0.75" strokeDasharray="2 3" opacity="0.5"/>
            <circle cx="110" cy="110" r="62" stroke="var(--text-secondary)" strokeWidth="0.8" opacity="0.6"/>
            <polygon points="110,32 178,71 178,149 110,188 42,149 42,71" stroke="var(--text-secondary)" strokeWidth="0.85" opacity="0.65"/>
            <line x1="110" y1="32" x2="110" y2="110" stroke="var(--text-secondary)" strokeWidth="0.85" opacity="0.7"/>
            <line x1="42" y1="149" x2="110" y2="110" stroke="var(--text-secondary)" strokeWidth="0.85" opacity="0.7"/>
            <line x1="178" y1="149" x2="110" y2="110" stroke="var(--text-secondary)" strokeWidth="0.85" opacity="0.7"/>
            <polygon points="110,90 128,100 110,110 92,100" stroke="var(--text-secondary)" strokeWidth="1.2" fill="color-mix(in srgb, var(--accent) 15%, transparent)"/>
            <polygon points="92,100 110,110 110,130 92,120" stroke="var(--text-secondary)" strokeWidth="1.2" fill="color-mix(in srgb, var(--accent) 25%, transparent)"/>
            <polygon points="110,110 128,100 128,120 110,130" stroke="var(--text-secondary)" strokeWidth="1.2" fill="color-mix(in srgb, var(--accent) 10%, transparent)"/>
            <line x1="128" y1="110" x2="165" y2="110" stroke="var(--accent)" strokeWidth="0.8"/>
            <circle cx="165" cy="110" r="2.5" fill="var(--accent)"/>
            <text x="172" y="107" fontSize="8" fontFamily="monospace" letterSpacing="0.8" fill="var(--text-tertiary)">OE_02 // SYS_ORT_GRT</text>
          </svg>
        </div>

        {/* Lower-left Horizon Reticle */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            bottom: "16%",
            left: "clamp(12px, 8vw, 120px)",
            width: "clamp(130px, 14vw, 190px)",
            height: "auto",
            pointerEvents: "none",
            zIndex: 1,
            opacity: 0.75,
          }}
        >
          <svg viewBox="0 0 160 50" width="100%" height="100%" fill="none">
            <path d="M 15 35 A 18 18 0 0 1 51 35 Z" stroke="var(--accent)" strokeWidth="1.2" fill="var(--accent-muted)"/>
            <circle cx="33" cy="35" r="3" fill="var(--accent)"/>
            <line x1="5" y1="35" x2="65" y2="35" stroke="var(--accent)" strokeWidth="0.75" strokeDasharray="2 2"/>
            <polyline points="51,35 68,35 76,28 140,28" stroke="var(--accent)" strokeWidth="0.75"/>
            <text x="80" y="24" fontSize="8" fontFamily="monospace" letterSpacing="1" fill="var(--accent)">T_TRACE // DETERMINISTIC</text>
          </svg>
        </div>

        {/* Top-right Target Reticle */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            top: "10%",
            right: "clamp(16px, 12vw, 160px)",
            width: 48,
            height: 48,
            pointerEvents: "none",
            zIndex: 1,
            opacity: 0.6,
          }}
        >
          <svg viewBox="0 0 50 50" width="100%" height="100%" fill="none">
            <circle cx="25" cy="25" r="16" stroke="var(--text-tertiary)" strokeWidth="0.75" opacity="0.5"/>
            <circle cx="25" cy="25" r="8" stroke="var(--text-tertiary)" strokeWidth="0.75" strokeDasharray="2 2" opacity="0.6"/>
            <circle cx="25" cy="25" r="2.5" fill="var(--text-secondary)"/>
          </svg>
        </div>

        {/* Bottom-right Star Reticle */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            bottom: "20%",
            right: "clamp(16px, 9vw, 130px)",
            width: 64,
            height: 64,
            pointerEvents: "none",
            zIndex: 1,
            opacity: 0.65,
          }}
        >
          <svg viewBox="0 0 70 70" width="100%" height="100%" fill="none">
            <circle cx="35" cy="35" r="28" stroke="var(--text-tertiary)" strokeWidth="0.6" strokeDasharray="2 2" opacity="0.6"/>
            <polygon points="35,14 49,42 21,42" stroke="var(--text-tertiary)" strokeWidth="0.8" opacity="0.7"/>
            <polygon points="35,56 49,28 21,28" stroke="var(--text-tertiary)" strokeWidth="0.8" opacity="0.7"/>
            <circle cx="35" cy="35" r="3" stroke="var(--text-tertiary)" strokeWidth="1" fill="var(--bg-base)"/>
            <circle cx="35" cy="35" r="1" fill="var(--accent)"/>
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
              <strong>{allSkills.length > 0 ? `${allSkills.length} SKILLS` : "55 SKILLS"}</strong> CERTIFIED
            </span>
            <span className={styles.metricItem}>
              <strong>0% HALLUCINATION</strong> TARGET
            </span>
            <span className={styles.metricItem}>
              <strong>DETERMINISTIC AUDIT</strong> TRAIL
            </span>
            <span className={styles.metricItem}>
              <strong>MCP</strong> NATIVE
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
          <span className={styles.blueprintStatLabel}>Skills Certified</span>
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

      {/* ── MARQUEE — Certified Skill Stream ──────────────────────────────────── */}
      {allSkills.length > 0 && (
        <div className={styles.blueprintMarqueeContainer}>
          <div className="marquee" aria-label="All available certified skills">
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
                { step: "02", title: "Set Environment Variable", desc: "Export SKILLOS_API_KEY=your_key in your shell profile. This keeps credentials secure." },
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

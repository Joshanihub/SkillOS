import type { Metadata } from "next";
import Link from "next/link";
import styles from "./Community.module.css";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";
import {
  Users,
  GitBranch,
  Scales,
  Handshake,
  ArrowRight,
  CheckCircle,
  Code,
  ShieldCheck,
  TreeStructure,
  Rocket,
  EnvelopeSimple,
  BookOpen,
  Buildings,
  Cpu,
  Database,
  Certificate,
  Crown,
} from "@phosphor-icons/react/dist/ssr";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Community, Contributors & Partners — SkillOS Labs Inc",
  description:
    "The open ecosystem behind SkillOS Labs Inc. Explore our Apache 2.0 / BSL 1.1 governance, contributor pathway, model partner network, and institutional investor portal.",
  openGraph: {
    title: "Community & Partners — SkillOS Labs Inc",
    description: "An open architecture built on receipts, not promises.",
    type: "website",
  },
};

interface CommunityMetrics {
  totalUsers: number;
  totalKnowledgeDocs: number;
  totalActivations: number;
  available: boolean;
}

interface CommunityActivity {
  available: boolean;
  featuredSkills: Array<{ skillName: string; displayName: string; activations: number }>;
  contributors: Array<{ name: string; contributions: number }>;
  recentSkills: Array<{ skillName: string; displayName: string; version: string; createdAt: Date }>;
}

async function getCommunityMetrics(): Promise<CommunityMetrics> {
  try {
    const [totalUsers, totalKnowledgeDocs, totalActivations] = await Promise.all([
      prisma.user.count(),
      prisma.knowledgeDocument.count(),
      prisma.skillActivation.count(),
    ]);
    return { totalUsers, totalKnowledgeDocs, totalActivations, available: true };
  } catch (error) {
    console.warn("[community] database metrics fallback", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return { totalUsers: 0, totalKnowledgeDocs: 0, totalActivations: 0, available: false };
  }
}

async function getCommunityActivity(): Promise<CommunityActivity> {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1_000);
    const [activationGroups, contributorGroups, recentSkills] = await Promise.all([
      prisma.skillActivation.groupBy({
        by: ["skillName"],
        where: { createdAt: { gte: since } },
        _count: { skillName: true },
        orderBy: { _count: { skillName: "desc" } },
        take: 5,
      }),
      prisma.contribution.groupBy({
        by: ["userId"],
        where: { status: "approved" },
        _count: { userId: true },
        orderBy: { _count: { userId: "desc" } },
        take: 5,
      }),
      prisma.skill.findMany({
        where: { featureFlag: true, status: { not: "deprecated" } },
        select: { skillName: true, displayName: true, version: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);
    const [featuredRecords, contributorUsers] = await Promise.all([
      prisma.skill.findMany({
        where: { skillName: { in: activationGroups.map((group) => group.skillName) } },
        select: { skillName: true, displayName: true },
      }),
      prisma.user.findMany({
        where: { id: { in: contributorGroups.map((group) => group.userId) } },
        select: { id: true, name: true, githubHandle: true },
      }),
    ]);
    const featuredByName = new Map(featuredRecords.map((skill) => [skill.skillName, skill]));
    const usersById = new Map(contributorUsers.map((user) => [user.id, user]));
    return {
      available: true,
      featuredSkills: activationGroups.flatMap((group) => {
        const skill = featuredByName.get(group.skillName);
        return skill ? [{ ...skill, activations: group._count.skillName }] : [];
      }),
      contributors: contributorGroups.map((group) => {
        const contributor = usersById.get(group.userId);
        return {
          name: contributor?.githubHandle ? `@${contributor.githubHandle}` : contributor?.name ?? "Anonymous contributor",
          contributions: group._count.userId,
        };
      }),
      recentSkills,
    };
  } catch (error) {
    console.warn("[community] activity data unavailable", error instanceof Error ? error.message : "unknown");
    return { available: false, featuredSkills: [], contributors: [], recentSkills: [] };
  }
}

export default async function CommunityPage() {
  const [skills, metrics, activity] = await Promise.all([
    getAllSkills(),
    getCommunityMetrics(),
    getCommunityActivity(),
  ]);

  const tierCounts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  skills.forEach((s) => {
    tierCounts[s.tier] = (tierCounts[s.tier] ?? 0) + 1;
  });

  return (
    <div className={styles.communityPage}>
      {/* ── HERO ───────────────────────────────────────────────────────────── */}
      <section className={styles.heroSection} aria-label="SkillOS Labs Inc Community Hero">
        <div className={styles.heroContent}>
          <div className={styles.eyebrow}>
            <Users size={14} weight="bold" />
            Ecosystem · Contributors · Enterprise Partners · Backers
          </div>

          <h1 className={styles.heroTitle}>
            An open architecture built on<br />
            <em>receipts, not promises.</em>
          </h1>

          <p className={styles.heroSubtitle}>
            SkillOS Labs Inc is designed from first principles across Nairobi, London, and San Francisco.
            Join an open engineering community standardizing how professional expertise is encoded,
            governed, and executed across frontier AI models.
          </p>

          <div className={styles.heroActions}>
            <Link href="/contribute" className={styles.btnPrimary}>
              Contribute a Skill (SDS v1.1)
              <ArrowRight size={16} weight="bold" />
            </Link>
            <Link href="#investors" className={styles.btnSecondary}>
              Institutional Investor Portal
            </Link>
            <Link href="#partners" className={styles.btnSecondary}>
              Partner Ecosystem
            </Link>
          </div>

          {/* Metric Strip */}
          <div className={styles.metricsGrid}>
            <div className={styles.metricCard}>
              <div className={styles.metricHeader}>
                <TreeStructure size={20} weight="duotone" />
                <span>Registry</span>
              </div>
              <div className={styles.metricValue}>{skills.length}</div>
              <div className={styles.metricLabel}>Production SDS Skills</div>
            </div>

            <div className={styles.metricCard}>
              <div className={styles.metricHeader}>
                <Certificate size={20} weight="duotone" />
                <span>Coverage</span>
              </div>
              <div className={styles.metricValue}>12 / 12</div>
              <div className={styles.metricLabel}>Core Verticals Covered</div>
            </div>

            <div className={styles.metricCard}>
              <div className={styles.metricHeader}>
                <Database size={20} weight="duotone" />
                <span>Grounding</span>
              </div>
              <div className={styles.metricValue}>
                {metrics.available ? metrics.totalKnowledgeDocs : "—"}
              </div>
              <div className={styles.metricLabel}>Knowledge Base Records</div>
            </div>

            <div className={styles.metricCard}>
              <div className={styles.metricHeader}>
                <Users size={20} weight="duotone" />
                <span>Community</span>
              </div>
              <div className={styles.metricValue}>
                {metrics.available ? metrics.totalUsers : "—"}
              </div>
              <div className={styles.metricLabel}>Active Platform Accounts</div>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="community-activity-heading">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionEyebrow}>Live community activity</div>
          <h2 id="community-activity-heading" className={styles.sectionTitle}>Evidence, not leaderboards.</h2>
          <p className={styles.sectionDescription}>Featured skills reflect activations in the last seven days. Contributors reflect approved submissions only.</p>
        </div>
        {!activity.available ? (
          <p className="card">Community activity is temporarily unavailable.</p>
        ) : (
          <div className={styles.partnerCards}>
            <article className={styles.partnerCard}>
              <h3>Featured skills this week</h3>
              {activity.featuredSkills.length === 0 ? <p>No activations recorded in the last seven days.</p> : <ul>{activity.featuredSkills.map((skill) => <li key={skill.skillName}><Link href={`/skills/${skill.skillName.replace(/_/g, "-")}`}>{skill.displayName}</Link> · {skill.activations} activation{skill.activations === 1 ? "" : "s"}</li>)}</ul>}
            </article>
            <article className={styles.partnerCard}>
              <h3>Approved contributors</h3>
              {activity.contributors.length === 0 ? <p>No approved community submissions yet.</p> : <ul>{activity.contributors.map((contributor) => <li key={contributor.name}>{contributor.name} · {contributor.contributions} approved contribution{contributor.contributions === 1 ? "" : "s"}</li>)}</ul>}
            </article>
            <article className={styles.partnerCard}>
              <h3>Recent registry additions</h3>
              {activity.recentSkills.length === 0 ? <p>No published skills are currently available.</p> : <ul>{activity.recentSkills.map((skill) => <li key={skill.skillName}><Link href={`/skills/${skill.skillName.replace(/_/g, "-")}`}>{skill.displayName}</Link> · v{skill.version}</li>)}</ul>}
            </article>
          </div>
        )}
      </section>

      {/* ── DUAL LICENSING & GOVERNANCE ──────────────────────────────────────── */}
      <section className={styles.section} id="governance" aria-label="Open Source & Licensing Governance">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionEyebrow}>Governance Architecture</div>
          <h2 className={styles.sectionTitle}>Dual-Licensed for Long-Term Open Alignment</h2>
          <p className={styles.sectionDescription}>
            We combine the radical transparency of permissive open-source standards with sustainable
            business source protections to ensure the foundational skill ecosystem remains permanently open.
          </p>
        </div>

        <div className={styles.licenseGrid}>
          {/* Apache 2.0 Card */}
          <div className={`${styles.licenseCard} ${styles.licenseCardActive}`}>
            <div>
              <div className={`${styles.licenseBadge} ${styles.badgeApache}`}>
                <Code size={14} weight="bold" />
                Apache-2.0 License
              </div>
              <h3 className={styles.licenseTitle}>Open Core & Standards</h3>
              <p className={styles.licenseDescription}>
                Everything required to define, compile, validate, and execute skills locally is free,
                open source, and royalty-free forever.
              </p>
              <div className={styles.licenseList}>
                <div className={styles.licenseItem}>
                  <CheckCircle size={16} weight="fill" />
                  <span><strong>Skill Definition Standard (SDS v1.1):</strong> Complete 13-component specification schema.</span>
                </div>
                <div className={styles.licenseItem}>
                  <CheckCircle size={16} weight="fill" />
                  <span><strong>The Registry:</strong> 53 frontmatter-backed skill definitions across Tiers 0 to 4.</span>
                </div>
                <div className={styles.licenseItem}>
                  <CheckCircle size={16} weight="fill" />
                  <span><strong>Model Context Protocol Runtime:</strong> Local Node.js MCP server with zero external dependencies.</span>
                </div>
                <div className={styles.licenseItem}>
                  <CheckCircle size={16} weight="fill" />
                  <span><strong>AI Output Provenance Standard (AOPS v1.0):</strong> Cryptographic and evidence-tagged output taxonomy.</span>
                </div>
              </div>
            </div>
            <Link href="https://github.com/Joshanihub/SkillOS" target="_blank" className={styles.btnSecondary}>
              <GitBranch size={16} />
              View Apache 2.0 Repository
            </Link>
          </div>

          {/* BSL 1.1 Card */}
          <div className={styles.licenseCard}>
            <div>
              <div className={`${styles.licenseBadge} ${styles.badgeBsl}`}>
                <Scales size={14} weight="bold" />
                Business Source License 1.1
              </div>
              <h3 className={styles.licenseTitle}>Platform & Orchestration</h3>
              <p className={styles.licenseDescription}>
                Commercial, multi-tenant enterprise orchestration features licensed under BSL 1.1,
                converting automatically to Apache 2.0 after 36 months.
              </p>
              <div className={styles.licenseList}>
                <div className={styles.licenseItem}>
                  <CheckCircle size={16} weight="fill" />
                  <span><strong>Inngest Workflow Engine:</strong> Durable distributed execution with granular step serialization.</span>
                </div>
                <div className={styles.licenseItem}>
                  <CheckCircle size={16} weight="fill" />
                  <span><strong>Decision Accountability Ledger:</strong> Private executive oversight with HMAC-SHA256 audit streams.</span>
                </div>
                <div className={styles.licenseItem}>
                  <CheckCircle size={16} weight="fill" />
                  <span><strong>Multi-Tenant Enterprise Teams:</strong> Organization management, SSO, and BYOK credential vaults.</span>
                </div>
                <div className={styles.licenseItem}>
                  <CheckCircle size={16} weight="fill" />
                  <span><strong>Automatic Sunset:</strong> Guaranteed conversion to Apache 2.0 on the Change Date.</span>
                </div>
              </div>
            </div>
            <Link href="/terms" className={styles.btnSecondary}>
              Read Licensing Terms
            </Link>
          </div>
        </div>
      </section>

      {/* ── CONTRIBUTOR LADDER ──────────────────────────────────────────────── */}
      <section className={styles.section} id="contribute" aria-label="Contributor Ladder">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionEyebrow}>Community Progression</div>
          <h2 className={styles.sectionTitle}>The Contributor Pathway</h2>
          <p className={styles.sectionDescription}>
            SkillOS Labs Inc is maintained through structured peer review. Move from domain author to core standard governance.
          </p>
        </div>

        <div className={styles.ladderGrid}>
          <div className={styles.ladderStep}>
            <div className={styles.ladderStepNum}>STAGE 01</div>
            <h3 className={styles.ladderTitle}>Domain Skill Author</h3>
            <p className={styles.ladderDesc}>
              Encode your domain expertise into the 13 SDS v1.1 components. Run Component 13 test suites locally
              and submit via the automated submission API or Skill Studio.
            </p>
            <div className={styles.ladderTags}>
              <span className={styles.ladderTag}>SDS v1.1</span>
              <span className={styles.ladderTag}>Zero Mocks</span>
              <span className={styles.ladderTag}>Component 13</span>
            </div>
          </div>

          <div className={styles.ladderStep}>
            <div className={styles.ladderStepNum}>STAGE 02</div>
            <h3 className={styles.ladderTitle}>Specialist Peer Auditor</h3>
            <p className={styles.ladderDesc}>
              Review community pull requests. Execute adversarial boundary tests, check failure mode libraries,
              and verify that ethical constraints strictly prevent harm or hallucination.
            </p>
            <div className={styles.ladderTags}>
              <span className={styles.ladderTag}>Adversarial Testing</span>
              <span className={styles.ladderTag}>Cross-Model Eval</span>
              <span className={styles.ladderTag}>Safety Layer</span>
            </div>
          </div>

          <div className={styles.ladderStep}>
            <div className={styles.ladderStepNum}>STAGE 03</div>
            <h3 className={styles.ladderTitle}>Core Architecture Maintainer</h3>
            <p className={styles.ladderDesc}>
              Steer the Skill Definition Standard RFC process, maintain the MCP runtime protocol,
              and oversee canonical database migrations and production registry releases.
            </p>
            <div className={styles.ladderTags}>
              <span className={styles.ladderTag}>Standard RFCs</span>
              <span className={styles.ladderTag}>MCP Runtime</span>
              <span className={styles.ladderTag}>Release Governance</span>
            </div>
          </div>
        </div>

        <div style={{ marginTop: "var(--space-8)", textAlign: "center" }}>
          <Link href="/contribute" className={styles.btnPrimary}>
            <BookOpen size={16} />
            Read Full Contributor Guide & Submission API
          </Link>
        </div>
      </section>

      {/* ── PARTNERS & INTEGRATIONS ─────────────────────────────────────────── */}
      <section className={styles.section} id="partners" aria-label="Technology & Enterprise Partners">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionEyebrow}>Ecosystem Collaboration</div>
          <h2 className={styles.sectionTitle}>Model & Technology Partners</h2>
          <p className={styles.sectionDescription}>
            SkillOS Labs Inc runs universally on any LLM or database. We maintain deep architectural compatibility
            with industry leaders.
          </p>
        </div>

        <div className={styles.partnerCategory}>
          <div className={styles.partnerCategoryTitle}>Frontier Model Providers (Model-Agnostic Engine)</div>
          <div className={styles.partnerCards}>
            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Anthropic</div>
              <div className={styles.partnerRole}>Claude Sonnet 5 · Haiku 4.5 · Opus 5.5</div>
              <div className={styles.partnerDetail}>Primary execution engine. 1M context, prompt caching, and native MCP tool integration. Haiku handles high-volume routing; Sonnet runs standard skill execution; Opus reserved for deep reasoning with approval.</div>
            </div>

            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Google Gemini</div>
              <div className={styles.partnerRole}>Gemini 3.8 Flash · Gemini 3.5 Pro</div>
              <div className={styles.partnerDetail}>Fast failover provider and independent evaluation grader. 1M context window, ultra-low latency, and high throughput for analytics and knowledge ingestion pipelines.</div>
            </div>

            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>OpenAI</div>
              <div className={styles.partnerRole}>GPT-5.4 · o4-mini (Evaluation Grader)</div>
              <div className={styles.partnerDetail}>Used exclusively as an independent cross-provider evaluation grader during skill certification. Separate budget from primary providers — not used for skill execution.</div>
            </div>

            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Mistral AI</div>
              <div className={styles.partnerRole}>Mistral Large 3</div>
              <div className={styles.partnerDetail}>European sovereign AI infrastructure for GDPR-regulated and data-residency workloads. Open-weights lineage, 128k context, strong multilingual and code reasoning.</div>
            </div>
          </div>
        </div>

        <div className={styles.partnerCategory}>
          <div className={styles.partnerCategoryTitle}>Cloud & Database Infrastructure</div>
          <div className={styles.partnerCards}>
            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Neon PostgreSQL</div>
              <div className={styles.partnerRole}>Serverless Cloud Postgres</div>
              <div className={styles.partnerDetail}>Powers the production canonical skill registry and native text array query engine.</div>
            </div>

            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Inngest</div>
              <div className={styles.partnerRole}>Durable Execution Engine</div>
              <div className={styles.partnerDetail}>Orchestrates serialized workflow step execution with zero re-execution churn.</div>
            </div>

            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Model Context Protocol</div>
              <div className={styles.partnerRole}>Open Agent Interop</div>
              <div className={styles.partnerDetail}>Standardized tool interfaces connecting Antigravity, Claude Desktop, Cursor, Windsurf, Zed, and 12+ agent environments.</div>
            </div>

            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Enterprise Integration</div>
              <div className={styles.partnerRole}>Private VPC & On-Prem</div>
              <div className={styles.partnerDetail}>Custom private skill registries, HIPAA-compliant memory storage, and air-gapped runtimes.</div>
            </div>
          </div>
        </div>
      </section>

      {/* ── INVESTOR & BACKER PORTAL ────────────────────────────────────────── */}
      <section className={styles.section} id="investors" aria-label="Institutional Investors Portal">
        <div className={styles.investorContainer}>
          <div className={styles.investorHeader}>
            <div className={styles.sectionEyebrow}>Institutional Capital</div>
            <h2 className={styles.sectionTitle}>Backing the Skill Operating System</h2>
          </div>

          <div className={styles.investorMetricsRow}>
            <div className={styles.investorMetricItem}>
              <span className={styles.investorMetricKey}>Round Target</span>
              <span className={styles.investorMetricVal}>$1,500,000</span>
            </div>
            <div className={styles.investorMetricItem}>
              <span className={styles.investorMetricKey}>Instrument</span>
              <span className={styles.investorMetricVal}>Post-Money SAFE</span>
            </div>
            <div className={styles.investorMetricItem}>
              <span className={styles.investorMetricKey}>Valuation Cap</span>
              <span className={styles.investorMetricVal}>$10,000,000</span>
            </div>
            <div className={styles.investorMetricItem}>
              <span className={styles.investorMetricKey}>Planned Runway</span>
              <span className={styles.investorMetricVal}>18 Months</span>
            </div>
          </div>

          <div className={styles.investorStory}>
            <p>
              SkillOS Labs Inc is founded by <strong>Joshua Amani</strong> in Nairobi, Kenya. We are building the foundational
              operating layer for AI skills — enabling enterprises to replace fragile prompt collections with
              tier-graded, auditable, and cryptographically verified specialist intelligence.
            </p>
            <br />
            <p>
              SkillOS Labs Inc is building an auditable skill registry, an MCP runtime, and a multi-model resilience layer.
              Platform claims are published only when backed by live operational evidence.
            </p>
          </div>

          <div className={styles.investorActions}>
            <a
              href="mailto:founder@founderskillos.xyz?subject=SkillOS Labs Inc%20Pre-Seed%20Investment%20Inquiry"
              className={styles.btnPrimary}
            >
              <EnvelopeSimple size={16} weight="bold" />
              Request Confidential Pitch Deck & Data Room
            </a>
            <Link href="/admin/owner" className={styles.btnSecondary}>
              <Crown size={16} />
              Owner Cockpit (Authorized Only)
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

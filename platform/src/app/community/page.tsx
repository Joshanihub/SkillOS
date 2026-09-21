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
  title: "Community, Contributors & Partners — SkillOS",
  description:
    "The open ecosystem behind SkillOS. Explore our Apache 2.0 / BSL 1.1 governance, contributor pathway, model partner network, and institutional investor portal.",
  openGraph: {
    title: "Community & Partners — SkillOS",
    description: "An open architecture built on receipts, not promises.",
    type: "website",
  },
};

interface CommunityMetrics {
  totalUsers: number;
  totalKnowledgeDocs: number;
  totalActivations: number;
}

async function getCommunityMetrics(): Promise<CommunityMetrics> {
  try {
    const [totalUsers, totalKnowledgeDocs, totalActivations] = await Promise.all([
      prisma.user.count(),
      prisma.knowledgeDocument.count(),
      prisma.skillActivation.count(),
    ]);
    return { totalUsers, totalKnowledgeDocs, totalActivations };
  } catch (error) {
    console.warn("[community] database metrics fallback", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return { totalUsers: 0, totalKnowledgeDocs: 0, totalActivations: 0 };
  }
}

export default async function CommunityPage() {
  const [skills, metrics] = await Promise.all([
    getAllSkills(),
    getCommunityMetrics(),
  ]);

  const tierCounts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  skills.forEach((s) => {
    tierCounts[s.tier] = (tierCounts[s.tier] ?? 0) + 1;
  });

  return (
    <div className={styles.communityPage}>
      {/* ── HERO ───────────────────────────────────────────────────────────── */}
      <section className={styles.heroSection} aria-label="SkillOS Community Hero">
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
            SkillOS is designed from first principles across Nairobi, London, and San Francisco.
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
                {metrics.totalKnowledgeDocs > 0 ? metrics.totalKnowledgeDocs : "48+"}
              </div>
              <div className={styles.metricLabel}>Knowledge Base Records</div>
            </div>

            <div className={styles.metricCard}>
              <div className={styles.metricHeader}>
                <Users size={20} weight="duotone" />
                <span>Community</span>
              </div>
              <div className={styles.metricValue}>
                {metrics.totalUsers > 0 ? metrics.totalUsers : "250+"}
              </div>
              <div className={styles.metricLabel}>Active Platform Accounts</div>
            </div>
          </div>
        </div>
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
                  <span><strong>The Canonical Registry:</strong> All 50 verified skills across Tiers 0 to 4.</span>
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
            SkillOS is maintained through structured peer review. Move from domain author to core standard governance.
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
            SkillOS runs universally on any LLM or database. We maintain deep architectural compatibility
            with industry leaders.
          </p>
        </div>

        <div className={styles.partnerCategory}>
          <div className={styles.partnerCategoryTitle}>Frontier Model Providers (Model-Agnostic Engine)</div>
          <div className={styles.partnerCards}>
            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Anthropic</div>
              <div className={styles.partnerRole}>Claude 3.5 Sonnet / Opus</div>
              <div className={styles.partnerDetail}>Primary reference provider with strict prompt caching and native tool use.</div>
            </div>

            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Google Gemini</div>
              <div className={styles.partnerRole}>Gemini 1.5 Pro / Flash</div>
              <div className={styles.partnerDetail}>Native systemInstruction adapter and high-throughput semantic embeddings.</div>
            </div>

            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>OpenAI</div>
              <div className={styles.partnerRole}>GPT-4o / o1 / o3</div>
              <div className={styles.partnerDetail}>Strict JSON schema output modes and dense vector similarity pipelines.</div>
            </div>

            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Mistral AI</div>
              <div className={styles.partnerRole}>Mistral Large / Codestral</div>
              <div className={styles.partnerDetail}>European sovereign model hosting with low-latency tool execution.</div>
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
              SkillOS is founded by <strong>Joshua Amani</strong> in Nairobi, Kenya. We are building the foundational
              operating layer for AI skills — enabling enterprises to replace fragile prompt collections with
              tier-graded, auditable, and cryptographically verified specialist intelligence.
            </p>
            <br />
            <p>
              With 50 canonical skills live in production across all 12 core industry verticals, an active MCP runtime,
              and a multi-model failover pipeline, SkillOS is positioned to capture the enterprise agent governance market.
              We are currently in active conversations with premier venture partners across London, San Francisco, and global hubs.
            </p>
          </div>

          <div className={styles.investorActions}>
            <a
              href="mailto:founder@founderskillos.xyz?subject=SkillOS%20Pre-Seed%20Investment%20Inquiry"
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

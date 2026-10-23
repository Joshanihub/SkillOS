import type { Metadata } from "next";
import Link from "next/link";
import styles from "./Community.module.css";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";
import { toPublicCommunityAggregate } from "@/lib/community-public-aggregates";
import {
  CheckCircle,
  GitBranch,
  Lightning,
  Scales,
  ArrowRight,
  Code,
  TreeStructure,
  Users,
  EnvelopeSimple,
  BookOpen,
  Database,
} from "@phosphor-icons/react/dist/ssr";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Community & Project Status — SkillOS Labs Inc",
  description: "Browse SkillOS registry entries, contribution guidance, and current project information.",
  openGraph: {
    title: "Community & Project Status — SkillOS Labs Inc",
    description: "Browse the SkillOS registry and contribution guidance.",
    type: "website",
  },
};

interface CommunityActivity {
  available: boolean;
  featuredSkills: Array<{ skillName: string; displayName: string; activations: number }>;
  recentSkills: Array<{ skillName: string; displayName: string; version: string; createdAt: Date }>;
}

interface CommunityMetrics {
  available: boolean;
  registeredAccounts: number | null;
  knowledgeRecordsWithSourceUrl: number | null;
  recentSkillActivations: number | null;
  approvedSubmissions: number | null;
}

const RECENT_ACTIVITY_WINDOW_DAYS = 7;
const DAY_IN_MS = 24 * 60 * 60 * 1_000;
const COMMUNITY_LIST_LIMIT = 5;

async function getCommunityMetrics(at: Date): Promise<CommunityMetrics> {
  const activitySince = new Date(at.getTime() - RECENT_ACTIVITY_WINDOW_DAYS * DAY_IN_MS);
  try {
    const [registeredAccounts, knowledgeRecordsWithSourceUrl, recentSkillActivations, approvedSubmissions] = await Promise.all([
      prisma.user.count(),
      prisma.knowledgeDocument.count({ where: { url: { not: null } } }),
      prisma.skillActivation.count({ where: { createdAt: { gte: activitySince } } }),
      prisma.contribution.count({ where: { status: "approved" } }),
    ]);
    return {
      available: true,
      registeredAccounts: toPublicCommunityAggregate(registeredAccounts),
      knowledgeRecordsWithSourceUrl: toPublicCommunityAggregate(knowledgeRecordsWithSourceUrl),
      recentSkillActivations: toPublicCommunityAggregate(recentSkillActivations),
      approvedSubmissions: toPublicCommunityAggregate(approvedSubmissions),
    };
  } catch (error) {
    console.warn("[community] aggregate metrics unavailable", error instanceof Error ? error.name : "unknown");
    return {
      available: false,
      registeredAccounts: null,
      knowledgeRecordsWithSourceUrl: null,
      recentSkillActivations: null,
      approvedSubmissions: null,
    };
  }
}

async function getCommunityActivity(at: Date): Promise<CommunityActivity> {
  const activitySince = new Date(at.getTime() - RECENT_ACTIVITY_WINDOW_DAYS * DAY_IN_MS);
  try {
    const [activationGroups, recentSkills] = await Promise.all([
      prisma.skillActivation.groupBy({
        by: ["skillName"],
        where: { createdAt: { gte: activitySince } },
        _count: { skillName: true },
        orderBy: { _count: { skillName: "desc" } },
        take: COMMUNITY_LIST_LIMIT,
      }),
      prisma.skill.findMany({
        where: { featureFlag: true, status: { not: "deprecated" } },
        select: { skillName: true, displayName: true, version: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: COMMUNITY_LIST_LIMIT,
      }),
    ]);
    const visibleActivationGroups = activationGroups.filter((group) =>
      toPublicCommunityAggregate(group._count.skillName) !== null
    );
    const featuredRecords = await prisma.skill.findMany({
      where: {
        featureFlag: true,
        status: { not: "deprecated" },
        skillName: { in: visibleActivationGroups.map((group) => group.skillName) },
      },
      select: { skillName: true, displayName: true },
    });
    const featuredByName = new Map(featuredRecords.map((skill) => [skill.skillName, skill]));

    return {
      available: true,
      featuredSkills: visibleActivationGroups.flatMap((group) => {
        const skill = featuredByName.get(group.skillName);
        return skill ? [{ ...skill, activations: group._count.skillName }] : [];
      }),
      recentSkills,
    };
  } catch (error) {
    console.warn("[community] activity data unavailable", error instanceof Error ? error.name : "unknown");
    return { available: false, featuredSkills: [], recentSkills: [] };
  }
}

export default async function CommunityPage() {
  const now = new Date();
  const [skills, metrics, activity] = await Promise.all([
    getAllSkills(),
    getCommunityMetrics(now),
    getCommunityActivity(now),
  ]);
  const domainCount = new Set(skills.map((skill) => skill.domain?.trim()).filter(Boolean)).size;

  return (
    <div className={styles.communityPage}>
      {/* ── HERO ───────────────────────────────────────────────────────────── */}
      <section className={styles.heroSection} aria-label="SkillOS Labs Inc Community Hero">
        <div className={styles.heroContent}>
          <div className={styles.eyebrow}>
            Registry · Contribution Guidance · Project Status
          </div>

          <h1 className={styles.heroTitle}>
            A registry and runtime<br />
            <em>under active development.</em>
          </h1>

          <p className={styles.heroSubtitle}>
            SkillOS Labs Inc is building a structured skill registry, execution runtime, and web platform.
            This page reports registry entries and links to contribution guidance; it does not imply vendor partnerships,
            certifications, or production service commitments.
          </p>

          <div className={styles.heroActions}>
            <Link href="/contribute" className={styles.btnPrimary}>
              Contribute a Skill (SDS v1.1)
              <ArrowRight size={16} weight="bold" />
            </Link>
            <Link href="/docs" className={styles.btnSecondary}>
              Read Platform Documentation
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
              <div className={styles.metricLabel}>Registry entries returned</div>
            </div>

            <div className={styles.metricCard}>
              <div className={styles.metricHeader}>
                <Database size={20} weight="duotone" />
                <span>Domains</span>
              </div>
              <div className={styles.metricValue}>{domainCount}</div>
              <div className={styles.metricLabel}>Domains represented in returned entries</div>
            </div>

            <div className={styles.metricCard}>
              <div className={styles.metricHeader}>
                <Users size={20} weight="duotone" />
                <span>Accounts</span>
              </div>
              <div className={styles.metricValue}>{metrics.available ? metrics.registeredAccounts ?? "—" : "—"}</div>
              <div className={styles.metricLabel}>{metrics.available ? "Registered accounts; counts under 5 are hidden" : "Database metrics are unavailable"}</div>
            </div>

            <div className={styles.metricCard}>
              <div className={styles.metricHeader}>
                <Database size={20} weight="duotone" />
                <span>Knowledge</span>
              </div>
              <div className={styles.metricValue}>{metrics.available ? metrics.knowledgeRecordsWithSourceUrl ?? "—" : "—"}</div>
              <div className={styles.metricLabel}>{metrics.available ? "Records with a source URL; counts under 5 are hidden" : "Database metrics are unavailable"}</div>
            </div>

            <div className={styles.metricCard}>
              <div className={styles.metricHeader}>
                <Lightning size={20} weight="duotone" />
                <span>Usage</span>
              </div>
              <div className={styles.metricValue}>{metrics.available ? metrics.recentSkillActivations ?? "—" : "—"}</div>
              <div className={styles.metricLabel}>{metrics.available ? "Skill activation events in the last 7 days; counts under 5 are hidden" : "Database metrics are unavailable"}</div>
            </div>

            <div className={styles.metricCard}>
              <div className={styles.metricHeader}>
                <CheckCircle size={20} weight="duotone" />
                <span>Contributions</span>
              </div>
              <div className={styles.metricValue}>{metrics.available ? metrics.approvedSubmissions ?? "—" : "—"}</div>
              <div className={styles.metricLabel}>{metrics.available ? "Approved submissions; counts under 5 are hidden" : "Database metrics are unavailable"}</div>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="community-activity-heading">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionEyebrow}>Registry updates</div>
          <h2 id="community-activity-heading" className={styles.sectionTitle}>Recently added registry entries</h2>
          <p className={styles.sectionDescription}>Entries are ordered by database record creation time and read from visible database records. Packaged registry files are shown in the registry count above, not in this database activity list. This list does not report usage or contributor identities.</p>
        </div>
        {!activity.available ? (
          <p className="card">Recent registry entries are temporarily unavailable.</p>
        ) : (
          <div className={styles.partnerCards}>
            <article className={styles.partnerCard}>
              <h3>Skills with at least five activations this week</h3>
              {activity.featuredSkills.length === 0 ? <p>No skill has reached the public activity threshold in the last seven days.</p> : <ul>{activity.featuredSkills.map((skill) => <li key={skill.skillName}><Link href={`/skills/${skill.skillName.replace(/_/g, "-")}`}>{skill.displayName}</Link> · {skill.activations} activation events</li>)}</ul>}
            </article>
            <article className={styles.partnerCard}>
              <h3>Recent registry additions</h3>
              {activity.recentSkills.length === 0 ? <p>No visible database-backed registry entries are available yet.</p> : <ul>{activity.recentSkills.map((skill) => <li key={skill.skillName}><Link href={`/skills/${skill.skillName.replace(/_/g, "-")}`}>{skill.displayName}</Link> · v{skill.version}</li>)}</ul>}
            </article>
          </div>
        )}
      </section>

      {/* ── LICENSE SCOPE ────────────────────────────────────────────────────── */}
      <section className={styles.section} id="governance" aria-label="Repository license information">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionEyebrow}>License information</div>
          <h2 className={styles.sectionTitle}>Check the license for each component</h2>
          <p className={styles.sectionDescription}>
            The repository scope notice identifies component licenses. The platform license parameters are marked as a legal-review draft;
            do not treat them as approved terms.
          </p>
        </div>

        <div className={styles.licenseGrid}>
          <div className={`${styles.licenseCard} ${styles.licenseCardActive}`}>
            <div>
              <div className={`${styles.licenseBadge} ${styles.badgeApache}`}>
                <Code size={14} weight="bold" />
                Apache License 2.0
              </div>
              <h3 className={styles.licenseTitle}>Standard, registry, runtime, and CLI</h3>
              <p className={styles.licenseDescription}>
                The repository scope notice lists the standard, skill creator, DCS, registry, runtime, and CLI under Apache 2.0.
                Use the license files in the component you work with.
              </p>
            </div>
            <Link href="https://github.com/Joshanihub/SkillOS" target="_blank" className={styles.btnSecondary}>
              <GitBranch size={16} />
              Read repository license scope
            </Link>
          </div>

          <div className={styles.licenseCard}>
            <div>
              <div className={`${styles.licenseBadge} ${styles.badgeBsl}`}>
                <Scales size={14} weight="bold" />
                Platform license status
              </div>
              <h3 className={styles.licenseTitle}>Pending legal approval</h3>
              <p className={styles.licenseDescription}>
                The platform license file has unfilled parameters. The accompanying status document says the draft is not approved or enforceable.
                Confirm licensing with qualified counsel before relying on it.
              </p>
            </div>
            <Link href="https://github.com/Joshanihub/SkillOS/blob/main/platform/LICENSE-BSL-PARAMETERS.md" target="_blank" className={styles.btnSecondary}>
              Read platform license status
            </Link>
          </div>
        </div>
      </section>

      {/* ── CONTRIBUTOR LADDER ──────────────────────────────────────────────── */}
      <section className={styles.section} id="contribute" aria-label="Contributor Ladder">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionEyebrow}>Contribute</div>
          <h2 className={styles.sectionTitle}>Use the current submission guide</h2>
          <p className={styles.sectionDescription}>
            Follow the repository contribution instructions for the applicable component. Submission, review, and publication are subject to maintainer review.
          </p>
        </div>

        <div className={styles.ladderGrid}>
          <div className={styles.ladderStep}>
            <div className={styles.ladderStepNum}>STEP 01</div>
            <h3 className={styles.ladderTitle}>Prepare</h3>
            <p className={styles.ladderDesc}>
              Read the contribution guide and use the skill format and validation checks documented for the registry.
            </p>
            <div className={styles.ladderTags}>
              <span className={styles.ladderTag}>Contribution guide</span>
              <span className={styles.ladderTag}>Skill format</span>
            </div>
          </div>

          <div className={styles.ladderStep}>
            <div className={styles.ladderStepNum}>STEP 02</div>
            <h3 className={styles.ladderTitle}>Submit for review</h3>
            <p className={styles.ladderDesc}>
              Use the submission path described by the guide. Validation checks can detect specified issues but do not prove that a skill is safe or correct.
            </p>
            <div className={styles.ladderTags}>
              <span className={styles.ladderTag}>Validation</span>
              <span className={styles.ladderTag}>Maintainer review</span>
            </div>
          </div>

          <div className={styles.ladderStep}>
            <div className={styles.ladderStepNum}>STEP 03</div>
            <h3 className={styles.ladderTitle}>Publication</h3>
            <p className={styles.ladderDesc}>
              Accepted contributions may be published after review. Publication timing and inclusion are not guaranteed.
            </p>
            <div className={styles.ladderTags}>
              <span className={styles.ladderTag}>Reviewed changes</span>
              <span className={styles.ladderTag}>Published registry</span>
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

      {/* ── EXTERNAL SERVICES ────────────────────────────────────────────────── */}
      <section className={styles.section} id="services" aria-label="External service configuration">
        <div className={styles.sectionHeader}>
          <div className={styles.sectionEyebrow}>External services</div>
          <h2 className={styles.sectionTitle}>Availability depends on deployment configuration</h2>
          <p className={styles.sectionDescription}>
            This page does not claim vendor partnerships or that a particular model, database, or integration is enabled.
            Check current documentation and service status for deployment-specific availability.
          </p>
        </div>

        <div className={styles.partnerCategory}>
          <div className={styles.partnerCategoryTitle}>Where to check</div>
          <div className={styles.partnerCards}>
            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Runtime and MCP</div>
              <div className={styles.partnerRole}>Documentation</div>
              <div className={styles.partnerDetail}>Transport, tools, authorization, and runtime requirements are described in the current developer documentation.</div>
              <Link href="/docs/mcp">Read MCP documentation</Link>
            </div>
            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Service status</div>
              <div className={styles.partnerRole}>Live endpoint</div>
              <div className={styles.partnerDetail}>The health endpoint reports the checks available to the current deployment. A successful response does not prove every authenticated feature works.</div>
              <Link href="/api/health" target="_blank">View health endpoint</Link>
            </div>
            <div className={styles.partnerCard}>
              <div className={styles.partnerName}>Commercial and compliance terms</div>
              <div className={styles.partnerRole}>Not published as commitments</div>
              <div className={styles.partnerDetail}>Hosting, support levels, certifications, and data-residency commitments require verification and a separate written agreement where applicable.</div>
            </div>
          </div>
        </div>
      </section>

      {/* ── PROJECT INQUIRIES ────────────────────────────────────────────────── */}
      <section className={styles.section} id="inquiries" aria-label="Project inquiries">
        <div className={styles.investorContainer}>
          <div className={styles.investorHeader}>
            <div className={styles.sectionEyebrow}>Project inquiries</div>
            <h2 className={styles.sectionTitle}>Contact SkillOS Labs Inc</h2>
          </div>

          <div className={styles.investorStory}>
            <p>
              Contact us for current information about the project, contribution process, or commercial discussions.
            </p>
          </div>

          <div className={styles.investorActions}>
            <a
              href="mailto:founder@founderskillos.xyz?subject=SkillOS%20project%20inquiry"
              className={styles.btnPrimary}
            >
              <EnvelopeSimple size={16} weight="bold" />
              Email the project contact
            </a>
            <Link href="/contact" className={styles.btnSecondary}>
              Contact form
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

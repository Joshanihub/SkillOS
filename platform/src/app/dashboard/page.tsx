import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  Brain,
  Cpu,
  CreditCard,
  Database,
  FileCode,
  Key,
  MagnifyingGlass,
  Microphone,
  PuzzlePiece,
  Robot,
  Scales,
  ShieldCheck,
  Sparkle,
  UploadSimple,
  UsersThree,
  Wrench,
} from "@phosphor-icons/react/dist/ssr";


export const dynamic = "force-dynamic";
import styles from "./Dashboard.module.css";
import { OnboardingChecklist } from "./OnboardingChecklist";
import { WhatsNew } from "@/components/WhatsNew";
import { DEFAULT_QUOTAS, type Plan } from "@/lib/entitlements";
import { getAggregatedDashboardUsage } from "@/lib/aggregated-stats";
import { getAllSkills } from "@/lib/skill-reader";
import { summarizeSkillCatalog } from "@/lib/catalog-summary";

export const metadata: Metadata = { title: "Dashboard — SkillOS Labs Inc" };

export default async function DashboardPage() {
  const session = await auth();
  if (!session) redirect("/login?from=/dashboard");

  const { user } = session;
  const plan = user.plan ?? "free";
  const orgId = user.orgId ?? null;
  const [dashboardData, allSkills] = await Promise.all([
    loadDashboardData(user.id, plan, orgId),
    getAllSkills().catch(() => []),
  ]);
  const catalogSummary = summarizeSkillCatalog(allSkills);

  // Detect first-time user: account has no activations and no API keys, or created within last 24 hours without activations
  const userRecord = await prisma.user.findUnique({
    where: { id: user.id },
    select: { createdAt: true }
  });
  const isFirstTimeUser =
    !dashboardData ||
    (dashboardData.activatedSkillCount === 0 && !dashboardData.onboarding?.apiKeyCreated && !dashboardData.onboarding?.registryOpened) ||
    (userRecord?.createdAt
      ? (Date.now() - new Date(userRecord.createdAt).getTime()) < 24 * 60 * 60 * 1000 && dashboardData.activatedSkillCount === 0
      : false);

  const greeting = isFirstTimeUser
    ? "Welcome"
    : `Welcome back${user.name ? `, ${user.name.split(" ")[0]}` : ""}`;

  const allOnboardingCompleted = Boolean(
    dashboardData?.onboarding &&
    dashboardData.onboarding.apiKeyCreated &&
    dashboardData.onboarding.registryOpened &&
    dashboardData.onboarding.skillActivated
  );

  return (
    <div className="container section">
      <WhatsNew />
      <div className={styles.dashboardHeader}>
        <div>
          <h1>
            {greeting}
          </h1>
          <div className={styles.userBadges}>
            <span className={`badge badge--${plan} ${styles.planBadge}`}>{plan}</span>
            {user.orgSlug && <span className={styles.orgBadge}>@{user.orgSlug}</span>}
          </div>
        </div>
        <div className={styles.headerActions}>
          <Link href="/studio" className="btn btn--primary" id="dashboard-studio-btn">Record a Skill</Link>
          <Link href="/skills" className="btn btn--secondary">Browse Skills</Link>
        </div>
      </div>

      {dashboardData?.onboarding && !dashboardData.onboarding.dismissed && !allOnboardingCompleted && (
        <OnboardingChecklist
          apiKeyCreated={dashboardData.onboarding.apiKeyCreated}
          registryOpened={dashboardData.onboarding.registryOpened}
          skillActivated={dashboardData.onboarding.skillActivated}
        />
      )}

      {!dashboardData ? (
        <div className={styles.dataUnavailable} role="status">
          <Wrench size={24} weight="duotone" aria-hidden="true" />
          <div>
            <h2>Usage data is temporarily unavailable</h2>
            <p>Your existing account data has not been changed. Try again shortly; the platform apps below remain available.</p>
          </div>
        </div>
      ) : (
        <div className={styles.quotaGrid}>
          <QuotaCard
            accessLabel="Ordinary Skills"
            used={dashboardData.ordinaryUsed}
            quota={dashboardData.ordinaryQuota}
            resetHours={dashboardData.resetHours}
            canUpgrade={plan === "free"}
          />
          {plan !== "free" ? (
            <QuotaCard
              accessLabel="Premium Skills"
              used={dashboardData.premiumUsed}
              quota={dashboardData.premiumQuota}
              resetHours={dashboardData.resetHours}
            />
          ) : (
            <div className={styles.upgradeCard}>
              <h3>Premium Skills</h3>
              <p>Paid plans are not available for purchase yet. Your free plan stays active.</p>
              <Link href="/pricing" className="btn btn--secondary btn--sm">View plan status</Link>
            </div>
          )}
        </div>
      )}

      <div className={styles.activityLayout}>
        <section className={styles.activitySection} aria-labelledby="platform-apps-heading">
          <h2 id="platform-apps-heading">Platform Apps</h2>
          <div className={styles.appGrid}>
            {getPlatformApps(catalogSummary).map(({ icon: Icon, href, title, description, status }) =>
              status === "available" ? (
                <Link
                  key={href}
                  href={href}
                  className={styles.appCard}
                  id={`dash-nav-${title.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  <Icon className={styles.appIcon} size={26} weight="duotone" aria-hidden="true" />
                  <div className={styles.appTitle}>{title}</div>
                  <p>{description}</p>
                  <span className={styles.appStatus}>Available</span>
                </Link>
              ) : (
                <article key={title} className={`${styles.appCard} ${styles.appCardUnavailable}`} aria-label={`${title}: not available yet`}>
                  <Icon className={styles.appIcon} size={26} weight="duotone" aria-hidden="true" />
                  <div className={styles.appTitle}>{title}</div>
                  <p>{description}</p>
                  <span className={styles.appStatus}>In development</span>
                </article>
              )
            )}
          </div>
        </section>

        <aside className={styles.sidebarSection} aria-labelledby="recent-skills-heading">
          <h2 id="recent-skills-heading">Recent Skills</h2>
          {!dashboardData ? (
            <div className={styles.emptyState}>
              <p>Recent activity could not be loaded.</p>
            </div>
          ) : dashboardData.recentSkills.length > 0 ? (
            <div className={styles.activityList}>
              {dashboardData.recentSkills.map((skill) => (
                <div key={skill.name} className={styles.activityItem}>
                  <div>
                    <div className={styles.activityName}>{skill.name}</div>
                    <div className={styles.activityMeta}>{skill.ago}</div>
                  </div>
                  <span className="badge badge--free">×{skill.count}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <p>No skill activations yet.</p>
              <Link href="/skills" className="btn btn--secondary btn--sm">Browse skills</Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function getPlatformApps(catalogSummary: ReturnType<typeof summarizeSkillCatalog>) {
  return [
    { href: "/dashboard/api-keys", icon: Key, title: "API Keys", description: "Manage programmatic access.", status: "available" },
    { href: "/answers", icon: Sparkle, title: "Answer Studio (Research)", description: "Grounded research engine with web receipts and decision recording.", status: "available" },
    { href: "/marketplace", icon: MagnifyingGlass, title: "Search Skills", description: catalogSummary.description, status: "available" },
    { href: "/dashboard/workflows", icon: Robot, title: "Workflow Drafts", description: "Save automation designs before activation.", status: "available" },
    { href: "/connectors", icon: PuzzlePiece, title: "Connectors", description: "Review supported connection types.", status: "available" },
    { href: "/studio", icon: Microphone, title: "Skill Studio", description: "Record a skill for governance review.", status: "available" },
    { href: "/contribute", icon: UploadSimple, title: "Publish Skill", description: "Validate and publish custom SDS v1.1 skills to the open registry.", status: "available" },
    { href: "/dashboard/subscription", icon: CreditCard, title: "Subscription", description: "Manage subscription plan, invoices, and payment methods.", status: "available" },
    { href: "/dashboard/workforce", icon: UsersThree, title: "AI Workforce", description: "Manage teams, collaborative agents, and pooled resources.", status: "available" },
    { href: "/dashboard/memory", icon: Brain, title: "Memory Layer", description: "Persistent project intelligence and decision context.", status: "available" },
    { href: "/dashboard/judgment", icon: Scales, title: "Judgment Layer", description: "Log AI-assisted decisions and track your judgment vs. AI alignment.", status: "available" },
    { href: "/dashboard/rules", icon: FileCode, title: "Project Rules", description: "Global constraints and .SkillOS Labs Incrules for MCP runtime.", status: "available" },
    { href: "/dashboard/models", icon: Cpu, title: "Model Engine", description: "Multi-provider resilience, routing, and BYOK credentials.", status: "available" },
    { href: "/dashboard/knowledge", icon: Database, title: "Knowledge Engine", description: "Persistent live knowledge ingestion, document store, and grounding.", status: "available" },
    { href: "/dashboard/deployments", icon: ShieldCheck, title: "Deployment Governance", description: "Draft DCS constraints and validate deployment safeguards.", status: "available" },
  ] as const;
}


type DashboardData = {
  ordinaryUsed: number;
  ordinaryQuota: number | null;
  premiumUsed: number;
  premiumQuota: number | null;
  recentSkills: Array<{ name: string; count: number; ago: string }>;
  resetHours: number;
  activatedSkillCount: number;
  onboarding: {
    apiKeyCreated: boolean;
    registryOpened: boolean;
    skillActivated: boolean;
    dismissed: boolean;
  };
};

async function loadDashboardData(userId: string, plan: string, orgId?: string | null): Promise<DashboardData | null> {
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayISO = todayStart.toISOString().split("T")[0];

  try {
    const [usageStats, onboardingProgress] = await Promise.all([
      getAggregatedDashboardUsage(userId, plan, todayISO, orgId),
      prisma.onboardingProgress.findUnique({
        where: { userId },
        select: { apiKeyCreatedAt: true, registryOpenedAt: true, dismissedAt: true },
      }),
    ]);

    return {
      ordinaryUsed: usageStats.ordinaryUsed,
      ordinaryQuota: usageStats.ordinaryQuota,
      premiumUsed: usageStats.premiumUsed,
      premiumQuota: usageStats.premiumQuota,
      recentSkills: usageStats.recentSkills,
      resetHours: usageStats.resetHours,
      activatedSkillCount: usageStats.activatedSkillCount,
      onboarding: {
        apiKeyCreated: onboardingProgress?.apiKeyCreatedAt !== null && onboardingProgress?.apiKeyCreatedAt !== undefined,
        registryOpened: onboardingProgress?.registryOpenedAt !== null && onboardingProgress?.registryOpenedAt !== undefined,
        skillActivated: usageStats.activatedSkillCount > 0,
        dismissed: onboardingProgress?.dismissedAt !== null && onboardingProgress?.dismissedAt !== undefined,
      },
    };
  } catch {
    console.error("[dashboard] Usage data is unavailable.");
    return null;
  }
}

function QuotaCard({
  accessLabel,
  used,
  quota,
  resetHours,
  canUpgrade = false,
}: {
  accessLabel: string;
  used: number;
  quota: number | null;
  resetHours: number;
  canUpgrade?: boolean;
}) {
  const isUnlimited = quota === -1;
  const percentage = quota && quota > 0 ? (used / quota) * 100 : 0;
  const isNearLimit = !isUnlimited && quota !== null && percentage >= 80;

  return (
    <div className={styles.quotaCard}>
      <div className={styles.quotaHeader}>
        <span className={styles.quotaTitle}>{accessLabel}</span>
        <span className={styles.quotaStatus}>{quota === null ? "Policy unavailable" : `${used} / ${isUnlimited ? "Unlimited" : quota}`}</span>
      </div>
      <div className={styles.quotaUsage}>{quota === null ? "—" : <>{Math.round(percentage)}<span>%</span></>}</div>
      <div className={styles.progressBarBg} aria-hidden="true">
        <div
          className={`${styles.progressBarFill} ${percentage >= 100 ? styles["progressBarFill--danger"] : percentage >= 80 ? styles["progressBarFill--warning"] : styles["progressBarFill--safe"]}`}
          style={{ width: isUnlimited || quota === null ? "0%" : `${Math.min(percentage, 100)}%` }}
        />
      </div>
      {isNearLimit && (
        <div className={styles.resetInfo}>
          <span>{percentage >= 100 ? `Limit reached. Resets in ${resetHours}h.` : `${quota - used} remaining. Resets in ${resetHours}h.`}</span>
          {canUpgrade && <Link href="/pricing">View plan status</Link>}
        </div>
      )}
    </div>
  );
}

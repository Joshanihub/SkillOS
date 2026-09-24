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

export const metadata: Metadata = { title: "Dashboard — SkillOS" };

export default async function DashboardPage() {
  const session = await auth();
  if (!session) redirect("/login?from=/dashboard");

  const { user } = session;
  const plan = user.plan ?? "free";
  const dashboardData = await loadDashboardData(user.id, plan);

  return (
    <div className="container section">
      <WhatsNew />
      <div className={styles.dashboardHeader}>
        <div>
          <h1>
            Welcome back{user.name ? `, ${user.name.split(" ")[0]}` : ""}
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

      {dashboardData?.onboarding && !dashboardData.onboarding.dismissed && (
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
            {PLATFORM_APPS.map(({ icon: Icon, href, title, description, status }) =>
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

const PLATFORM_APPS = [
  { href: "/dashboard/api-keys", icon: Key, title: "API Keys", description: "Manage programmatic access.", status: "available" },
  { href: "/answers", icon: Sparkle, title: "Answer Studio (Research)", description: "Grounded research engine with web receipts and decision recording.", status: "available" },
  { href: "/marketplace", icon: MagnifyingGlass, title: "Search Skills", description: "Search and filter 50 verified canonical skills across 5 tiers.", status: "available" },
  { href: "/dashboard/workflows", icon: Robot, title: "Workflow Drafts", description: "Save automation designs before activation.", status: "available" },
  { href: "/connectors", icon: PuzzlePiece, title: "Connectors", description: "Review supported connection types.", status: "available" },
  { href: "/studio", icon: Microphone, title: "Skill Studio", description: "Record a skill for governance review.", status: "available" },
  { href: "/contribute", icon: UploadSimple, title: "Publish Skill", description: "Validate and publish custom SDS v1.1 skills to the open registry.", status: "available" },
  { href: "/dashboard/subscription", icon: CreditCard, title: "Subscription", description: "Manage subscription plan, invoices, and payment methods.", status: "available" },
  { href: "/dashboard/workforce", icon: UsersThree, title: "AI Workforce", description: "Manage teams, collaborative agents, and pooled resources.", status: "available" },
  { href: "/dashboard/memory", icon: Brain, title: "Memory Layer", description: "Persistent project intelligence and decision context.", status: "available" },
  { href: "/dashboard/judgment", icon: Scales, title: "Judgment Layer", description: "Log AI-assisted decisions and track your judgment vs. AI alignment.", status: "available" },
  { href: "/dashboard/rules", icon: FileCode, title: "Project Rules", description: "Global constraints and .skillosrules for MCP runtime.", status: "available" },
  { href: "/dashboard/models", icon: Cpu, title: "Model Engine", description: "Multi-provider resilience, routing, and BYOK credentials.", status: "available" },
  { href: "/dashboard/knowledge", icon: Database, title: "Knowledge Engine", description: "Persistent live knowledge ingestion, document store, and grounding.", status: "available" },
  { href: "/dashboard/deployments", icon: ShieldCheck, title: "Deployment Governance", description: "Draft DCS constraints and validate deployment safeguards.", status: "available" },
] as const;


type DashboardData = {
  ordinaryUsed: number;
  ordinaryQuota: number | null;
  premiumUsed: number;
  premiumQuota: number | null;
  recentSkills: Array<{ name: string; count: number; ago: string }>;
  resetHours: number;
  onboarding: {
    apiKeyCreated: boolean;
    registryOpened: boolean;
    skillActivated: boolean;
    dismissed: boolean;
  };
};

async function loadDashboardData(userId: string, plan: string): Promise<DashboardData | null> {
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayISO = todayStart.toISOString().split("T")[0];

  try {
    const [ordinaryToday, premiumToday, ordinaryPolicy, premiumPolicy, recentActivations, onboardingProgress, activatedSkillCount] = await Promise.all([
      prisma.rateLimitUsage.aggregate({
        where: {
          userId,
          date: todayISO,
          skillAccessLevel: "ordinary",
        },
        _sum: { count: true },
      }),
      plan === "free" ? Promise.resolve(null) : prisma.rateLimitUsage.aggregate({
        where: {
          userId,
          date: todayISO,
          skillAccessLevel: "premium",
        },
        _sum: { count: true },
      }),
      prisma.rateLimitPolicy.findUnique({
        where: { plan_skillAccessLevel: { plan, skillAccessLevel: "ordinary" } },
      }),
      plan === "free"
        ? Promise.resolve(null)
        : prisma.rateLimitPolicy.findUnique({
            where: { plan_skillAccessLevel: { plan, skillAccessLevel: "premium" } },
          }),
      prisma.skillActivation.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 8,
        select: { skillName: true, createdAt: true },
      }),
      prisma.onboardingProgress.findUnique({
        where: { userId },
        select: { apiKeyCreatedAt: true, registryOpenedAt: true, dismissedAt: true },
      }),
      prisma.skillActivation.count({ where: { userId } }),
    ]);

    const skillCounts = recentActivations.reduce<Record<string, { count: number; lastUsed: Date }>>((acc, activation) => {
      if (!acc[activation.skillName]) acc[activation.skillName] = { count: 0, lastUsed: activation.createdAt };
      acc[activation.skillName].count++;
      return acc;
    }, {});
    const nextReset = new Date();
    nextReset.setUTCDate(nextReset.getUTCDate() + 1);
    nextReset.setUTCHours(0, 0, 0, 0);

    return {
      ordinaryUsed: ordinaryToday._sum.count ?? 0,
      ordinaryQuota: ordinaryPolicy?.dailyQuota ?? null,
      premiumUsed: premiumToday?._sum.count ?? 0,
      premiumQuota: premiumPolicy?.dailyQuota ?? null,
      recentSkills: Object.entries(skillCounts)
        .sort(([, left], [, right]) => right.lastUsed.getTime() - left.lastUsed.getTime())
        .slice(0, 5)
        .map(([name, { count, lastUsed }]) => ({
          name: name.replace(/_/g, " ").replace(/\b\w/g, (character) => character.toUpperCase()),
          count,
          ago: formatAgo(lastUsed),
        })),
      resetHours: Math.max(1, Math.ceil((nextReset.getTime() - Date.now()) / 3600000)),
      onboarding: {
        apiKeyCreated: onboardingProgress?.apiKeyCreatedAt !== null && onboardingProgress?.apiKeyCreatedAt !== undefined,
        registryOpened: onboardingProgress?.registryOpenedAt !== null && onboardingProgress?.registryOpenedAt !== undefined,
        skillActivated: activatedSkillCount > 0,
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

function formatAgo(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

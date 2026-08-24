import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
import styles from "./Dashboard.module.css";

export const metadata: Metadata = { title: "Dashboard — SkillOS" };

export default async function DashboardPage() {
  const session = await auth();
  if (!session) redirect("/login?from=/dashboard");

  const { user } = session;

  // ── Real data from Prisma ─────────────────────────────────────────────────

  // Today's date boundary (UTC midnight)
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);

  const todayISO = todayStart.toISOString().split("T")[0]; // "2026-08-04"

  const [ordinaryToday, premiumToday, rateLimitPolicy, recentActivations] =
    await Promise.all([
      prisma.rateLimitUsage.aggregate({
        where: {
          userId:           user.id,
          date:             todayISO,
          skillAccessLevel: "ordinary",
        },
        _sum: { count: true },
      }),
      prisma.rateLimitUsage.aggregate({
        where: {
          userId:           user.id,
          date:             todayISO,
          skillAccessLevel: "premium",
        },
        _sum: { count: true },
      }),
      prisma.rateLimitPolicy.findUnique({
        where: { plan_skillAccessLevel: { plan: user.plan, skillAccessLevel: "ordinary" } },
      }),
      prisma.skillActivation.findMany({
        where:   { userId: user.id },
        orderBy: { createdAt: "desc" },
        take:    8,
        select:  { skillName: true, createdAt: true },
      }),
    ]);

  const ordinaryUsed  = ordinaryToday._sum.count ?? 0;
  const premiumUsed   = premiumToday._sum.count ?? 0;
  const ordinaryQuota = rateLimitPolicy?.dailyQuota ?? 10;
  const premiumPolicy = user.plan !== "free"
    ? await prisma.rateLimitPolicy.findUnique({
        where: { plan_skillAccessLevel: { plan: user.plan, skillAccessLevel: "premium" } },
      })
    : null;
  const premiumQuota = premiumPolicy?.dailyQuota ?? 0;

  const ordinaryPct = ordinaryQuota > 0 ? (ordinaryUsed / ordinaryQuota) * 100 : 0;
  const premiumPct  = premiumQuota > 0 ? (premiumUsed / premiumQuota) * 100 : 0;

  // Compute reset time (next UTC midnight)
  const nextReset = new Date();
  nextReset.setUTCDate(nextReset.getUTCDate() + 1);
  nextReset.setUTCHours(0, 0, 0, 0);
  const resetHours = Math.round((nextReset.getTime() - Date.now()) / 3600000);

  // Group recent activations by skill name
  const skillCounts = recentActivations.reduce<Record<string, { count: number; lastUsed: Date }>>(
    (acc, a) => {
      if (!acc[a.skillName]) acc[a.skillName] = { count: 0, lastUsed: a.createdAt };
      acc[a.skillName].count++;
      if (a.createdAt > acc[a.skillName].lastUsed) acc[a.skillName].lastUsed = a.createdAt;
      return acc;
    },
    {}
  );
  const recentSkills = Object.entries(skillCounts)
    .sort((a, b) => b[1].lastUsed.getTime() - a[1].lastUsed.getTime())
    .slice(0, 5)
    .map(([name, { count, lastUsed }]) => ({
      name:    name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      count,
      ago:     formatAgo(lastUsed),
    }));

  return (
    <div className="container section">
      {/* Header */}
      <div className={styles.dashboardHeader}>
        <div>
          <h1>
            Welcome back{user.name ? `, ${user.name.split(" ")[0]}` : ""}
          </h1>
          <div className={styles.userBadges}>
            <span className={`badge badge--${user.plan} ${styles.planBadge}`}>{user.plan}</span>
            {user.orgSlug && (
              <Link href={`/org/${user.orgSlug}`} className={styles.orgBadge}>
                @{user.orgSlug}
              </Link>
            )}
          </div>
        </div>
        <div className={styles.headerActions}>
          <Link href="/studio" className="btn btn--primary" id="dashboard-studio-btn">Record a Skill</Link>
          <Link href="/skills" className="btn btn--secondary">Browse Skills</Link>
        </div>
      </div>

      <div className={styles.activityLayout}>
        {/* Left Column: Quotas and Upgrades */}
        <div className={styles.activitySection}>
          <div className={styles.quotaGrid}>
            {/* Ordinary Quota */}
            <div className={styles.quotaCard} id="quota-card-ordinary">
              <div className={styles.quotaHeader}>
                <span className={styles.quotaTitle}>Ordinary Skills</span>
                <span className={styles.quotaStatus}>
                  {ordinaryUsed} / {ordinaryQuota === -1 ? "∞" : ordinaryQuota}
                </span>
              </div>
              <div className={styles.quotaUsage}>
                {Math.round(ordinaryPct)}<span>%</span>
              </div>
              <div className={styles.progressBarBg}>
                <div
                  className={`${styles.progressBarFill} ${ordinaryPct >= 100 ? styles["progressBarFill--danger"] : ordinaryPct >= 80 ? styles["progressBarFill--warning"] : styles["progressBarFill--safe"]}`}
                  style={{ width: ordinaryQuota === -1 ? "0%" : `${Math.min(ordinaryPct, 100)}%` }}
                />
              </div>
              {ordinaryPct >= 80 && ordinaryQuota !== -1 && (
                <div className={styles.resetInfo} style={{ marginTop: "var(--space-3)" }}>
                  <span style={{ color: ordinaryPct >= 100 ? "var(--danger)" : "var(--warning)" }}>
                    {ordinaryPct >= 100
                      ? `Limit reached — resets in ${resetHours}h. `
                      : `${ordinaryQuota - ordinaryUsed} remaining. Resets in ${resetHours}h.`}
                  </span>
                  {user.plan === "free" && <Link href="/pricing" style={{ color: "var(--accent)", fontWeight: 600 }}> Upgrade →</Link>}
                </div>
              )}
            </div>

            {/* Premium Quota */}
            {user.plan !== "free" ? (
              <div className={styles.quotaCard} id="quota-card-premium">
                <div className={styles.quotaHeader}>
                  <span className={styles.quotaTitle}>Premium Skills</span>
                  <span className={styles.quotaStatus}>
                    {premiumUsed} / {premiumQuota === -1 ? "∞" : premiumQuota}
                  </span>
                </div>
                <div className={styles.quotaUsage}>
                  {Math.round(premiumPct)}<span>%</span>
                </div>
                <div className={styles.progressBarBg}>
                  <div
                    className={`${styles.progressBarFill} ${premiumPct >= 100 ? styles["progressBarFill--danger"] : premiumPct >= 80 ? styles["progressBarFill--warning"] : styles["progressBarFill--safe"]}`}
                    style={{ width: premiumQuota === -1 ? "0%" : `${Math.min(premiumPct, 100)}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className={styles.upgradeCard}>
                <h3>Premium Skills Locked</h3>
                <p>Premium skills require a Pro plan.</p>
                <Link href="/pricing" className="btn btn--primary btn--sm">Upgrade →</Link>
              </div>
            )}
          </div>
          
          {/* Quick nav cards */}
          <h2>Platform Apps</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "var(--space-4)" }}>
            {[
              { href: "/dashboard/api-keys",     icon: "🔑", title: "API Keys",     desc: "Manage programmatic access"  },
              { href: "/dashboard/subscription",  icon: "💳", title: "Subscription", desc: "Plan, billing, add-ons"      },
              { href: "/dashboard/workflows",     icon: "🤖", title: "Workflows",    desc: "Agentic automation pipelines" },
              { href: "/dashboard/workforce",     icon: "👥", title: "AI Workforce",  desc: "Deploy pre-built agent teams" },
              { href: "/dashboard/memory",        icon: "🧠", title: "Memory Layer",  desc: "Persistent ADRs & project context" },
              { href: "/dashboard/models",        icon: "⚡", title: "Model Engine",  desc: "Multi-model routing & costs" },
              { href: "/dashboard/enterprise",    icon: "🏢", title: "Enterprise SDK", desc: "Residency, SSO & Audit" },
              { href: "/dashboard/judgment",      icon: "⚖️", title: "Judgment Layer",desc: "Risk audit & approval gates"  },
              { href: "/dashboard/rules",         icon: "📜", title: "Project Rules",desc: "Configure project constitution" },
              { href: "/connectors",              icon: "🔌", title: "Connectors",   desc: "Connect your tools"          },
              { href: "/studio",                  icon: "🎙️", title: "Skill Studio", desc: "Record & publish skills"    },
              ...(user.orgId ? [{ href: `/org/${user.orgSlug}`, icon: "🏢", title: "Your Org", desc: "Team management" }] : []),
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="card card--interactive"
                id={`dash-nav-${item.title.toLowerCase().replace(/\s+/g, "-")}`}
              >
                <div style={{ fontSize: "1.5rem", marginBottom: "var(--space-3)" }}>{item.icon}</div>
                <div style={{ fontWeight: 600, fontSize: "var(--text-sm)", marginBottom: "var(--space-1)" }}>{item.title}</div>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>{item.desc}</div>
              </Link>
            ))}
          </div>
        </div>

        {/* Right Sidebar: Recent Activity */}
        <aside className={styles.sidebarSection}>
          <h2>Recent Skills</h2>
          {recentSkills.length > 0 ? (
            <div className={styles.activityList}>
              {recentSkills.map((s) => (
                <div key={s.name} className={styles.activityItem}>
                  <div>
                    <div className={styles.activityName}>{s.name}</div>
                    <div className={styles.activityMeta}>{s.ago}</div>
                  </div>
                  <span className={`badge badge--free`}>×{s.count}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <p>No activations yet today.</p>
              <Link href="/skills" className="btn btn--secondary btn--sm">Browse skills →</Link>
            </div>
          )}
        </aside>
      </div>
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

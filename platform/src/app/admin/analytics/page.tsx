import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";
import styles from "../Admin.module.css";
import analyticsStyles from "./Analytics.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Analytics — SkillOS Admin" };

const ADMIN_NAV = [
  { href: "/admin",             label: "Overview",   icon: "📊" },
  { href: "/admin/skills",      label: "Skills",     icon: "⚡" },
  { href: "/admin/rate-limits", label: "Rate Limits",icon: "🔢" },
  { href: "/admin/review",      label: "PR Review",  icon: "📋" },
  { href: "/admin/analytics",   label: "Analytics",  icon: "📈" },
];

export default async function AnalyticsPage() {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [topSkills, totalActivations, contributionStats, allSkills, recentActivations] =
    await Promise.all([
      // Top 10 most activated skills all-time
      prisma.skillActivation.groupBy({
        by: ["skillName"],
        _count: { skillName: true },
        orderBy: { _count: { skillName: "desc" } },
        take: 10,
      }),
      // Total activations all time
      prisma.skillActivation.count(),
      // Contribution pipeline breakdown
      prisma.contribution.groupBy({
        by: ["status"],
        _count: true,
      }),
      // Skills by tier
      getAllSkills(),
      // Activations in last 7 days
      prisma.skillActivation.count({
        where: { createdAt: { gte: sevenDaysAgo } },
      }),
    ]);

  const tierCounts = [0, 1, 2, 3, 4].map((tier) => ({
    tier,
    count: allSkills.filter((s) => s.tier === tier).length,
  }));

  const contribMap: Record<string, number> = {};
  for (const row of contributionStats) {
    contribMap[row.status as string] = row._count as number;
  }

  return (
    <div className={styles.adminLayout}>
      {/* Sidebar */}
      <aside className={styles.adminSidebar}>
        <p className={styles.sidebarHeader}>Admin</p>
        <nav className={styles.navMenu}>
          {ADMIN_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`${styles.navItem} ${item.href === "/admin/analytics" ? styles.navItemActive : ""}`}
            >
              <span className={styles.navIcon}>{item.icon}</span>
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main */}
      <main className={styles.adminMain}>
        <div className={styles.adminHeader}>
          <div>
            <h1 className={styles.adminTitle}>Analytics</h1>
            <p className={styles.adminSubtitle}>Skill activation trends and contribution pipeline health.</p>
          </div>
        </div>

        {/* ── Summary Stats ────────────────────────────────────────────── */}
        <div className={analyticsStyles.statGrid}>
          <div className={analyticsStyles.stat}>
            <span className={analyticsStyles.statLabel}>Total Activations</span>
            <span className={analyticsStyles.statValue}>{totalActivations.toLocaleString()}</span>
          </div>
          <div className={analyticsStyles.stat}>
            <span className={analyticsStyles.statLabel}>Last 7 Days</span>
            <span className={analyticsStyles.statValue}>{recentActivations.toLocaleString()}</span>
          </div>
          <div className={analyticsStyles.stat}>
            <span className={analyticsStyles.statLabel}>Skills in Registry</span>
            <span className={analyticsStyles.statValue}>{allSkills.length}</span>
          </div>
          <div className={analyticsStyles.stat}>
            <span className={analyticsStyles.statLabel}>Pending Reviews</span>
            <span className={analyticsStyles.statValue}>{contribMap["pending"] ?? 0}</span>
          </div>
        </div>

        <div className={analyticsStyles.twoCol}>
          {/* ── Top Skills ─────────────────────────────────────────────── */}
          <section className={analyticsStyles.panel}>
            <h2 className={analyticsStyles.panelTitle}>Top Skills by Activations</h2>
            {topSkills.length === 0 ? (
              <p className={analyticsStyles.empty}>No activations recorded yet.</p>
            ) : (
              <ol className={analyticsStyles.skillList}>
                {topSkills.map((row, i) => {
                  const count = row._count.skillName;
                  const maxCount = topSkills[0]._count.skillName;
                  const pct = maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
                  return (
                    <li key={row.skillName} className={analyticsStyles.skillRow}>
                      <span className={analyticsStyles.skillRank}>{i + 1}</span>
                      <div className={analyticsStyles.skillBarWrap}>
                        <div className={analyticsStyles.skillName}>
                          {row.skillName.replace(/_/g, " ")}
                        </div>
                        <div className={analyticsStyles.barTrack}>
                          <div
                            className={analyticsStyles.barFill}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <span className={analyticsStyles.skillCount}>{count}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {/* ── Right column ───────────────────────────────────────────── */}
          <div className={analyticsStyles.rightCol}>
            {/* Tier Breakdown */}
            <section className={analyticsStyles.panel}>
              <h2 className={analyticsStyles.panelTitle}>Skills by Tier</h2>
              <div className={analyticsStyles.tierGrid}>
                {tierCounts.map(({ tier, count }) => (
                  <div key={tier} className={analyticsStyles.tierCell}>
                    <span className={analyticsStyles.tierLabel}>Tier {tier}</span>
                    <span className={analyticsStyles.tierCount}>{count}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* Contribution Pipeline */}
            <section className={analyticsStyles.panel}>
              <h2 className={analyticsStyles.panelTitle}>Contribution Pipeline</h2>
              <div className={analyticsStyles.pipelineGrid}>
                {[
                  { key: "pending",            label: "Pending",    color: "var(--accent)" },
                  { key: "approved",           label: "Approved",   color: "#22c55e" },
                  { key: "rejected",           label: "Rejected",   color: "#ef4444" },
                  { key: "changes_requested",  label: "Changes Req",color: "#f59e0b" },
                ].map(({ key, label, color }) => (
                  <div key={key} className={analyticsStyles.pipelineCell}>
                    <span className={analyticsStyles.pipelineLabel}>{label}</span>
                    <span className={analyticsStyles.pipelineCount} style={{ color }}>
                      {contribMap[key] ?? 0}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

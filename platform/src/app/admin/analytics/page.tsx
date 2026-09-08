import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChartBar, ChartLine, ClipboardText, Hash, Lightning, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";
import styles from "../Admin.module.css";
import analyticsStyles from "./Analytics.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Analytics — SkillOS Admin" };

const ADMIN_NAV = [
  { href: "/admin",             label: "Overview",   icon: ChartBar },
  { href: "/admin/skills",      label: "Skills",     icon: Lightning },
  { href: "/admin/rate-limits", label: "Rate Limits",icon: Hash },
  { href: "/admin/review",      label: "PR Review",  icon: ClipboardText },
  { href: "/admin/analytics",   label: "Analytics",  icon: ChartLine },
];

export default async function AnalyticsPage() {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  let topSkills: Array<{ skillName: string; _count: { skillName: number } }> = [];
  let totalActivations = 0;
  let recentActivations = 0;
  let tierCounts = [0, 1, 2, 3, 4].map((tier) => ({ tier, count: 0 }));
  let contributionStats: Array<{ status: string; count: number }> = [];
  let dataAvailable = true;
  try {
    const [activatedSkills, activationCount, contributionGroups, registrySkills, sevenDayActivationCount] = await Promise.all([
      prisma.skillActivation.groupBy({
        by: ["skillName"],
        _count: { skillName: true },
        orderBy: { _count: { skillName: "desc" } },
        take: 10,
      }),
      prisma.skillActivation.count(),
      prisma.contribution.groupBy({ by: ["status"], _count: true }),
      getAllSkills(),
      prisma.skillActivation.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
    ]);
    topSkills = activatedSkills;
    totalActivations = activationCount;
    recentActivations = sevenDayActivationCount;
    tierCounts = tierCounts.map(({ tier }) => ({ tier, count: registrySkills.filter((skill) => skill.tier === tier).length }));
    contributionStats = contributionGroups.map((entry) => ({ status: entry.status, count: entry._count }));
  } catch {
    dataAvailable = false;
    process.stderr.write("[SkillOS Admin] Analytics data is unavailable.\n");
  }

  const contribMap: Record<string, number> = {};
  for (const row of contributionStats) {
    contribMap[row.status] = row.count;
  }

  return (
    <div className={styles.adminLayout}>
      {/* Sidebar */}
      <aside className={styles.adminSidebar}>
        <p className={styles.sidebarHeader}>Admin</p>
        <nav className={styles.navMenu}>
          {ADMIN_NAV.map(({ href, icon: Icon, label }) => (
            <Link
              key={href}
              href={href}
              className={`${styles.navItem} ${href === "/admin/analytics" ? styles.navItemActive : ""}`}
            >
              <span className={styles.navIcon}><Icon size={17} aria-hidden="true" /></span>
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main */}
      <div className={styles.adminMain}>
        <div className={styles.adminHeader}>
          <div>
            <h1 className={styles.adminTitle}>Analytics</h1>
            <p className={styles.adminSubtitle}>Skill activation trends and contribution pipeline health.</p>
            {!dataAvailable && <p className={analyticsStyles.empty} role="status"><WarningCircle size={16} aria-hidden="true" /> Analytics storage is temporarily unavailable. Counts are not being inferred.</p>}
          </div>
        </div>

        {/* ── Summary Stats ────────────────────────────────────────────── */}
        <div className={analyticsStyles.statGrid}>
          <div className={analyticsStyles.stat}>
            <span className={analyticsStyles.statLabel}>Total Activations</span>
            <span className={analyticsStyles.statValue}>{dataAvailable ? totalActivations.toLocaleString() : "—"}</span>
          </div>
          <div className={analyticsStyles.stat}>
            <span className={analyticsStyles.statLabel}>Last 7 Days</span>
            <span className={analyticsStyles.statValue}>{dataAvailable ? recentActivations.toLocaleString() : "—"}</span>
          </div>
          <div className={analyticsStyles.stat}>
            <span className={analyticsStyles.statLabel}>Skills in Registry</span>
            <span className={analyticsStyles.statValue}>{dataAvailable ? tierCounts.reduce((total, tier) => total + tier.count, 0) : "—"}</span>
          </div>
          <div className={analyticsStyles.stat}>
            <span className={analyticsStyles.statLabel}>Pending Reviews</span>
            <span className={analyticsStyles.statValue}>{dataAvailable ? contribMap["pending"] ?? 0 : "—"}</span>
          </div>
        </div>

        <div className={analyticsStyles.twoCol}>
          {/* ── Top Skills ─────────────────────────────────────────────── */}
          <section className={analyticsStyles.panel}>
            <h2 className={analyticsStyles.panelTitle}>Top Skills by Activations</h2>
            {!dataAvailable ? (
              <p className={analyticsStyles.empty}>Top-skill data is temporarily unavailable.</p>
            ) : topSkills.length === 0 ? (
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
              {dataAvailable ? <div className={analyticsStyles.tierGrid}>
                {tierCounts.map(({ tier, count }) => (
                  <div key={tier} className={analyticsStyles.tierCell}>
                    <span className={analyticsStyles.tierLabel}>Tier {tier}</span>
                    <span className={analyticsStyles.tierCount}>{count}</span>
                  </div>
                ))}
              </div> : <p className={analyticsStyles.empty}>Tier data is temporarily unavailable.</p>}
            </section>

            {/* Contribution Pipeline */}
            <section className={analyticsStyles.panel}>
              <h2 className={analyticsStyles.panelTitle}>Contribution Pipeline</h2>
              {dataAvailable ? <div className={analyticsStyles.pipelineGrid}>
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
              </div> : <p className={analyticsStyles.empty}>Contribution data is temporarily unavailable.</p>}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WarningCircle, Scales, Cpu, Buildings, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DEMO_DECISION_IDEMPOTENCY_PREFIX } from "@/lib/decision-accountability";
import { getAllSkills } from "@/lib/skill-reader";
import { ADMIN_NAV } from "../nav";
import styles from "../Admin.module.css";
import analyticsStyles from "./Analytics.module.css";
import AnalyticsCharts from "./AnalyticsCharts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Analytics — SkillOS Labs Inc Admin" };

export default async function AnalyticsPage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session || (session.user.role !== "admin" && session.user.role !== "platform_owner")) redirect("/dashboard");

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  let topSkills: Array<{ skillName: string; _count: { skillName: number } }> = [];
  let totalActivations = 0;
  let recentActivations = 0;
  let tierCounts = [0, 1, 2, 3, 4].map((tier) => ({ tier, count: 0 }));
  let contributionStats: Array<{ status: string; count: number }> = [];

  // Governance & Multi-Model Metrics
  let totalDecisions = 0;
  let alignedDecisions = 0;
  let decisionComparisons = 0;
  let decisionsWithOutcome = 0;
  let activeOrgs = 0;
  let byokKeysCount = 0;

  // Chart data (default 30-day range)
  let activationsByDay: Array<{ date: string; count: number }> = [];
  let modelUsage: Array<{ model: string; count: number }> = [];
  let alignmentByDay: Array<{ date: string; alignmentPct: number }> = [];

  let dataAvailable = true;

  try {
    const [
      activatedSkills,
      activationCount,
      contributionGroups,
      registrySkills,
      sevenDayActivationCount,
      decisionsCount,
      alignedCount,
      comparisonsCount,
      outcomeCount,
      orgsCount,
      byokCount,
      skillActivations,
      aiCallRecords,
      decisionRecords,
    ] = await Promise.all([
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
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } } }),
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, alignedWithAi: true } }),
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, aiRecommendation: { not: null }, alignedWithAi: { not: null } } }),
      prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, outcomeRecordedAt: { not: null } } }),
      prisma.orgAccount.count(),
      prisma.userConnector.count({
        where: { connector: { category: "AI Models" }, revokedAt: null },
      }),
      // Chart data for 30-day range
      prisma.skillActivation.findMany({
        where: { createdAt: { gte: thirtyDaysAgo } },
        select: { createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.aiCallRecord.findMany({
        where: { createdAt: { gte: thirtyDaysAgo } },
        select: { model: true },
      }),
      prisma.decisionRecord.findMany({
        where: {
          createdAt: { gte: thirtyDaysAgo },
          idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } },
          aiRecommendation: { not: null },
          alignedWithAi: { not: null },
        },
        select: { createdAt: true, alignedWithAi: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    topSkills = activatedSkills;
    totalActivations = activationCount;
    recentActivations = sevenDayActivationCount;
    tierCounts = tierCounts.map(({ tier }) => ({
      tier,
      count: registrySkills.filter((skill) => skill.tier === tier).length,
    }));
    contributionStats = contributionGroups.map((entry) => ({ status: entry.status, count: entry._count }));

    totalDecisions = decisionsCount;
    alignedDecisions = alignedCount;
    decisionComparisons = comparisonsCount;
    decisionsWithOutcome = outcomeCount;
    activeOrgs = orgsCount;
    byokKeysCount = byokCount;

    // Process chart data
    activationsByDay = aggregateByDay(skillActivations.map((a) => a.createdAt));

    const modelUsageMap = new Map<string, number>();
    for (const record of aiCallRecords) {
      const count = modelUsageMap.get(record.model) ?? 0;
      modelUsageMap.set(record.model, count + 1);
    }
    modelUsage = Array.from(modelUsageMap.entries())
      .map(([model, count]) => ({ model, count }))
      .sort((a, b) => b.count - a.count);

    const alignmentByDate = new Map<string, { aligned: number; total: number }>();
    for (const record of decisionRecords) {
      const dateKey = record.createdAt.toISOString().split("T")[0];
      const existing = alignmentByDate.get(dateKey) ?? { aligned: 0, total: 0 };
      existing.total += 1;
      if (record.alignedWithAi) {
        existing.aligned += 1;
      }
      alignmentByDate.set(dateKey, existing);
    }

    alignmentByDay = Array.from(alignmentByDate.entries())
      .map(([date, { aligned, total }]) => ({
        date,
        alignmentPct: total > 0 ? (aligned / total) * 100 : 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    dataAvailable = false;
    console.error("[SkillOS Labs Inc Admin] Analytics data is unavailable.\n");
  }

  const contribMap: Record<string, number> = {};
  for (const row of contributionStats) {
    contribMap[row.status] = row.count;
  }

  const alignmentPct = decisionComparisons > 0 ? Math.round((alignedDecisions / decisionComparisons) * 100) : null;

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
              className={`${styles.navLink} ${href === "/admin/analytics" ? styles.navLinkActive : ""}`}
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
            <p className={styles.adminSubtitle}>
              Skill activation trends, decision accountability, and multi-model operational telemetry.
            </p>
            {!dataAvailable && (
              <p className={analyticsStyles.empty} role="status">
                <WarningCircle size={16} aria-hidden="true" /> Analytics storage is temporarily unavailable.
              </p>
            )}
          </div>
          {dataAvailable && (
            <div>
              <a
                href="/api/admin/analytics/data?range=30d&format=csv"
                download
                className="btn btn--secondary"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  fontSize: "var(--text-sm)",
                }}
              >
                <DownloadSimple size={16} weight="bold" aria-hidden="true" />
                Export CSV
              </a>
            </div>
          )}
        </div>

        {/* Interactive Charts */}
        {dataAvailable && (
          <AnalyticsCharts
            activationsByDay={activationsByDay}
            modelUsage={modelUsage}
            alignmentByDay={alignmentByDay}
            initialRange="30d"
          />
        )}

        {/* Summary Stats */}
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
            <span className={analyticsStyles.statLabel}>Consequential Decisions</span>
            <span className={analyticsStyles.statValue}>{dataAvailable ? totalDecisions.toLocaleString() : "—"}</span>
          </div>
          <div className={analyticsStyles.stat}>
            <span className={analyticsStyles.statLabel}>AI/Human Alignment (reported)</span>
            <span className={analyticsStyles.statValue}>{dataAvailable && alignmentPct !== null ? `${alignmentPct}%` : "—"}</span>
            <span className={analyticsStyles.statLabel}>{decisionComparisons > 0 ? `${alignedDecisions} aligned of ${decisionComparisons} records with an AI recommendation` : "No comparable AI recommendations recorded"}</span>
          </div>
        </div>

        <div className={analyticsStyles.twoCol}>
          {/* Top Skills */}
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

          {/* Right column */}
          <div className={analyticsStyles.rightCol}>
            {/* Governance & Team Operations */}
            <section className={analyticsStyles.panel}>
              <h2 className={analyticsStyles.panelTitle}>Governance & Platform Ops</h2>
              {dataAvailable ? (
                <div className={analyticsStyles.pipelineGrid}>
                  <div className={analyticsStyles.pipelineCell}>
                    <span className={analyticsStyles.pipelineLabel}>Outcomes Recorded</span>
                    <span className={analyticsStyles.pipelineCount} style={{ color: "var(--accent)" }}>
                      {decisionsWithOutcome}
                    </span>
                  </div>
                  <div className={analyticsStyles.pipelineCell}>
                    <span className={analyticsStyles.pipelineLabel}>Active Teams</span>
                    <span className={analyticsStyles.pipelineCount} style={{ color: "#3b82f6" }}>
                      {activeOrgs}
                    </span>
                  </div>
                  <div className={analyticsStyles.pipelineCell}>
                    <span className={analyticsStyles.pipelineLabel}>BYOK Model Keys</span>
                    <span className={analyticsStyles.pipelineCount} style={{ color: "#10b981" }}>
                      {byokKeysCount}
                    </span>
                  </div>
                  <div className={analyticsStyles.pipelineCell}>
                    <span className={analyticsStyles.pipelineLabel}>Registry Skills</span>
                    <span className={analyticsStyles.pipelineCount} style={{ color: "var(--text-primary)" }}>
                      {tierCounts.reduce((total, tier) => total + tier.count, 0)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className={analyticsStyles.empty}>Governance data is temporarily unavailable.</p>
              )}
            </section>

            {/* Skills by Tier */}
            <section className={analyticsStyles.panel}>
              <h2 className={analyticsStyles.panelTitle}>Skills by Tier</h2>
              {dataAvailable ? (
                <div className={analyticsStyles.tierGrid}>
                  {tierCounts.map(({ tier, count }) => (
                    <div key={tier} className={analyticsStyles.tierCell}>
                      <span className={analyticsStyles.tierLabel}>Tier {tier}</span>
                      <span className={analyticsStyles.tierCount}>{count}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={analyticsStyles.empty}>Tier data is temporarily unavailable.</p>
              )}
            </section>

            {/* Contribution Pipeline */}
            <section className={analyticsStyles.panel}>
              <h2 className={analyticsStyles.panelTitle}>Contribution Pipeline</h2>
              {dataAvailable ? (
                <div className={analyticsStyles.pipelineGrid}>
                  {[
                    { key: "pending", label: "Pending", color: "var(--accent)" },
                    { key: "approved", label: "Approved", color: "#22c55e" },
                    { key: "rejected", label: "Rejected", color: "#ef4444" },
                    { key: "changes_requested", label: "Changes Req", color: "#f59e0b" },
                  ].map(({ key, label, color }) => (
                    <div key={key} className={analyticsStyles.pipelineCell}>
                      <span className={analyticsStyles.pipelineLabel}>{label}</span>
                      <span className={analyticsStyles.pipelineCount} style={{ color }}>
                        {contribMap[key] ?? 0}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={analyticsStyles.empty}>Contribution data is temporarily unavailable.</p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Aggregate timestamps by day and return an array of { date, count }.
 */
function aggregateByDay(timestamps: Date[]): Array<{ date: string; count: number }> {
  const countsByDate = new Map<string, number>();

  for (const timestamp of timestamps) {
    const dateKey = timestamp.toISOString().split("T")[0]; // YYYY-MM-DD
    const count = countsByDate.get(dateKey) ?? 0;
    countsByDate.set(dateKey, count + 1);
  }

  return Array.from(countsByDate.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));
}


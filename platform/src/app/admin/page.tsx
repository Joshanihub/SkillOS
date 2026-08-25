import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";
import styles from "./Admin.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin — SkillOS" };

const ADMIN_NAV = [
  { href: "/admin",             label: "Overview",    icon: "📊" },
  { href: "/admin/skills",      label: "Skills",      icon: "⚡" },
  { href: "/admin/users",       label: "Users",       icon: "👥" },
  { href: "/admin/rate-limits", label: "Rate Limits", icon: "🔢" },
  { href: "/admin/review",      label: "PR Review",   icon: "📋" },
  { href: "/admin/connectors",  label: "Connectors",  icon: "🔌" },
  { href: "/admin/analytics",   label: "Analytics",   icon: "📈" },
];

export default async function AdminPage() {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const [
    totalUsers,
    subscriptionsByPlan,
    totalActivationsToday,
    pendingReviews,
    recentAudit,
    allSkills,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.subscription.groupBy({
      by: ["plan"],
      _count: true,
    }),
    prisma.skillActivation.count({ where: { createdAt: { gte: today } } }),
    prisma.skillRecording.count({ where: { status: "pending_review" } }),
    prisma.adminAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, action: true, targetType: true, targetId: true, createdAt: true },
    }),
    getAllSkills(),
  ]);

  // Build plan breakdown map
  const planMap: Record<string, number> = { free: 0, pro: 0, team: 0, enterprise: 0 };
  for (const row of subscriptionsByPlan) {
    const plan = row.plan as string;
    if (plan in planMap) planMap[plan] = row._count as number;
  }

  const stats = [
    { label: "Total Users",       value: totalUsers.toLocaleString(), delta: "all time"    },
    { label: "Skills in Registry",value: allSkills.length.toString(), delta: "from registry" },
    { label: "Pending Reviews",   value: pendingReviews.toString(),   delta: "needs action", alert: pendingReviews > 0 },
    { label: "Activations Today", value: totalActivationsToday.toLocaleString(), delta: "today" },
  ];

  return (
    <div className={styles.adminLayout}>
      {/* Sidebar */}
      <aside className={styles.adminSidebar}>
        <div className={styles.sidebarHeader}>
          Admin
        </div>
        <nav className={styles.navMenu}>
          {ADMIN_NAV.map(({ href, label, icon }) => (
            <Link key={href} href={href} className={styles.navLink}>
              <span className={styles.navIcon}>{icon}</span>{label}
              {label === "PR Review" && pendingReviews > 0 && (
                <span className={styles.navBadge}>
                  {pendingReviews}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <div className={styles.adminMain}>
        <h1 className={styles.pageTitle}>Overview</h1>

        {/* Stats row */}
        <div className={styles.statsRow}>
          {stats.map((s) => (
            <div key={s.label} className={styles.statCard} id={`stat-${s.label.toLowerCase().replace(/\s+/g, "-")}`}>
              <div className={styles.statLabel}>
                {s.label}
              </div>
              <div className={`${styles.statValue} ${s.alert ? styles["statValue--alert"] : ""}`}>
                {s.value}
              </div>
              <div className={styles.statDelta}>{s.delta}</div>
            </div>
          ))}
        </div>

        <div className={styles.dashboardGrid}>
          {/* Users by plan */}
          <div className="card">
            <h2 className={styles.cardTitle}>Users by Plan</h2>
            {Object.entries(planMap).map(([plan, count]) => {
              const pct = totalUsers > 0 ? Math.round((count / totalUsers) * 100) : 0;
              return (
                <div key={plan} className={styles.planRow}>
                  <div className={styles.planLabel}>
                    <span className={styles.planName}>{plan}</span>
                    <span className={styles.planStats}>{count.toLocaleString()} ({pct}%)</span>
                  </div>
                  <div className={styles.planBarTrack}>
                    <div className={styles.planBarFill} style={{ width: `${pct}%`, background: plan === "free" ? "var(--surface-3)" : plan === "pro" ? "var(--accent)" : plan === "team" ? "var(--tier-2)" : "var(--tier-4)" }} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Provider Configuration */}
          <div className="card">
            <h2 className={styles.cardTitle}>Provider Configuration</h2>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "var(--space-3) 0" }}>
              <div>
                <div style={{ fontWeight: 600 }}>Tavily Research API</div>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>Used for Answer Studio research queries</div>
              </div>
              <div>
                {process.env.TAVILY_API_KEY ? (
                  <span className="badge badge--stable">Configured</span>
                ) : (
                  <span className="badge" style={{ background: "#EF444420", color: "#EF4444", borderColor: "#EF444440" }}>Missing Key</span>
                )}
              </div>
            </div>
          </div>

          {/* Audit log */}
          <div className="card">
            <div className={styles.cardHeader}>
              <h2>Recent Actions</h2>

            </div>
            {recentAudit.length > 0 ? (
              <div className={styles.auditList}>
                {recentAudit.map((log) => (
                  <div key={log.id} className={styles.auditItem}>
                    <div className={styles.auditAction}>
                      {log.action}
                    </div>
                    <div className={styles.auditMeta}>
                      {log.targetType}: {log.targetId} · {formatAgo(log.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className={styles.emptyState}>No recent actions.</p>
            )}
          </div>
        </div>

        {/* Quick actions */}
        <div className="card">
          <h2 className={styles.cardTitle}>Quick Actions</h2>
          <div className={styles.actionGroup}>
            <Link href="/admin/skills"      className="btn btn--secondary" id="admin-manage-skills">Manage Skills</Link>
            <Link href="/admin/review"      className="btn btn--primary"   id="admin-review-prs">
              Review PRs {pendingReviews > 0 && `(${pendingReviews})`}
            </Link>
            <Link href="/admin/rate-limits" className="btn btn--secondary" id="admin-rate-limits">Edit Rate Limits</Link>
          </div>
        </div>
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

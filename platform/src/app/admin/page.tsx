import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ChartBar, ChartLine, ClipboardText, Hash, Lightning, Scales } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";
import styles from "./Admin.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin — SkillOS" };

const ADMIN_NAV = [
  { href: "/admin",             label: "Overview",    icon: ChartBar },
  { href: "/admin/skills",      label: "Skills",      icon: Lightning },
  { href: "/admin/rate-limits", label: "Rate Limits", icon: Hash },
  { href: "/admin/review",      label: "PR Review",   icon: ClipboardText },
  { href: "/admin/analytics",   label: "Analytics",   icon: ChartLine },
  { href: "/admin/decisions",   label: "Decisions",   icon: Scales },
];

export default async function AdminPage() {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  let totalUsers = 0;
  let subscriptionsByPlan: Array<{ plan: string; count: number }> = [];
  let totalActivationsToday = 0;
  let pendingReviews = 0;
  let recentAudit: Array<{ id: string; action: string; targetType: string; targetId: string; createdAt: Date }> = [];
  let skillCount = 0;
  let dataAvailable = true;

  try {
    const [registeredUsers, subscriptionGroups, activationsToday, recordingsPendingReview, auditEntries, registrySkills] = await Promise.all([
      prisma.user.count(),
      prisma.subscription.groupBy({ by: ["plan"], _count: true }),
      prisma.skillActivation.count({ where: { createdAt: { gte: today } } }),
      prisma.skillRecording.count({ where: { status: "pending_review" } }),
      prisma.adminAuditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, action: true, targetType: true, targetId: true, createdAt: true },
      }),
      getAllSkills(),
    ]);
    totalUsers = registeredUsers;
    subscriptionsByPlan = subscriptionGroups.map((entry) => ({ plan: entry.plan, count: entry._count }));
    totalActivationsToday = activationsToday;
    pendingReviews = recordingsPendingReview;
    recentAudit = auditEntries;
    skillCount = registrySkills.length;
  } catch {
    dataAvailable = false;
    process.stderr.write("[SkillOS Admin] Dashboard data is unavailable.\n");
  }

  // Build plan breakdown map
  const planMap: Record<string, number> = { free: 0, pro: 0, team: 0, enterprise: 0 };
  for (const row of subscriptionsByPlan) {
    if (row.plan in planMap) planMap[row.plan] = row.count;
  }

  const stats = [
    { label: "Total Users",       value: dataAvailable ? totalUsers.toLocaleString() : "—", delta: dataAvailable ? "all time" : "unavailable" },
    { label: "Skills in Registry",value: dataAvailable ? skillCount.toString() : "—", delta: dataAvailable ? "from registry" : "unavailable" },
    { label: "Pending Reviews",   value: dataAvailable ? pendingReviews.toString() : "—", delta: dataAvailable ? "needs action" : "unavailable", alert: dataAvailable && pendingReviews > 0 },
    { label: "Activations Today", value: dataAvailable ? totalActivationsToday.toLocaleString() : "—", delta: dataAvailable ? "today" : "unavailable" },
  ];

  return (
    <div className={styles.adminLayout}>
      {/* Sidebar */}
      <aside className={styles.adminSidebar}>
        <div className={styles.sidebarHeader}>
          Admin
        </div>
        <nav className={styles.navMenu}>
          {ADMIN_NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={styles.navLink}>
              <span className={styles.navIcon}><Icon size={17} aria-hidden="true" /></span>{label}
              {label === "PR Review" && dataAvailable && pendingReviews > 0 && (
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
        {!dataAvailable && <p className={styles.emptyState} role="status">Administrative data is temporarily unavailable. No count is being inferred.</p>}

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
            {dataAvailable ? Object.entries(planMap).map(([plan, count]) => {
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
            }) : <p className={styles.emptyState}>Subscription data is temporarily unavailable.</p>}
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
            {!dataAvailable ? (
              <p className={styles.emptyState}>Audit data is temporarily unavailable.</p>
            ) : recentAudit.length > 0 ? (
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
              Review PRs {dataAvailable && pendingReviews > 0 && `(${pendingReviews})`}
            </Link>
            <Link href="/admin/rate-limits" className="btn btn--secondary" id="admin-rate-limits">Edit Rate Limits</Link>
            <Link href="/admin/decisions" className="btn btn--secondary" id="admin-decision-accountability">Decision Accountability</Link>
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

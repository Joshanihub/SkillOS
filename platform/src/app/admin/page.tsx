import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";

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
    <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", minHeight: "calc(100vh - 64px)" }}>
      {/* Sidebar */}
      <aside style={{ background: "var(--surface-1)", borderRight: "1px solid var(--surface-2)", padding: "var(--space-6)", position: "sticky", top: 64, height: "calc(100vh - 64px)", overflowY: "auto" }}>
        <div style={{ fontWeight: 700, fontSize: "var(--text-xs)", color: "var(--text-tertiary)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: "var(--space-4)" }}>
          Admin
        </div>
        <nav style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
          {ADMIN_NAV.map(({ href, label, icon }) => (
            <Link key={href} href={href} className="nav__link" style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
              <span>{icon}</span>{label}
              {label === "PR Review" && pendingReviews > 0 && (
                <span style={{ marginLeft: "auto", background: "var(--accent)", color: "white", fontSize: "10px", fontWeight: 700, padding: "1px 6px", borderRadius: "var(--radius-full)" }}>
                  {pendingReviews}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <main style={{ padding: "var(--space-8)", overflowX: "auto" }}>
        <h1 style={{ marginBottom: "var(--space-8)" }}>Overview</h1>

        {/* Stats row */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "var(--space-5)", marginBottom: "var(--space-10)" }}>
          {stats.map((s) => (
            <div key={s.label} className="card" id={`stat-${s.label.toLowerCase().replace(/\s+/g, "-")}`}>
              <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "var(--space-2)" }}>
                {s.label}
              </div>
              <div style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", fontWeight: 900, color: s.alert ? "var(--accent)" : "var(--text-primary)", letterSpacing: "-0.03em" }}>
                {s.value}
              </div>
              <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginTop: "var(--space-1)" }}>{s.delta}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-8)", marginBottom: "var(--space-10)" }}>
          {/* Users by plan */}
          <div className="card">
            <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-6)" }}>Users by Plan</h2>
            {Object.entries(planMap).map(([plan, count]) => {
              const pct = totalUsers > 0 ? Math.round((count / totalUsers) * 100) : 0;
              return (
                <div key={plan} style={{ marginBottom: "var(--space-4)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-sm)", marginBottom: "var(--space-1)" }}>
                    <span style={{ textTransform: "capitalize", fontWeight: 600 }}>{plan}</span>
                    <span style={{ color: "var(--text-tertiary)" }}>{count.toLocaleString()} ({pct}%)</span>
                  </div>
                  <div className="quota-bar__track">
                    <div className="quota-bar__fill" style={{ width: `${pct}%`, background: plan === "free" ? "var(--surface-3)" : plan === "pro" ? "var(--accent)" : plan === "team" ? "var(--tier-2)" : "var(--tier-4)" }} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Audit log */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-5)" }}>
              <h2 style={{ fontSize: "var(--text-base)" }}>Recent Actions</h2>
              <Link href="/admin/audit-log" className="btn btn--ghost btn--sm">View all</Link>
            </div>
            {recentAudit.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
                {recentAudit.map((log) => (
                  <div key={log.id} style={{ borderBottom: "1px solid var(--surface-2)", paddingBottom: "var(--space-3)" }}>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--accent)", marginBottom: "var(--space-1)" }}>
                      {log.action}
                    </div>
                    <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                      {log.targetType}: {log.targetId} · {formatAgo(log.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: "var(--text-sm)" }}>No recent actions.</p>
            )}
          </div>
        </div>

        {/* Quick actions */}
        <div className="card">
          <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-5)" }}>Quick Actions</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)" }}>
            <Link href="/admin/skills"      className="btn btn--secondary" id="admin-manage-skills">Manage Skills</Link>
            <Link href="/admin/review"      className="btn btn--primary"   id="admin-review-prs">
              Review PRs {pendingReviews > 0 && `(${pendingReviews})`}
            </Link>
            <Link href="/admin/rate-limits" className="btn btn--secondary" id="admin-rate-limits">Edit Rate Limits</Link>
          </div>
        </div>
      </main>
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

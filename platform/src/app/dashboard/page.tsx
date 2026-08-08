import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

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
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "var(--space-10)", flexWrap: "wrap", gap: "var(--space-4)" }}>
        <div>
          <h1 style={{ marginBottom: "var(--space-2)" }}>
            Welcome back{user.name ? `, ${user.name.split(" ")[0]}` : ""}
          </h1>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
            <span className={`badge badge--${user.plan}`} style={{ textTransform: "capitalize" }}>{user.plan}</span>
            {user.orgSlug && (
              <Link href={`/org/${user.orgSlug}`} style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                @{user.orgSlug}
              </Link>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: "var(--space-3)" }}>
          <Link href="/studio" className="btn btn--primary" id="dashboard-studio-btn">Record a Skill</Link>
          <Link href="/skills" className="btn btn--secondary">Browse Skills</Link>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-8)", marginBottom: "var(--space-8)" }}>
        {/* Usage quota */}
        <div className="card" id="quota-card">
          <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-5)" }}>Today's Usage</h2>

          {/* Ordinary */}
          <div style={{ marginBottom: "var(--space-5)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-sm)", marginBottom: "var(--space-2)" }}>
              <span style={{ fontWeight: 500 }}>Ordinary Skills</span>
              <span style={{ color: ordinaryPct >= 80 ? "var(--warning)" : "var(--text-tertiary)" }}>
                {ordinaryUsed} / {ordinaryQuota === -1 ? "∞" : ordinaryQuota}
              </span>
            </div>
            <div className="quota-bar__track">
              <div
                className={`quota-bar__fill ${ordinaryPct >= 100 ? "quota-bar__fill--danger" : ordinaryPct >= 80 ? "quota-bar__fill--warning" : ""}`}
                style={{ width: ordinaryQuota === -1 ? "0%" : `${Math.min(ordinaryPct, 100)}%` }}
              />
            </div>
            {ordinaryPct >= 80 && ordinaryQuota !== -1 && (
              <p style={{ fontSize: "var(--text-xs)", color: "var(--warning)", marginTop: "var(--space-2)" }}>
                {ordinaryPct >= 100
                  ? `Limit reached — resets in ${resetHours}h. `
                  : `${ordinaryQuota - ordinaryUsed} remaining. Resets in ${resetHours}h.`}
                {user.plan === "free" && <Link href="/pricing" style={{ color: "var(--accent)", fontWeight: 600 }}> Upgrade →</Link>}
              </p>
            )}
          </div>

          {/* Premium */}
          {user.plan !== "free" ? (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-sm)", marginBottom: "var(--space-2)" }}>
                <span style={{ fontWeight: 500 }}>Premium Skills</span>
                <span style={{ color: "var(--text-tertiary)" }}>{premiumUsed} / {premiumQuota === -1 ? "∞" : premiumQuota}</span>
              </div>
              <div className="quota-bar__track">
                <div className="quota-bar__fill" style={{ width: premiumQuota === -1 ? "0%" : `${Math.min(premiumPct, 100)}%` }} />
              </div>
            </div>
          ) : (
            <div style={{ background: "var(--surface-2)", borderRadius: "var(--radius-md)", padding: "var(--space-4)", textAlign: "center" }}>
              <p style={{ fontSize: "var(--text-sm)", margin: 0 }}>
                Premium skills require Pro.{" "}
                <Link href="/pricing" style={{ color: "var(--accent)", fontWeight: 600 }}>Upgrade →</Link>
              </p>
            </div>
          )}
        </div>

        {/* Recent skills */}
        <div className="card" id="recent-skills-card">
          <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-5)" }}>Recent Skills</h2>
          {recentSkills.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
              {recentSkills.map((s) => (
                <div key={s.name} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ fontWeight: 500, fontSize: "var(--text-sm)" }}>{s.name}</div>
                    <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>{s.ago}</div>
                  </div>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                    ×{s.count}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: "var(--text-sm)" }}>
              No activations yet today.{" "}
              <Link href="/skills">Browse skills →</Link>
            </p>
          )}
        </div>
      </div>

      {/* Quick nav cards */}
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

import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getAllSkills } from "@/lib/skill-reader";
import { prisma } from "@/lib/prisma";
import type { AccessLevel } from "@/lib/skill-reader";

export const metadata: Metadata = { title: "Skill Management — Admin — SkillOS" };

export default async function AdminSkillsPage() {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  // Real data: skills from registry + activation counts from DB
  const [registrySkills, activationCounts] = await Promise.all([
    getAllSkills(),
    prisma.skillActivation.groupBy({
      by: ["skillName"],
      _count: { _all: true },
      orderBy: { _count: { skillName: "desc" } },
    }),
  ]);

  // Also check if any DB Skill overrides exist (admin-set access levels)
  const dbSkills = await prisma.skill.findMany({
    select: { skillName: true, accessLevel: true, featureFlag: true, status: true },
  });
  const dbSkillMap = new Map(dbSkills.map((s) => [s.skillName, s]));
  const countMap   = new Map(activationCounts.map((a) => [a.skillName, a._count._all]));

  // Merge registry with DB overrides
  const skills = registrySkills.map((skill) => {
    const dbOverride = dbSkillMap.get(skill.skillName);
    return {
      ...skill,
      accessLevel:    (dbOverride?.accessLevel ?? skill.accessLevel) as AccessLevel,
      featureFlag:    dbOverride?.featureFlag ?? true,
      activationCount: countMap.get(skill.skillName) ?? 0,
    };
  });

  const ADMIN_NAV = [
    { href: "/admin",         label: "Overview"   },
    { href: "/admin/skills",  label: "Skills ←"  },
    { href: "/admin/users",   label: "Users"      },
    { href: "/admin/review",  label: "PR Review"  },
    { href: "/admin/analytics",label: "Analytics" },
  ];

  return (
    <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", minHeight: "calc(100vh - 64px)" }}>
      {/* Sidebar */}
      <aside style={{ background: "var(--surface-1)", borderRight: "1px solid var(--surface-2)", padding: "var(--space-6)", position: "sticky", top: 64, height: "calc(100vh - 64px)", overflowY: "auto" }}>
        <div style={{ fontWeight: 700, fontSize: "var(--text-xs)", color: "var(--text-tertiary)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: "var(--space-4)" }}>Admin</div>
        <nav style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
          {ADMIN_NAV.map(({ href, label }) => (
            <Link key={href} href={href} className="nav__link">{label}</Link>
          ))}
        </nav>
      </aside>

      <main style={{ padding: "var(--space-8)", overflowX: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-8)" }}>
          <div>
            <h1 style={{ marginBottom: "var(--space-2)" }}>Skill Management</h1>
            <p style={{ margin: 0, fontSize: "var(--text-sm)" }}>
              {skills.length} skills from registry · {skills.filter((s) => s.featureFlag).length} visible · {skills.filter((s) => s.accessLevel !== "ordinary").length} premium
            </p>
          </div>
          <Link href="/admin/skills/new" className="btn btn--primary" id="admin-new-skill">+ Add Skill</Link>
        </div>

        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
            <thead>
              <tr style={{ background: "var(--surface-1)", borderBottom: "1px solid var(--surface-2)" }}>
                {["Skill", "Tier", "Domain", "Access Level", "Status", "Activations", "Visible", "Actions"].map((h) => (
                  <th key={h} style={{ padding: "var(--space-3) var(--space-4)", textAlign: "left", fontWeight: 600, color: "var(--text-secondary)", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {skills.map((skill) => (
                <tr key={skill.skillName} style={{ borderBottom: "1px solid var(--surface-2)" }} id={`skill-row-${skill.skillName}`}>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                    <div style={{ fontWeight: 700 }}>{skill.displayName}</div>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>{skill.skillName}</div>
                  </td>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                    <span className={`badge badge--tier-${skill.tier}`}>Tier {skill.tier}</span>
                  </td>
                  <td style={{ padding: "var(--space-3) var(--space-4)", color: "var(--text-secondary)", fontSize: "var(--text-xs)" }}>
                    {skill.domain}
                  </td>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                    <form action="/api/admin/skills/access-level" method="post" style={{ margin: 0 }}>
                      <input type="hidden" name="skillName" value={skill.skillName} />
                      <select
                        name="accessLevel"
                        defaultValue={skill.accessLevel}
                        className="input"
                        style={{ width: 150, padding: "4px 8px", fontSize: "var(--text-xs)" }}
                        aria-label={`Access level for ${skill.displayName}`}
                      >
                        <option value="ordinary">Free (Ordinary)</option>
                        <option value="premium">Pro (Premium)</option>
                        <option value="enterprise_only">Enterprise Only</option>
                      </select>
                    </form>
                  </td>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                    <span className={`badge badge--${skill.status === "stable" ? "success" : "warning"}`}>
                      {skill.status}
                    </span>
                  </td>
                  <td style={{ padding: "var(--space-3) var(--space-4)", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                    {skill.activationCount.toLocaleString()}
                  </td>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                    {/* Toggle rendered as a styled switch */}
                    <div
                      role="switch"
                      aria-checked={skill.featureFlag}
                      aria-label={`Visibility for ${skill.displayName}`}
                      tabIndex={0}
                      style={{
                        display: "inline-block", width: 36, height: 20,
                        borderRadius: "var(--radius-full)",
                        background: skill.featureFlag ? "var(--success)" : "var(--surface-3)",
                        cursor: "pointer", position: "relative",
                        transition: "background var(--duration-fast)",
                        flexShrink: 0,
                      }}
                    >
                      <span style={{
                        position: "absolute", top: 2,
                        left: skill.featureFlag ? 18 : 2,
                        width: 16, height: 16,
                        borderRadius: "var(--radius-full)",
                        background: "white",
                        transition: "left var(--duration-fast) var(--ease-spring)",
                        boxShadow: "var(--shadow-sm)",
                      }} />
                    </div>
                  </td>
                  <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                    <div style={{ display: "flex", gap: "var(--space-2)" }}>
                      <Link href={`/skills/${skill.skillName}`} className="btn btn--ghost btn--sm" target="_blank" rel="noopener noreferrer">View ↗</Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}

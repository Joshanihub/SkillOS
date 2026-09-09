import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getAllSkills } from "@/lib/skill-reader";
import { prisma } from "@/lib/prisma";
import type { AccessLevel, SkillMeta } from "@/lib/skill-reader";
import styles from "../Admin.module.css";
import { ADMIN_NAV } from "../nav";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Skill Management — Admin — SkillOS" };

export default async function AdminSkillsPage() {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  let registrySkills: SkillMeta[] = [];
  let registryAvailable = true;
  try {
    registrySkills = await getAllSkills();
  } catch {
    registryAvailable = false;
    process.stderr.write("[SkillOS Admin] Registry data is unavailable.\n");
  }

  let activationCounts: Array<{ skillName: string; _count: { _all: number } }> = [];
  let dbSkills: Array<{ skillName: string; accessLevel: string; featureFlag: boolean; status: string }> = [];
  let overrideDataAvailable = true;
  try {
    [activationCounts, dbSkills] = await Promise.all([
      prisma.skillActivation.groupBy({
        by: ["skillName"],
        _count: { _all: true },
        orderBy: { _count: { skillName: "desc" } },
      }),
      prisma.skill.findMany({
        select: { skillName: true, accessLevel: true, featureFlag: true, status: true },
      }),
    ]);
  } catch {
    overrideDataAvailable = false;
    process.stderr.write("[SkillOS Admin] Skill override data is unavailable.\n");
  }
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
      overrideAvailable: overrideDataAvailable && Boolean(dbOverride),
    };
  });

  return (
    <div className={styles.adminLayout}>
      {/* Sidebar */}
      <aside className={styles.adminSidebar}>
        <div className={styles.sidebarHeader}>Admin</div>
        <nav className={styles.navMenu}>
          {ADMIN_NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`${styles.navLink} ${href === "/admin/skills" ? styles.navLinkActive : ""}`}
            >
              <span className={styles.navIcon}><Icon size={17} aria-hidden="true" /></span>
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className={styles.adminMain}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-8)" }}>
          <div>
            <h1 style={{ marginBottom: "var(--space-2)" }}>Skill Management</h1>
            <p style={{ margin: 0, fontSize: "var(--text-sm)" }}>
              {registryAvailable ? `${skills.length} skills from registry · ${skills.filter((s) => s.featureFlag).length} visible · ${skills.filter((s) => s.accessLevel !== "ordinary").length} premium` : "Registry data is temporarily unavailable."}
            </p>
          </div>

        </div>

        {!overrideDataAvailable && <p className={styles.emptyState} role="status">Skill overrides and activation counts are temporarily unavailable. Registry metadata remains read-only.</p>}
        {overrideDataAvailable && dbSkills.length === 0 && registryAvailable && <p className={styles.emptyState} role="status">No database skill overrides are initialized. Registry metadata remains read-only until the registry seed is available.</p>}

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
              {!registryAvailable ? <tr><td colSpan={8} style={{ padding: "var(--space-6)", color: "var(--text-secondary)" }}>Registry data is temporarily unavailable. No skill setting can be edited.</td></tr> : skills.map((skill) => (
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
                    <form action="/api/admin/skills/access-level" method="post" style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", margin: 0 }}>
                      <input type="hidden" name="skillName" value={skill.skillName} />
                      <select
                        name="accessLevel"
                        defaultValue={skill.accessLevel}
                        className="input"
                        style={{ width: 150, padding: "4px 8px", fontSize: "var(--text-xs)" }}
                        aria-label={`Access level for ${skill.displayName}`}
                        disabled={!skill.overrideAvailable}
                      >
                        <option value="ordinary">Free (Ordinary)</option>
                        <option value="premium">Pro (Premium)</option>
                        <option value="enterprise_only">Enterprise Only</option>
                      </select>
                      <button type="submit" className="btn btn--secondary btn--sm" disabled={!skill.overrideAvailable}>Save</button>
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
                    <form action="/api/admin/skills/access-level" method="post" style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", margin: 0 }}>
                      <input type="hidden" name="skillName" value={skill.skillName} />
                      <input type="hidden" name="accessLevel" value={skill.accessLevel} />
                      <label style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-1)", fontSize: "var(--text-xs)" }}>
                        <input type="checkbox" name="featureFlag" value="true" defaultChecked={skill.featureFlag} disabled={!skill.overrideAvailable} /> Visible
                      </label>
                      <input type="hidden" name="featureFlag" value="false" />
                      <button type="submit" className="btn btn--secondary btn--sm" disabled={!skill.overrideAvailable}>Save</button>
                    </form>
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
      </div>
    </div>
  );
}

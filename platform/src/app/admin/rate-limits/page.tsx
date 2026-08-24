import { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
import Link from "next/link";
import styles from "../Admin.module.css";

export const metadata: Metadata = { title: "Rate Limits — Admin — SkillOS" };

const PLAN_ORDER   = ["free", "pro", "team", "enterprise"];
const ACCESS_ORDER = ["ordinary", "premium", "enterprise_only"];

const PLAN_COLORS: Record<string, string> = {
  free:       "#a8a29e",
  pro:        "#e8601f",
  team:       "#a78bfa",
  enterprise: "#60a5fa",
};

export default async function AdminRateLimitsPage() {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  const policies = await prisma.rateLimitPolicy.findMany({
    orderBy: [{ plan: "asc" }, { skillAccessLevel: "asc" }],
  });

  // Build a lookup map for the grid
  const policyMap: Record<string, typeof policies[number]> = {};
  for (const p of policies) {
    policyMap[`${p.plan}::${p.skillAccessLevel}`] = p;
  }

  return (
    <div className={styles.adminLayout}>
      {/* Sidebar */}
      <aside className={styles.adminSidebar}>
        <div className={styles.sidebarHeader}>Admin</div>
        <nav className={styles.navMenu}>
          {[
            ["/admin",             "📊", "Overview"],
            ["/admin/skills",      "⚡", "Skills"],
            ["/admin/review",      "📋", "PR Review"],
            ["/admin/rate-limits", "🔢", "Rate Limits"],
          ].map(([href, icon, label]) => (
            <Link key={href} href={href} className={`${styles.navLink} ${href === "/admin/rate-limits" ? styles["navLink--active"] : ""}`}>
              <span className={styles.navIcon}>{icon}</span>{label}
            </Link>
          ))}
        </nav>
      </aside>

      <main className={styles.adminMain}>
        <div className={styles.reviewHeader}>
          <div>
            <h1>Rate Limit Policies</h1>
            <p className={styles.reviewSubtitle}>
              {policies.length} policies across {PLAN_ORDER.length} plans × {ACCESS_ORDER.length} access levels.
              Changes take effect immediately and are audit-logged.
            </p>
          </div>
        </div>

        {/* Legend */}
        <div className={styles.legendContainer}>
          {ACCESS_ORDER.map(a => (
            <div key={a} className={styles.legendItem}>
              <div className={styles.legendDot} style={{ background: a === "ordinary" ? "#10b981" : a === "premium" ? "var(--accent)" : "#a78bfa" }} />
              <span className={styles.legendLabel}>{a.replace("_", " ")}</span>
            </div>
          ))}
          <div className={`${styles.legendItem} ${styles.legendUnlimited}`}>
            <span style={{ fontFamily: "var(--font-mono)" }}>-1</span> = unlimited
          </div>
        </div>

        {/* Policy grid */}
        <div className={styles.policyGrid}>
          {PLAN_ORDER.map(plan => (
            <div key={plan} className={styles.policyCard} style={{ borderTop: `3px solid ${PLAN_COLORS[plan]}` }}>
              <div className={styles.policyHeader}>
                <span className={styles.policyTitle}>{plan}</span>
                <span className="badge" style={{ background: `${PLAN_COLORS[plan]}20`, color: PLAN_COLORS[plan], borderColor: `${PLAN_COLORS[plan]}40` }}>Plan</span>
              </div>

              <div className={styles.policyList}>
                {ACCESS_ORDER.map(accessLevel => {
                  const policy = policyMap[`${plan}::${accessLevel}`];
                  if (!policy) return (
                    <div key={accessLevel} className={styles.policyUnconfigured}>
                      {accessLevel} — not configured
                    </div>
                  );

                  return (
                    <form
                      key={accessLevel}
                      action="/api/admin/rate-limits"
                      method="POST"
                      id={`rl-form-${plan}-${accessLevel}`}
                      className={styles.policyForm}
                    >
                      <input type="hidden" name="id" value={policy.id} />
                      <input type="hidden" name="plan" value={plan} />
                      <input type="hidden" name="skillAccessLevel" value={accessLevel} />

                      <div className={styles.policyFormHeader}>
                        <label
                          htmlFor={`quota-${policy.id}`}
                          className={styles.policyLabel}
                        >
                          {accessLevel.replace(/_/g, " ")}
                        </label>
                        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                          <label style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                            <input
                              type="checkbox"
                              name="pooled"
                              defaultChecked={policy.pooled}
                              style={{ marginRight: 4 }}
                            />
                            Pooled
                          </label>
                        </div>
                      </div>

                      <div className={styles.policyInputRow}>
                        <input
                          id={`quota-${policy.id}`}
                          type="number"
                          name="dailyQuota"
                          defaultValue={policy.dailyQuota}
                          min={-1}
                          className="input"
                          style={{ flex: 1, padding: "var(--space-2) var(--space-3)" }}
                          aria-label={`Daily quota for ${plan} ${accessLevel}`}
                        />
                        <button
                          type="submit"
                          className="btn btn--secondary btn--sm"
                          id={`save-${policy.id}`}
                          style={{ flexShrink: 0 }}
                        >
                          Save
                        </button>
                      </div>

                      <div className={styles.policyStatus}>
                        Current: <strong>{policy.dailyQuota === -1 ? "unlimited" : `${policy.dailyQuota.toLocaleString()} / day`}</strong>
                      </div>
                    </form>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className={styles.policyWarning}>
          <p>
            ⚠️ Changes are applied immediately. Every save creates an <strong>AdminAuditLog</strong> entry with before/after values.
            Set <code style={{ fontFamily: "var(--font-mono)" }}>dailyQuota = -1</code> for unlimited access.
          </p>
        </div>
      </main>
    </div>
  );
}

import { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import Link from "next/link";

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
    <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", minHeight: "calc(100vh - 64px)" }}>
      {/* Sidebar */}
      <aside style={{ background: "var(--surface-1)", borderRight: "1px solid var(--surface-2)", padding: "var(--space-6)", position: "sticky", top: 64, height: "calc(100vh - 64px)", overflowY: "auto" }}>
        <div style={{ fontWeight: 700, fontSize: "var(--text-xs)", color: "var(--text-tertiary)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: "var(--space-4)" }}>Admin</div>
        <nav style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
          {[
            ["/admin",             "📊", "Overview"],
            ["/admin/skills",      "⚡", "Skills"],
            ["/admin/review",      "📋", "PR Review"],
            ["/admin/rate-limits", "🔢", "Rate Limits"],
          ].map(([href, icon, label]) => (
            <Link key={href} href={href} className={`nav__link ${href === "/admin/rate-limits" ? "nav__link--active" : ""}`} style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
              <span>{icon}</span>{label}
            </Link>
          ))}
        </nav>
      </aside>

      <main style={{ padding: "var(--space-8)", overflowX: "auto" }}>
        <div style={{ marginBottom: "var(--space-8)" }}>
          <h1 style={{ marginBottom: "var(--space-2)" }}>Rate Limit Policies</h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>
            {policies.length} policies across {PLAN_ORDER.length} plans × {ACCESS_ORDER.length} access levels.
            Changes take effect immediately and are audit-logged.
          </p>
        </div>

        {/* Legend */}
        <div style={{ display: "flex", gap: "var(--space-4)", marginBottom: "var(--space-6)", flexWrap: "wrap" }}>
          {ACCESS_ORDER.map(a => (
            <div key={a} style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)" }}>
              <div style={{ width: 10, height: 10, borderRadius: 2, background: a === "ordinary" ? "#10b981" : a === "premium" ? "var(--accent)" : "#a78bfa" }} />
              <span style={{ textTransform: "capitalize", color: "var(--text-secondary)" }}>{a.replace("_", " ")}</span>
            </div>
          ))}
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", color: "var(--text-tertiary)" }}>
            <span style={{ fontFamily: "var(--font-mono)" }}>-1</span> = unlimited
          </div>
        </div>

        {/* Policy grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "var(--space-6)" }}>
          {PLAN_ORDER.map(plan => (
            <div key={plan} className="card" style={{ borderTop: `3px solid ${PLAN_COLORS[plan]}` }}>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-5)" }}>
                <span style={{ fontWeight: 800, fontSize: "var(--text-lg)", textTransform: "capitalize" }}>{plan}</span>
                <span className="badge" style={{ background: `${PLAN_COLORS[plan]}20`, color: PLAN_COLORS[plan], borderColor: `${PLAN_COLORS[plan]}40` }}>Plan</span>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
                {ACCESS_ORDER.map(accessLevel => {
                  const policy = policyMap[`${plan}::${accessLevel}`];
                  if (!policy) return (
                    <div key={accessLevel} style={{ padding: "var(--space-3)", background: "var(--surface-2)", borderRadius: "var(--radius-md)", fontSize: "var(--text-sm)", color: "var(--text-tertiary)" }}>
                      {accessLevel} — not configured
                    </div>
                  );

                  return (
                    <form
                      key={accessLevel}
                      action="/api/admin/rate-limits"
                      method="POST"
                      id={`rl-form-${plan}-${accessLevel}`}
                      style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-3)", background: "var(--surface-2)", borderRadius: "var(--radius-md)" }}
                    >
                      <input type="hidden" name="id" value={policy.id} />
                      <input type="hidden" name="plan" value={plan} />
                      <input type="hidden" name="skillAccessLevel" value={accessLevel} />

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <label
                          htmlFor={`quota-${policy.id}`}
                          style={{ fontSize: "var(--text-sm)", fontWeight: 600, textTransform: "capitalize", color: "var(--text-secondary)" }}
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

                      <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
                        <input
                          id={`quota-${policy.id}`}
                          type="number"
                          name="dailyQuota"
                          defaultValue={policy.dailyQuota}
                          min={-1}
                          className="input"
                          style={{ flex: 1, fontSize: "var(--text-sm)", padding: "var(--space-2) var(--space-3)" }}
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

                      <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                        Current: <strong>{policy.dailyQuota === -1 ? "unlimited" : `${policy.dailyQuota.toLocaleString()} / day`}</strong>
                      </div>
                    </form>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="card" style={{ marginTop: "var(--space-8)", background: "var(--surface-2)" }}>
          <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", margin: 0 }}>
            ⚠️ Changes are applied immediately. Every save creates an <strong>AdminAuditLog</strong> entry with before/after values.
            Set <code style={{ fontFamily: "var(--font-mono)" }}>dailyQuota = -1</code> for unlimited access.
          </p>
        </div>
      </main>
    </div>
  );
}

import { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { WarningCircle, CheckCircle, Warning } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
import Link from "next/link";
import styles from "../Admin.module.css";
import { ADMIN_NAV } from "../nav";
import { DEFAULT_QUOTAS, type Plan } from "@/lib/entitlements";

export const metadata: Metadata = { title: "Rate Limits — Admin — SkillOS Labs Inc" };

const PLAN_ORDER = ["free", "pro", "team", "enterprise"];
const ACCESS_ORDER = ["ordinary", "premium", "enterprise_only"];

const PLAN_COLORS: Record<string, string> = {
  free: "#a8a29e",
  pro: "#e8601f",
  team: "#a78bfa",
  enterprise: "#60a5fa",
};

type RateLimitPolicy = { id: string; plan: string; skillAccessLevel: string; dailyQuota: number; pooled: boolean };

export default async function AdminRateLimitsPage(props: { searchParams?: Promise<{ saved?: string; error?: string }> }) {
  const session = await auth();
  if (!session || (session.user.role !== "admin" && session.user.role !== "platform_owner")) redirect("/dashboard");
  const searchParams = await props.searchParams;

  let policies: RateLimitPolicy[] = [];
  let dataAvailable = true;
  try {
    policies = await prisma.rateLimitPolicy.findMany({
      orderBy: [{ plan: "asc" }, { skillAccessLevel: "asc" }],
    });
  } catch {
    dataAvailable = false;
    console.error("[SkillOS Labs Inc Admin] Rate-limit storage is unavailable.\n");
  }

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
          {ADMIN_NAV.map(({ href, icon: Icon, label }) => (
            <Link key={href} href={href} className={`${styles.navLink} ${href === "/admin/rate-limits" ? styles["navLink--active"] : ""}`}>
              <span className={styles.navIcon}><Icon size={17} aria-hidden="true" /></span>{label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className={styles.adminMain}>
        <div className={styles.reviewHeader}>
          <div>
            <h1>Rate Limit Policies</h1>
            <p className={styles.reviewSubtitle}>
              {dataAvailable ? `${policies.length} policies across ${PLAN_ORDER.length} plans × ${ACCESS_ORDER.length} access levels. Changes take effect immediately and are audit-logged.` : "Policy storage is temporarily unavailable. No policy can be edited until it recovers."}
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

        {searchParams?.saved && (
          <div style={{ padding: "var(--space-3) var(--space-4)", borderRadius: "var(--radius-md)", background: "rgba(34,197,94,0.12)", border: "1px solid rgba(34,197,94,0.3)", color: "#22c55e", marginBottom: "var(--space-6)", fontSize: "var(--text-sm)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <CheckCircle size={16} />
            Rate limit policy for <strong>{searchParams.saved}</strong> saved successfully.
          </div>
        )}
        {searchParams?.error && (
          <div style={{ padding: "var(--space-3) var(--space-4)", borderRadius: "var(--radius-md)", background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.3)", color: "#ef4444", marginBottom: "var(--space-6)", fontSize: "var(--text-sm)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <Warning size={16} />
            Error saving policy: {searchParams.error}
          </div>
        )}

        {/* Policy grid */}
        {!dataAvailable ? (
          <div className={`card ${styles.emptyQueue}`} role="status">
            <div className={styles.emptyQueueIcon}><WarningCircle size={32} weight="duotone" aria-hidden="true" /></div>
            <h2>Rate-limit policies unavailable</h2>
            <p className={styles.emptyQueueDesc}>The policy grid is hidden so a storage failure is never mistaken for an empty configuration.</p>
          </div>
        ) : <div className={styles.policyGrid}>
          {PLAN_ORDER.map(plan => (
            <div key={plan} className={styles.policyCard} style={{ borderTop: `3px solid ${PLAN_COLORS[plan]}` }}>
              <div className={styles.policyHeader}>
                <span className={styles.policyTitle}>{plan}</span>
                <span className="badge" style={{ background: `${PLAN_COLORS[plan]}20`, color: PLAN_COLORS[plan], borderColor: `${PLAN_COLORS[plan]}40` }}>Plan</span>
              </div>

              <div className={styles.policyList}>
                {ACCESS_ORDER.map(accessLevel => {
                  const policy = policyMap[`${plan}::${accessLevel}`];
                  const defaultQuota = accessLevel === "enterprise_only"
                    ? (plan === "enterprise" ? -1 : 0)
                    : (DEFAULT_QUOTAS[plan as Plan]?.[accessLevel as "ordinary" | "premium"] ?? 0);
                  const currentQuota = policy?.dailyQuota ?? defaultQuota;
                  const isPooled = policy?.pooled ?? (plan === "team");
                  const formKey = `${plan}-${accessLevel}`;

                  return (
                    <form
                      key={accessLevel}
                      action="/api/admin/rate-limits"
                      method="POST"
                      id={`rl-form-${formKey}`}
                      className={styles.policyForm}
                    >
                      {policy?.id && <input type="hidden" name="id" value={policy.id} />}
                      <input type="hidden" name="plan" value={plan} />
                      <input type="hidden" name="skillAccessLevel" value={accessLevel} />

                      <div className={styles.policyFormHeader}>
                        <label
                          htmlFor={`quota-${formKey}`}
                          className={styles.policyLabel}
                        >
                          {accessLevel.replace(/_/g, " ")}
                        </label>
                        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                          <label style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                            <input
                              type="checkbox"
                              name="pooled"
                              defaultChecked={isPooled}
                              style={{ marginRight: 4 }}
                            />
                            Pooled
                          </label>
                        </div>
                      </div>

                      <div className={styles.policyInputRow}>
                        <input
                          id={`quota-${formKey}`}
                          type="number"
                          name="dailyQuota"
                          defaultValue={currentQuota}
                          min={-1}
                          className="input"
                          style={{ flex: 1, padding: "var(--space-2) var(--space-3)" }}
                          aria-label={`Daily quota for ${plan} ${accessLevel}`}
                        />
                        <button
                          type="submit"
                          className="btn btn--secondary btn--sm"
                          id={`save-${formKey}`}
                          style={{ flexShrink: 0 }}
                        >
                          Save
                        </button>
                      </div>

                      <div className={styles.policyStatus}>
                        Current: <strong>{currentQuota === -1 ? "unlimited" : `${currentQuota.toLocaleString()} / day`}</strong>
                        {!policy && <span style={{ fontSize: "11px", color: "var(--text-tertiary)", marginLeft: "6px" }}>(default)</span>}
                      </div>
                    </form>
                  );
                })}
              </div>
            </div>
          ))}
        </div>}

        <div className={styles.policyWarning}>
          <p style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-2)" }}>
            <WarningCircle size={18} weight="fill" aria-hidden="true" /> <span>Changes are applied immediately. Every save creates an <strong>AdminAuditLog</strong> entry with before/after values.
              Set <code style={{ fontFamily: "var(--font-mono)" }}>dailyQuota = -1</code> for unlimited access.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

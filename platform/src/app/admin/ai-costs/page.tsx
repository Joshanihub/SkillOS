import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ADMIN_NAV } from "../nav";
import styles from "../Admin.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AI Costs — SkillOS Labs Inc Admin" };

function usdFromMicrousd(microusd: bigint): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(microusd) / 1_000_000);
}

export default async function AiCostsPage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session || (session.user.role !== "admin" && session.user.role !== "platform_owner")) redirect("/dashboard");

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);

  let dataAvailable = true;
  let monthlyPricedMicrousd = 0n;
  let monthlyCalls = 0;
  let unpricedCalls = 0;
  let unsettledReservations = 0;
  let byModel: Array<{ model: string; calls: number; pricedMicrousd: bigint; unpricedCalls: number }> = [];
  let byFeature: Array<{ feature: string; calls: number; pricedMicrousd: bigint; unpricedCalls: number }> = [];
  let recentCalls: Array<{ id: string; feature: string; provider: string; model: string; inputTokens: number; outputTokens: number; costMicrousd: bigint | null; pricingStatus: string; status: string; createdAt: Date }> = [];

  try {
    const [records, recent] = await Promise.all([
      prisma.aiCallRecord.findMany({
        where: { createdAt: { gte: monthStart } },
        select: { model: true, feature: true, costMicrousd: true, pricingStatus: true, status: true },
      }),
      prisma.aiCallRecord.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
        select: { id: true, feature: true, provider: true, model: true, inputTokens: true, outputTokens: true, costMicrousd: true, pricingStatus: true, status: true, createdAt: true },
      }),
    ]);
    const completedRecords = records.filter((record) => record.status === "completed");
    monthlyCalls = completedRecords.length;
    unpricedCalls = completedRecords.filter((record) => record.pricingStatus === "unpriced").length;
    unsettledReservations = records.filter((record) => record.status !== "completed").length;
    monthlyPricedMicrousd = completedRecords.reduce((total, record) => total + (record.pricingStatus === "priced" ? (record.costMicrousd ?? 0n) : 0n), 0n);
    recentCalls = recent;

    const modelTotals = new Map<string, { calls: number; pricedMicrousd: bigint; unpricedCalls: number }>();
    const featureTotals = new Map<string, { calls: number; pricedMicrousd: bigint; unpricedCalls: number }>();
    for (const record of records) {
      for (const [key, target] of [[record.model, modelTotals], [record.feature, featureTotals]] as const) {
        const existing = target.get(key) ?? { calls: 0, pricedMicrousd: 0n, unpricedCalls: 0 };
        existing.calls += 1;
        if (record.status === "completed" && record.pricingStatus === "priced") existing.pricedMicrousd += record.costMicrousd ?? 0n;
        if (record.status === "completed" && record.pricingStatus === "unpriced") existing.unpricedCalls += 1;
        target.set(key, existing);
      }
    }
    byModel = [...modelTotals.entries()].map(([model, total]) => ({ model, ...total })).sort((left, right) => Number(right.pricedMicrousd - left.pricedMicrousd));
    byFeature = [...featureTotals.entries()].map(([feature, total]) => ({ feature, ...total })).sort((left, right) => Number(right.pricedMicrousd - left.pricedMicrousd));
  } catch {
    dataAvailable = false;
    console.error("[SkillOS Labs Inc Admin] AI cost attribution data is unavailable.\n");
  }

  return (
    <div className={styles.adminLayout}>
      <aside className={styles.adminSidebar}>
        <p className={styles.sidebarHeader}>Admin</p>
        <nav className={styles.navMenu}>
          {ADMIN_NAV.map(({ href, icon: Icon, label }) => (
            <Link key={href} href={href} className={`${styles.navLink} ${href === "/admin/ai-costs" ? styles.navLinkActive : ""}`}>
              <span className={styles.navIcon}><Icon size={17} aria-hidden="true" /></span>{label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className={styles.adminMain}>
        <h1 className={styles.pageTitle}>AI Cost Attribution</h1>
        <p className={styles.reviewSubtitle}>Completed provider calls only. A missing price is shown as unpriced, never as zero cost.</p>
        {!dataAvailable ? (
          <p className={styles.emptyState} role="status"><WarningCircle size={16} aria-hidden="true" /> Cost ledger data is temporarily unavailable.</p>
        ) : (
          <>
            <div className={styles.statsRow} style={{ marginTop: "var(--space-6)" }}>
              <div className={styles.statCard}><div className={styles.statLabel}>Priced spend this month</div><div className={styles.statValue}>{usdFromMicrousd(monthlyPricedMicrousd)}</div><div className={styles.statDelta}>operator-configured model prices</div></div>
              <div className={styles.statCard}><div className={styles.statLabel}>Completed model calls</div><div className={styles.statValue}>{monthlyCalls.toLocaleString()}</div><div className={styles.statDelta}>since {monthStart.toLocaleDateString()}</div></div>
              <div className={styles.statCard}><div className={styles.statLabel}>Unpriced calls</div><div className={styles.statValue}>{unpricedCalls.toLocaleString()}</div><div className={styles.statDelta}>need an explicit model rate</div></div>
              <div className={styles.statCard}><div className={styles.statLabel}>Unsettled reservations</div><div className={styles.statValue}>{unsettledReservations.toLocaleString()}</div><div className={styles.statDelta}>maximum costs retained after an unknown outcome</div></div>
            </div>

            <div className={styles.dashboardGrid}>
              <section className="card"><h2 className={styles.cardTitle}>Spend by Model</h2><CostRows rows={byModel.map((row) => ({ label: row.model, ...row }))} /></section>
              <section className="card"><h2 className={styles.cardTitle}>Spend by Feature</h2><CostRows rows={byFeature.map((row) => ({ label: row.feature.replace(/_/g, " "), ...row }))} /></section>
            </div>

            <section className="card">
              <h2 className={styles.cardTitle}>Recent Ledger Entries</h2>
              {recentCalls.length === 0 ? <p className={styles.emptyState}>No model calls have been recorded yet.</p> : (
                <div className={styles.tableContainer}><table className={styles.dataTable}><thead><tr><th scope="col">When</th><th scope="col">Feature</th><th scope="col">Model</th><th scope="col">Tokens</th><th scope="col">Status</th><th scope="col">Cost</th></tr></thead><tbody>
                  {recentCalls.map((record) => <tr key={record.id}><td>{record.createdAt.toLocaleString()}</td><td>{record.feature.replace(/_/g, " ")}</td><td>{record.provider} / {record.model}</td><td>{record.inputTokens.toLocaleString()} in · {record.outputTokens.toLocaleString()} out</td><td>{record.status === "completed" ? "Completed" : "Maximum reserved"}</td><td>{record.status === "completed" && record.pricingStatus === "priced" && record.costMicrousd !== null ? usdFromMicrousd(record.costMicrousd) : record.status === "completed" ? "Unpriced" : "Not counted"}</td></tr>)}
                </tbody></table></div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function CostRows({ rows }: { rows: Array<{ label: string; calls: number; pricedMicrousd: bigint; unpricedCalls: number }> }): React.JSX.Element {
  if (rows.length === 0) return <p className={styles.emptyState}>No model calls recorded this month.</p>;
  return <div className={styles.auditList}>{rows.slice(0, 10).map((row) => <div className={styles.auditItem} key={row.label}><div className={styles.planLabel}><strong>{row.label}</strong><span>{usdFromMicrousd(row.pricedMicrousd)}</span></div><div className={styles.auditMeta}>{row.calls} call{row.calls === 1 ? "" : "s"}{row.unpricedCalls > 0 ? ` · ${row.unpricedCalls} unpriced` : ""}</div></div>)}</div>;
}

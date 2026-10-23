import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle, ShieldWarning, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import styles from "./Governance.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Governance Record — SkillOS Labs Inc",
  description:
    "A public, privacy-filtered view of selected recent platform actions recorded in the application audit table. It is not exhaustive or tamper-evident.",
};

const TARGET_LABELS: Record<string, string> = {
  skill: "Skill",
  user: "User",
  rate_limit_policy: "Rate Limit",
  connector: "Connector",
};

const ACTION_COLOR: Record<string, string> = {
  "skill.access_level_changed": "var(--accent)",
  "user.plan_changed": "#22c55e",
  "rate_limit.updated": "#f59e0b",
  "connector.revoked": "#ef4444",
};

const ACTION_SUMMARIES: Record<string, string> = {
  "skill.access_level_changed": "A skill access policy was updated.",
  "rate_limit.updated": "A rate-limit policy was updated.",
  "contribution.approve": "A contribution was approved.",
  "contribution.reject": "A contribution was rejected.",
  "contribution.changes_requested": "Changes were requested for a contribution.",
  "contribution.submitted": "A Skill Studio submission entered review.",
};

export default async function GovernancePage() {
  let auditLogs: Array<{ id: string; action: string; targetType: string; createdAt: Date }> | null = null;
  try {
    auditLogs = await prisma.adminAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        action: true,
        targetType: true,
        createdAt: true,
        // Admin identity, IP address, target IDs, and raw snapshots stay private.
      },
    });
  } catch {
    console.error("[SkillOS Labs Inc Governance] Audit storage is unavailable.\n");
  }

  return (
    <div className="page-body">
      <section className={styles.hero}>
        <div className="container">
          <span className="overline">Public Record</span>
          <h1 className={styles.heroTitle}>Governance Log</h1>
          <p className={styles.heroSub}>
            A privacy-preserving view of selected, auditable platform actions. This is
            an operational record—not a legal ledger—and excludes identities, IP
            addresses, target identifiers, and raw state snapshots.
          </p>
        </div>
      </section>

      <section className={styles.logSection}>
        <div className="container">
          {auditLogs === null ? (
            <div className={styles.empty} role="status">
              <WarningCircle size={30} weight="duotone" aria-hidden="true" />
              <p>Governance records are temporarily unavailable. No history is being inferred.</p>
            </div>
          ) : auditLogs.length === 0 ? (
            <div className={styles.empty}>
              <CheckCircle size={30} weight="duotone" aria-hidden="true" />
              <p>No governance actions recorded yet.</p>
            </div>
          ) : (
            <ol className={styles.timeline} aria-label="Governance audit log">
              {auditLogs.map((entry) => {
                const color = ACTION_COLOR[entry.action] ?? "var(--text-tertiary)";
                const targetLabel = TARGET_LABELS[entry.targetType] ?? "Platform";
                const summary = ACTION_SUMMARIES[entry.action] ?? "A governed platform action was recorded.";
                const date = new Date(entry.createdAt);
                return (
                  <li key={entry.id} className={styles.entry}>
                    <div className={styles.entryDot} style={{ background: color }} aria-hidden="true" />
                    <div className={styles.entryBody}>
                      <div className={styles.entryTop}>
                        <span className={styles.actionBadge} style={{ color }}>
                          {entry.action}
                        </span>
                        <time
                          className={styles.entryTime}
                          dateTime={date.toISOString()}
                          title={date.toISOString()}
                        >
                          {date.toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}{" "}
                          {date.toLocaleTimeString("en-GB", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                      </div>
                      <p className={styles.entryDesc}>
                        <span className={styles.targetType}>{targetLabel}</span>
                        {" · "}{summary}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          <p className={styles.footer}>
            <ShieldWarning size={15} weight="duotone" aria-hidden="true" /> Showing up to 50 recent records for supported governance actions.{" "}
            <Link href="/contribute" className={styles.footerLink}>
              Learn how governance works →
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}

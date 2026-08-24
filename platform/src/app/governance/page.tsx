import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import styles from "./Governance.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Governance Record — SkillOS",
  description:
    "Public audit log of all governance actions taken on the SkillOS platform. Transparent, immutable, PII-redacted.",
};

const TARGET_LABELS: Record<string, string> = {
  skill: "Skill",
  user: "User",
  rate_limit_policy: "Rate Limit",
  connector: "Connector",
};

const ACTION_COLOR: Record<string, string> = {
  "skill.access_level_changed": "var(--accent)",
  "user.plan_changed":          "#22c55e",
  "rate_limit.updated":         "#f59e0b",
  "connector.revoked":          "#ef4444",
};

export default async function GovernancePage() {
  const auditLogs = await prisma.adminAuditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      action: true,
      targetType: true,
      targetId: true,
      before: true,
      after: true,
      createdAt: true,
      // adminId and ipAddress intentionally omitted — PII redacted for public view
    },
  });

  return (
    <div className="page-body">
      <section className={styles.hero}>
        <div className="container">
          <span className="overline">Public Record</span>
          <h1 className={styles.heroTitle}>Governance Log</h1>
          <p className={styles.heroSub}>
            Every significant action on the SkillOS platform is recorded here.
            This log is immutable. Admin identities and IP addresses are redacted from
            public view in compliance with our privacy policy.
          </p>
        </div>
      </section>

      <section className={styles.logSection}>
        <div className="container">
          {auditLogs.length === 0 ? (
            <div className={styles.empty}>
              <p>No governance actions recorded yet.</p>
            </div>
          ) : (
            <ol className={styles.timeline} aria-label="Governance audit log">
              {auditLogs.map((entry) => {
                const color = ACTION_COLOR[entry.action] ?? "var(--text-tertiary)";
                const targetLabel = TARGET_LABELS[entry.targetType] ?? entry.targetType;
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
                        {" · "}
                        <code className={styles.targetId}>{entry.targetId.slice(0, 12)}…</code>
                      </p>
                      {(entry.before || entry.after) && (
                        <div className={styles.diffRow}>
                          {entry.before && (
                            <span className={styles.diffBefore}>
                              Before: {entry.before.slice(0, 80)}
                            </span>
                          )}
                          {entry.after && (
                            <span className={styles.diffAfter}>
                              After: {entry.after.slice(0, 80)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          <p className={styles.footer}>
            Showing the 50 most recent governance actions.{" "}
            <Link href="/contribute" className={styles.footerLink}>
              Learn how governance works →
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}

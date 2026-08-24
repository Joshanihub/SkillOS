import { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
import Link from "next/link";
import styles from "../Admin.module.css";

export const metadata: Metadata = { title: "Review Queue — Admin — SkillOS" };

const STATUS_BADGE: Record<string, { label: string; color: string }> = {
  pending:            { label: "Pending",          color: "#e8601f" },
  changes_requested:  { label: "Changes Requested", color: "#a78bfa" },
  approved:           { label: "Approved",          color: "#10b981" },
  rejected:           { label: "Rejected",          color: "#ef4444" },
};

const TYPE_LABEL: Record<string, string> = {
  new_skill:          "New Skill",
  skill_update:       "Skill Update",
  bug_report:         "Bug Report",
  studio_submission:  "Studio Submission",
};

export default async function AdminReviewPage() {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  const contributions = await prisma.contribution.findMany({
    where:   { status: { in: ["pending", "changes_requested"] } },
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { name: true, email: true, githubHandle: true } },
    },
  });

  const recentlyReviewed = await prisma.contribution.findMany({
    where:   { status: { in: ["approved", "rejected"] } },
    orderBy: { updatedAt: "desc" },
    take:    10,
    include: {
      user: { select: { name: true, githubHandle: true } },
    },
  });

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
            <Link key={href} href={href} className={styles.navLink}>
              <span className={styles.navIcon}>{icon}</span>{label}
              {label === "PR Review" && contributions.length > 0 && (
                <span className={styles.navBadge}>
                  {contributions.length}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </aside>

      <main className={styles.adminMain}>
        <div className={styles.reviewHeader}>
          <div>
            <h1>Review Queue</h1>
            <p className={styles.reviewSubtitle}>
              {contributions.length} pending · approve or request changes
            </p>
          </div>
        </div>

        {/* Pending queue */}
        {contributions.length === 0 ? (
          <div className={`card ${styles.emptyQueue}`}>
            <div className={styles.emptyQueueIcon}>✅</div>
            <h2>Queue is clear</h2>
            <p className={styles.emptyQueueDesc}>No pending contributions at this time.</p>
          </div>
        ) : (
          <div className={styles.queueList}>
            {contributions.map((c) => {
              const badge = STATUS_BADGE[c.status] ?? STATUS_BADGE.pending;
              return (
                <div key={c.id} className="card" id={`contribution-${c.id}`}>
                  <div className={styles.queueItemLayout}>
                    <div className={styles.queueItemMain}>
                      <div className={styles.queueItemHeader}>
                        <span className={styles.queueItemTitle}>{c.skillName}</span>
                        <span className="badge" style={{ background: `${badge.color}20`, color: badge.color, borderColor: `${badge.color}40` }}>
                          {badge.label}
                        </span>
                        <span className="badge">{TYPE_LABEL[c.type] ?? c.type}</span>
                      </div>
                      <p className={styles.queueItemDesc}>
                        {c.description}
                      </p>
                      <div className={styles.queueItemMeta}>
                        By <strong>{c.user.githubHandle ?? c.user.name ?? c.user.email ?? "Unknown"}</strong>
                        {" · "}{new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                        {c.prUrl && (
                          <> · <a href={c.prUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)" }}>View PR ↗</a></>
                        )}
                      </div>
                    </div>

                    <div className={styles.queueItemActions}>
                      <form action={`/api/admin/contributions/${c.id}`} method="POST" style={{ display: "contents" }}>
                        <input type="hidden" name="action" value="approve" />
                        <button
                          type="submit"
                          className="btn btn--primary btn--sm"
                          id={`approve-${c.id}`}
                          formAction={`/api/admin/contributions/${c.id}`}
                        >
                          Approve
                        </button>
                      </form>
                      <form action={`/api/admin/contributions/${c.id}`} method="POST" style={{ display: "contents" }}>
                        <input type="hidden" name="action" value="changes_requested" />
                        <button
                          type="submit"
                          className="btn btn--secondary btn--sm"
                          id={`changes-${c.id}`}
                        >
                          Request Changes
                        </button>
                      </form>
                      <form action={`/api/admin/contributions/${c.id}`} method="POST" style={{ display: "contents" }}>
                        <input type="hidden" name="action" value="reject" />
                        <button
                          type="submit"
                          className="btn btn--ghost btn--sm"
                          id={`reject-${c.id}`}
                          style={{ color: "#ef4444" }}
                        >
                          Reject
                        </button>
                      </form>
                    </div>
                  </div>

                  {c.reviewNotes && (
                    <div className={styles.reviewNotes}>
                      <strong>Review notes:</strong> {c.reviewNotes}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Recently reviewed */}
        {recentlyReviewed.length > 0 && (
          <>
            <h2 className={styles.cardTitle}>Recently Reviewed</h2>
            <div className={`card ${styles.tableContainer}`}>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    {["Skill", "Type", "By", "Status", "Updated"].map(h => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recentlyReviewed.map((c) => {
                    const badge = STATUS_BADGE[c.status] ?? STATUS_BADGE.pending;
                    return (
                      <tr key={c.id}>
                        <td style={{ fontWeight: 600 }}>{c.skillName}</td>
                        <td style={{ color: "var(--text-secondary)" }}>{TYPE_LABEL[c.type] ?? c.type}</td>
                        <td style={{ color: "var(--text-secondary)" }}>{c.user.githubHandle ?? c.user.name ?? "—"}</td>
                        <td>
                          <span className="badge" style={{ background: `${badge.color}20`, color: badge.color, borderColor: `${badge.color}40` }}>{badge.label}</span>
                        </td>
                        <td style={{ color: "var(--text-tertiary)" }}>
                          {new Date(c.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

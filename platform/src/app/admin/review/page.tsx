import { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import Link from "next/link";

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
            <Link key={href} href={href} className="nav__link" style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
              <span>{icon}</span>{label}
              {label === "PR Review" && contributions.length > 0 && (
                <span style={{ marginLeft: "auto", background: "var(--accent)", color: "white", fontSize: "10px", fontWeight: 700, padding: "1px 6px", borderRadius: "var(--radius-full)" }}>
                  {contributions.length}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </aside>

      <main style={{ padding: "var(--space-8)", overflowX: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-8)" }}>
          <div>
            <h1 style={{ marginBottom: "var(--space-1)" }}>Review Queue</h1>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)" }}>
              {contributions.length} pending · approve or request changes
            </p>
          </div>
        </div>

        {/* Pending queue */}
        {contributions.length === 0 ? (
          <div className="card" style={{ textAlign: "center", padding: "var(--space-16)" }}>
            <div style={{ fontSize: "3rem", marginBottom: "var(--space-4)" }}>✅</div>
            <h2>Queue is clear</h2>
            <p style={{ color: "var(--text-secondary)", marginTop: "var(--space-3)" }}>No pending contributions at this time.</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)", marginBottom: "var(--space-12)" }}>
            {contributions.map((c) => {
              const badge = STATUS_BADGE[c.status] ?? STATUS_BADGE.pending;
              return (
                <div key={c.id} className="card" id={`contribution-${c.id}`}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-4)", flexWrap: "wrap" }}>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center", flexWrap: "wrap", marginBottom: "var(--space-2)" }}>
                        <span style={{ fontWeight: 800, fontSize: "var(--text-base)" }}>{c.skillName}</span>
                        <span className="badge" style={{ background: `${badge.color}20`, color: badge.color, borderColor: `${badge.color}40` }}>
                          {badge.label}
                        </span>
                        <span className="badge">{TYPE_LABEL[c.type] ?? c.type}</span>
                      </div>
                      <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", marginBottom: "var(--space-3)", lineHeight: 1.6 }}>
                        {c.description}
                      </p>
                      <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                        By <strong>{c.user.githubHandle ?? c.user.name ?? c.user.email ?? "Unknown"}</strong>
                        {" · "}{new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                        {c.prUrl && (
                          <> · <a href={c.prUrl} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)" }}>View PR ↗</a></>
                        )}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: "var(--space-3)", flexShrink: 0, alignItems: "flex-start" }}>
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
                    <div style={{ marginTop: "var(--space-4)", padding: "var(--space-3)", background: "var(--surface-2)", borderRadius: "var(--radius-md)", fontSize: "var(--text-sm)" }}>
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
            <h2 style={{ marginBottom: "var(--space-5)", fontSize: "var(--text-lg)" }}>Recently Reviewed</h2>
            <div className="card" style={{ padding: 0, overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--surface-2)" }}>
                    {["Skill", "Type", "By", "Status", "Updated"].map(h => (
                      <th key={h} style={{ textAlign: "left", padding: "var(--space-3) var(--space-4)", fontWeight: 600, color: "var(--text-tertiary)", fontSize: "var(--text-xs)", textTransform: "uppercase" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recentlyReviewed.map((c) => {
                    const badge = STATUS_BADGE[c.status] ?? STATUS_BADGE.pending;
                    return (
                      <tr key={c.id} style={{ borderBottom: "1px solid var(--surface-2)" }}>
                        <td style={{ padding: "var(--space-3) var(--space-4)", fontWeight: 600 }}>{c.skillName}</td>
                        <td style={{ padding: "var(--space-3) var(--space-4)", color: "var(--text-secondary)" }}>{TYPE_LABEL[c.type] ?? c.type}</td>
                        <td style={{ padding: "var(--space-3) var(--space-4)", color: "var(--text-secondary)" }}>{c.user.githubHandle ?? c.user.name ?? "—"}</td>
                        <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                          <span className="badge" style={{ background: `${badge.color}20`, color: badge.color, borderColor: `${badge.color}40` }}>{badge.label}</span>
                        </td>
                        <td style={{ padding: "var(--space-3) var(--space-4)", color: "var(--text-tertiary)" }}>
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

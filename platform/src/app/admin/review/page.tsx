import { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";
import { DiffViewer } from "@/components/admin/DiffViewer";
import { SearchInput } from "@/components/ui/SearchInput";

export const dynamic = "force-dynamic";
import Link from "next/link";
import styles from "../Admin.module.css";
import { ADMIN_NAV } from "../nav";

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

type ReviewContribution = {
  id: string;
  status: string;
  skillName: string;
  type: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  prUrl: string | null;
  reviewNotes: string | null;
  sourceContent: string | null;
  artifactSha256: string | null;
  securityReport: string | null;
  user: { name: string | null; email: string | null; githubHandle: string | null };
};

export default async function AdminReviewPage(props: {
  searchParams?: Promise<{ q?: string }>;
}) {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  const resolvedParams = await props.searchParams;
  const searchQuery = (resolvedParams?.q || "").toLowerCase().trim();

  let contributions: ReviewContribution[] = [];
  let recentlyReviewed: ReviewContribution[] = [];
  let dataAvailable = true;
  let canonicalSkillMap = new Map<string, string>();

  try {
    const [pendingRows, reviewedRows, skills] = await Promise.all([
      prisma.contribution.findMany({
        where: { status: { in: ["pending", "changes_requested"] } },
        orderBy: { createdAt: "desc" },
        include: { user: { select: { name: true, email: true, githubHandle: true } } },
      }),
      prisma.contribution.findMany({
        where: { status: { in: ["approved", "rejected"] } },
        orderBy: { updatedAt: "desc" },
        take: 10,
        include: { user: { select: { name: true, email: true, githubHandle: true } } },
      }),
      getAllSkills().catch(() => []),
    ]);

    contributions = pendingRows;
    recentlyReviewed = reviewedRows;
    canonicalSkillMap = new Map(skills.map((s) => [s.skillName, s.content]));
  } catch {
    dataAvailable = false;
    process.stderr.write("[SkillOS Admin] Review data is unavailable.\n");
  }

  // Filter contributions if search query present
  if (searchQuery) {
    contributions = contributions.filter(
      (c) =>
        c.skillName.toLowerCase().includes(searchQuery) ||
        (c.description && c.description.toLowerCase().includes(searchQuery)) ||
        (c.user.name && c.user.name.toLowerCase().includes(searchQuery)) ||
        (c.user.githubHandle && c.user.githubHandle.toLowerCase().includes(searchQuery))
    );
  }

  return (
    <div className={styles.adminLayout}>
      {/* Sidebar */}
      <aside className={styles.adminSidebar}>
        <div className={styles.sidebarHeader}>Admin</div>
        <nav className={styles.navMenu}>
          {ADMIN_NAV.map(({ href, icon: Icon, label }) => (
            <Link
              key={href}
              href={href}
              className={`${styles.navLink} ${href === "/admin/review" ? styles.navLinkActive : ""}`}
            >
              <span className={styles.navIcon}><Icon size={17} aria-hidden="true" /></span>{label}
              {label === "PR Review" && dataAvailable && contributions.length > 0 && (
                <span className={styles.navBadge}>
                  {contributions.length}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </aside>

      <div className={styles.adminMain}>
        <div className={styles.reviewHeader}>
          <div>
            <h1>Review Queue</h1>
            <p className={styles.reviewSubtitle}>
              {dataAvailable ? `${contributions.length} pending · approve or request changes` : "Review data is temporarily unavailable. No action is being inferred."}
            </p>
          </div>
          <div style={{ minWidth: "300px" }}>
            <SearchInput placeholder="Search queue by skill, author, rationale..." />
          </div>
        </div>

        {/* Pending queue */}
        {!dataAvailable ? (
          <div className={`card ${styles.emptyQueue}`} role="status">
            <div className={styles.emptyQueueIcon}><WarningCircle size={32} weight="duotone" aria-hidden="true" /></div>
            <h2>Review queue unavailable</h2>
            <p className={styles.emptyQueueDesc}>No approval or rejection actions are shown until storage recovers.</p>
          </div>
        ) : contributions.length === 0 ? (
          <div className={`card ${styles.emptyQueue}`}>
            <div className={styles.emptyQueueIcon}><CheckCircle size={32} weight="duotone" aria-hidden="true" /></div>
            <h2>Queue is clear</h2>
            <p className={styles.emptyQueueDesc}>No pending contributions matching criteria at this time.</p>
          </div>
        ) : (
          <div className={styles.queueList}>
            {contributions.map((c) => {
              const badge = STATUS_BADGE[c.status] ?? STATUS_BADGE.pending;
              const canonicalSkillContent = canonicalSkillMap.get(c.skillName) || "";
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
                      {c.sourceContent ? (
                        <details className={styles.reviewArtifact}>
                          <summary>Inspect submitted artifact, SDS component diff, and admission evidence</summary>
                          <p className={styles.artifactHash}>SHA-256: {c.artifactSha256 ?? "not recorded"}</p>
                          {c.securityReport && <pre className={styles.artifactEvidence}>{c.securityReport}</pre>}
                          <div style={{ marginTop: "0.75rem", marginBottom: "0.75rem" }}>
                            <DiffViewer
                              before={c.type === "new_skill" ? "" : canonicalSkillContent}
                              after={c.sourceContent}
                            />
                          </div>
                        </details>
                      ) : (
                        <p className={styles.artifactUnavailable}>No submitted artifact was retained for this legacy contribution. Do not approve it as an external skill without source evidence.</p>
                      )}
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
        {dataAvailable && recentlyReviewed.length > 0 && (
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
      </div>
    </div>
  );
}

import { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import { getAllSkills } from "@/lib/skill-reader";
import { SearchInput } from "@/components/ui/SearchInput";
import { ReviewQueue, type ReviewContribution } from "@/components/admin/ReviewQueue";
import Link from "next/link";
import styles from "../Admin.module.css";
import { ADMIN_NAV } from "../nav";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Review Queue — Admin — SkillOS Labs Inc" };

export default async function AdminReviewPage(props: {
  searchParams?: Promise<{ q?: string }>;
}) {
  const session = await auth();
  if (!session || (session.user.role !== "admin" && session.user.role !== "platform_owner")) redirect("/dashboard");

  const resolvedParams = await props.searchParams;
  const searchQuery = (resolvedParams?.q || "").toLowerCase().trim();

  let contributions: ReviewContribution[] = [];
  let recentlyReviewed: ReviewContribution[] = [];
  let dataAvailable = true;
  let canonicalSkillMap: Record<string, string> = {};

  try {
    const [pendingRows, reviewedRows, sourceReleaseRows, skills] = await Promise.all([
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
      prisma.contribution.findMany({
        where: { status: "approved", skillId: null, sourceContent: { not: null } },
        orderBy: { updatedAt: "desc" },
        take: 100,
        include: { user: { select: { name: true, email: true, githubHandle: true } } },
      }),
      getAllSkills().catch(() => []),
    ]);

    // Normalise dates to strings so the client component receives plain JSON
    contributions = pendingRows.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
    const packagedNames = new Set(skills
      .filter((skill) => /^(?:\.\.\/)*registry\/tier-[0-4]\//.test(skill.filePath.replace(/\\/g, "/")))
      .map((skill) => skill.skillName.trim().toLowerCase().replace(/-/g, "_")));
    const sourceReleaseCandidates = sourceReleaseRows
      .filter((contribution) => packagedNames.has(contribution.skillName.trim().toLowerCase().replace(/-/g, "_")))
      .map((c) => ({
        ...c,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        sourceReleasePending: true,
      }));
    recentlyReviewed = reviewedRows.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      sourceReleasePending: false,
    }));
    const recentIds = new Set(recentlyReviewed.map((contribution) => contribution.id));
    recentlyReviewed = [
      ...sourceReleaseCandidates.filter((contribution) => !recentIds.has(contribution.id)),
      ...recentlyReviewed.map((contribution) => sourceReleaseCandidates.find((candidate) => candidate.id === contribution.id) ?? contribution),
    ];
    canonicalSkillMap = Object.fromEntries(skills.map((s) => [s.skillName, s.content]));
  } catch {
    dataAvailable = false;
    console.error("[SkillOS Labs Inc Admin] Review data is unavailable.\n");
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
                <span className={styles.navBadge}>{contributions.length}</span>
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
              {dataAvailable
                ? `${contributions.length} pending · approve, request changes, or reject`
                : "Review data is temporarily unavailable. No action is being inferred."}
            </p>
          </div>
          <div style={{ minWidth: "300px" }}>
            <SearchInput placeholder="Search queue by skill, author, rationale..." />
          </div>
        </div>

        {!dataAvailable ? (
          <div className={`card ${styles.emptyQueue}`} role="status">
            <div className={styles.emptyQueueIcon}><WarningCircle size={32} weight="duotone" aria-hidden="true" /></div>
            <h2>Review queue unavailable</h2>
            <p className={styles.emptyQueueDesc}>No approval or rejection actions are shown until storage recovers.</p>
          </div>
        ) : (
          <ReviewQueue
            initialContributions={contributions}
            recentlyReviewed={recentlyReviewed}
            canonicalSkillMap={canonicalSkillMap}
          />
        )}
      </div>
    </div>
  );
}

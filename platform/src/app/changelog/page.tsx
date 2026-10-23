import type { Metadata } from "next";
import { Warning } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import { PUBLIC_CHANGELOG_PAGE_SIZE } from "@/lib/changelog-query-policy";
import styles from "./Changelog.module.css";
import { ChangelogClient, SerializedChangelogEntry } from "./ChangelogClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Changelog — SkillOS Labs Inc",
  description: "Published release notes and admin-synced commit summaries from SkillOS Labs Inc.",
};

export default async function ChangelogPage(props: {
  searchParams: Promise<{ page?: string }>;
}): Promise<React.JSX.Element> {
  const searchParams = await props.searchParams;
  const requestedPage = typeof searchParams.page === "string" && /^\d+$/.test(searchParams.page)
    ? Number.parseInt(searchParams.page, 10)
    : 1;
  const pageNumber = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  let entries: Awaited<ReturnType<typeof prisma.changelogEntry.findMany>> = [];
  let totalEntries = 0;
  let unavailable = false;
  let safePageNumber = pageNumber;
  try {
    totalEntries = await prisma.changelogEntry.count({ where: { visibility: "PUBLIC" } });
    const pageCount = Math.max(1, Math.ceil(totalEntries / PUBLIC_CHANGELOG_PAGE_SIZE));
    safePageNumber = Math.min(pageNumber, pageCount);
    entries = await prisma.changelogEntry.findMany({
      where: { visibility: "PUBLIC" }, // INTERNAL entries (security, infra) are never surfaced here
      orderBy: [{ releaseDate: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      skip: (safePageNumber - 1) * PUBLIC_CHANGELOG_PAGE_SIZE,
      take: PUBLIC_CHANGELOG_PAGE_SIZE,
    });
  } catch (error) {
    unavailable = true;
    console.error(`[changelog/page] database query failed: ${error instanceof Error ? error.name : "unknown"}\n`);
  }

  const serializedEntries: SerializedChangelogEntry[] = entries.map((entry) => ({
    id: entry.id,
    version: entry.version,
    releaseDate: entry.releaseDate.toISOString(),
    type: entry.type as SerializedChangelogEntry["type"],
    title: entry.title,
    description: entry.description,
    technicalDetails: entry.technicalDetails,
    affectedSections: entry.affectedSections,
    repairRef: entry.repairRef,
    buildRef: entry.buildRef,
    isBreaking: entry.isBreaking,
    commitHash: null, // Commit IDs are hidden from public display
  }));

  const pageCount = Math.max(1, Math.ceil(totalEntries / PUBLIC_CHANGELOG_PAGE_SIZE));

  return (
    <div className="container section">
      <header className={styles.header}>
        <p className={styles.eyebrow}>Release history</p>
        <h1>Changelog</h1>
        <p>
          Published release notes include manually authored entries and summaries created by the admin-triggered Git sync. Synced summaries are automated commit parsing, not semantic review or a complete commit history.
        </p>
      </header>

      {unavailable ? (
        <div className={styles.empty} role="status">
          <Warning size={30} aria-hidden="true" />
          <p>The changelog is temporarily unavailable. No release claim can be made from this page right now.</p>
        </div>
      ) : (
        <ChangelogClient
          entries={serializedEntries}
          currentPage={safePageNumber}
          pageCount={pageCount}
          pageSize={PUBLIC_CHANGELOG_PAGE_SIZE}
          totalEntries={totalEntries}
        />
      )}
    </div>
  );
}

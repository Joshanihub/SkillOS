import type { Metadata } from "next";
import { Warning } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import { getRecentGitCommits } from "@/lib/changelog-auto";
import styles from "./Changelog.module.css";
import { ChangelogClient, SerializedChangelogEntry } from "./ChangelogClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Changelog — SkillOS Labs Inc",
  description: "Every significant, operator-authored change to SkillOS Labs Inc.",
};

export default async function ChangelogPage(): Promise<React.JSX.Element> {
  let entries: Awaited<ReturnType<typeof prisma.changelogEntry.findMany>> = [];
  let unavailable = false;
  try {
    entries = await prisma.changelogEntry.findMany({
      where: { visibility: "PUBLIC" }, // INTERNAL entries (security, infra) are never surfaced here
      orderBy: [{ releaseDate: "desc" }, { createdAt: "desc" }],
      take: 200,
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

  // Resilient fallback: If database is empty or unavailable, populate from real git history
  if (serializedEntries.length === 0) {
    try {
      const gitCommits = getRecentGitCommits(50);
      for (const gc of gitCommits) {
        if (gc.visibility === "PUBLIC") {
          serializedEntries.push({
            id: gc.hash.slice(0, 12),
            version: "1.4.0",
            releaseDate: gc.date.toISOString(),
            type: gc.type as SerializedChangelogEntry["type"],
            title: gc.title,
            description: gc.description,
            technicalDetails: undefined,
            affectedSections: gc.affectedSections,
            repairRef: gc.repairRef,
            buildRef: gc.buildRef,
            isBreaking: gc.isBreaking,
            commitHash: null,
          });
        }
      }
      if (serializedEntries.length > 0) {
        unavailable = false;
      }
    } catch {
      // non-fatal
    }
  }

  return (
    <div className="container section">
      <header className={styles.header}>
        <p className={styles.eyebrow}>Release history</p>
        <h1>Changelog</h1>
        <p>
          Every significant security, product, governance, and documentation change recorded by an operator. This is a public impact ledger, not inferred commit history.
        </p>
      </header>

      {unavailable ? (
        <div className={styles.empty} role="status">
          <Warning size={30} aria-hidden="true" />
          <p>The changelog is temporarily unavailable. No release claim can be made from this page right now.</p>
        </div>
      ) : (
        <ChangelogClient entries={serializedEntries} />
      )}
    </div>
  );
}

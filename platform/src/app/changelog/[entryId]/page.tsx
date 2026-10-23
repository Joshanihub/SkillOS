import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import styles from "../Changelog.module.css";

export const dynamic = "force-dynamic";

interface ChangelogEntryPageProps {
  params: Promise<{ entryId: string }>;
}

const getPublicChangelogEntry = cache(async (entryId: string) => {
  return prisma.changelogEntry.findFirst({
    where: { id: entryId, visibility: "PUBLIC" },
    select: {
      id: true,
      version: true,
      releaseDate: true,
      type: true,
      title: true,
      description: true,
      technicalDetails: true,
      affectedSections: true,
      repairRef: true,
      buildRef: true,
      isBreaking: true,
    },
  });
});

export async function generateMetadata(props: ChangelogEntryPageProps): Promise<Metadata> {
  const { entryId } = await props.params;
  const entry = await getPublicChangelogEntry(entryId);

  return entry
    ? {
        title: `${entry.title} — SkillOS Changelog`,
        description: entry.description.slice(0, 160),
      }
    : { title: "Changelog entry not found — SkillOS Labs Inc" };
}

export default async function ChangelogEntryPage(props: ChangelogEntryPageProps): Promise<React.JSX.Element> {
  const { entryId } = await props.params;
  const entry = await getPublicChangelogEntry(entryId);
  if (!entry) notFound();

  const references = [entry.repairRef, entry.buildRef].filter((reference): reference is string => Boolean(reference));

  return (
    <main className="container section">
      <p className={styles.backLink}>
        <Link href="/changelog"><ArrowLeft size={16} aria-hidden="true" /> Back to changelog</Link>
      </p>
      <article className={styles.detail}>
        <div className={styles.detailMeta}>
          <FileText size={18} aria-hidden="true" />
          <span>{entry.type}</span>
          <span>v{entry.version}</span>
          <time dateTime={entry.releaseDate.toISOString()}>
            {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(entry.releaseDate)}
          </time>
          {entry.isBreaking && <span className={styles.breaking}>Breaking</span>}
        </div>
        <h1>{entry.title}</h1>
        <p className={styles.detailDescription}>{entry.description}</p>
        {entry.technicalDetails && (
          <section aria-labelledby="technical-details-heading">
            <h2 id="technical-details-heading">Technical details</h2>
            <p className={styles.detailDescription}>{entry.technicalDetails}</p>
          </section>
        )}
        {entry.affectedSections.length > 0 && (
          <p className={styles.references}>Affected: {entry.affectedSections.join(", ")}</p>
        )}
        {references.length > 0 && (
          <p className={styles.references}>Reference: {references.join(" · ")}</p>
        )}
      </article>
    </main>
  );
}

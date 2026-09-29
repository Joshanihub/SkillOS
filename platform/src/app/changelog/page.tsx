import type { Metadata } from "next";
import { Clock, FileText, Gavel, Lightbulb, ShieldCheck, Warning, Wrench } from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import styles from "./Changelog.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Changelog — SkillOS Labs Inc",
  description: "Every significant, operator-authored change to SkillOS Labs Inc.",
};

const TYPE_CONFIG = {
  FEATURE: { label: "Feature", Icon: Lightbulb },
  FIX: { label: "Fix", Icon: Wrench },
  SECURITY: { label: "Security", Icon: ShieldCheck },
  BREAKING: { label: "Breaking", Icon: Warning },
  IMPROVEMENT: { label: "Improvement", Icon: Lightbulb },
  GOVERNANCE: { label: "Governance", Icon: Gavel },
  DOCS: { label: "Documentation", Icon: FileText },
} as const;

export default async function ChangelogPage(): Promise<React.JSX.Element> {
  let entries: Awaited<ReturnType<typeof prisma.changelogEntry.findMany>> = [];
  let unavailable = false;
  try {
    entries = await prisma.changelogEntry.findMany({ orderBy: [{ releaseDate: "desc" }, { createdAt: "desc" }], take: 100 });
  } catch (error) {
    unavailable = true;
    console.error(`[changelog/page] unavailable: ${error instanceof Error ? error.name : "unknown"}\n`);
  }

  const entriesByVersion = entries.reduce<Record<string, typeof entries>>((groups, entry) => {
    (groups[entry.version] ??= []).push(entry);
    return groups;
  }, {});

  return (
    <div className="container section">
      <header className={styles.header}>
        <p className={styles.eyebrow}>Release history</p>
        <h1>Changelog</h1>
        <p>Every significant security, product, governance, and documentation change recorded by an operator. This is a public impact ledger, not inferred commit history.</p>
      </header>

      {unavailable ? <div className={styles.empty} role="status"><Warning size={30} aria-hidden="true" /><p>The changelog is temporarily unavailable. No release claim can be made from this page right now.</p></div>
        : entries.length === 0 ? <div className={styles.empty}><Clock size={30} weight="duotone" aria-hidden="true" /><p>No changelog entries have been published yet.</p></div>
          : Object.entries(entriesByVersion).map(([version, versionEntries]) => (
            <section key={version} className={styles.versionSection} aria-labelledby={`version-${version}`}>
              <div className={styles.versionHeader}>
                <h2 id={`version-${version}`}>v{version}</h2>
                <time dateTime={versionEntries[0].releaseDate.toISOString()}>{formatDate(versionEntries[0].releaseDate)}</time>
              </div>
              <ol className={styles.entryList}>
                {versionEntries.map((entry) => {
                  const typeConfig = TYPE_CONFIG[entry.type];
                  const Icon = typeConfig.Icon;
                  return <li key={entry.id} className={styles.entry}>
                    <div className={styles.entryType}><Icon size={18} weight="duotone" aria-hidden="true" /><span>{typeConfig.label}</span>{entry.isBreaking && <span className={styles.breaking}>Breaking</span>}</div>
                    <div><h3>{entry.title}</h3><p>{entry.description}</p>
                      {entry.technicalDetails && <details><summary>Technical details</summary><p>{entry.technicalDetails}</p></details>}
                      {(entry.repairRef || entry.buildRef || entry.commitHash) && <p className={styles.references}>Reference: {[entry.repairRef, entry.buildRef, entry.commitHash ? `commit ${entry.commitHash}` : null].filter(Boolean).join(" · ")}</p>}
                      {entry.affectedSections.length > 0 && <p className={styles.sections}>Affected: {entry.affectedSections.join(", ")}</p>}
                    </div>
                  </li>;
                })}
              </ol>
            </section>
          ))}
    </div>
  );
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

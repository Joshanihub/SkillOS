import { Database, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMemoryReadWhere } from "@/lib/memory-access";
import { RefreshProjectIntelligenceButton } from "./RefreshProjectIntelligenceButton";
import { MemoryManager, type ClientMemoryRecord } from "./MemoryManager";
import styles from "./ProjectIntelligence.module.css";

export const dynamic = "force-dynamic";

/**
 * Shows the authenticated user's latest Project Intelligence snapshot.
 * Failure mode: unavailable storage renders an explicit unavailable state; no memory summary is fabricated.
 */
export default async function MemoryPage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  let pid: { content: string; createdAt: Date; sources: string } | null = null;
  let rawMemories: Array<{
    id: string;
    title: string;
    category: string;
    content: string;
    tags: string[];
    isSeeded: boolean;
    authorSkill: string | null;
    timestamp: Date;
    userId: string | null;
  }> = [];
  let storageUnavailable = false;
  try {
    const [fetchedPid, fetchedMemories] = await Promise.all([
      prisma.projectIntelligenceRecord.findFirst({
        where: { userId: session.user.id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { content: true, createdAt: true, sources: true },
      }),
      prisma.memoryRecord.findMany({
        where: getMemoryReadWhere(session.user.id),
        orderBy: { timestamp: "desc" },
        take: 50,
      }),
    ]);
    pid = fetchedPid;
    rawMemories = fetchedMemories;
  } catch (error) {
    storageUnavailable = true;
    console.error("[project-intelligence] dashboard read failed", error instanceof Error ? error.name : "unknown");
  }

  const clientRecords: ClientMemoryRecord[] = rawMemories.map((m) => ({
    id: m.id,
    title: m.title,
    category: m.category,
    content: m.content,
    tags: m.tags,
    isSeeded: m.isSeeded,
    authorSkill: m.authorSkill,
    timestamp: m.timestamp.toISOString(),
    isOwner: m.userId === session.user.id,
  }));

  let sourceCount = 0;
  if (pid) {
    try {
      const sources: unknown = JSON.parse(pid.sources);
      sourceCount = Array.isArray(sources) ? sources.length : 0;
    } catch {
      storageUnavailable = true;
      pid = null;
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <span className={styles.overline}>Persistent Context</span>
          <h1>Project Intelligence</h1>
          <p>A saved snapshot of your recorded platform memory and consequential decisions. It is private to your account; the application refresh flow creates a new version.</p>
        </div>
        <Database size={44} weight="duotone" aria-hidden="true" className={styles.headerIcon} />
      </header>

      <section className={styles.notice} aria-label="External synchronization status">
        <WarningCircle size={20} weight="duotone" aria-hidden="true" />
        <p><strong>Provider not configured.</strong> This platform stores PID snapshots locally. It does not currently pin or sync them to external AI project knowledge.</p>
      </section>

      {storageUnavailable ? (
        <section className={styles.unavailable} role="status">
          <WarningCircle size={28} weight="duotone" aria-hidden="true" />
          <div>
            <h2>Project Intelligence storage is unavailable</h2>
            <p>No snapshot is being inferred. Verify the database migration and connection before generating or reading PID records.</p>
          </div>
        </section>
      ) : (
        <>
          <section className={styles.actions}>
            <div>
              <h2>{pid ? "Refresh snapshot" : "Generate first snapshot"}</h2>
              <p>A new snapshot is generated from memory and decisions you can access. Earlier snapshots remain available in storage.</p>
            </div>
            <RefreshProjectIntelligenceButton />
          </section>

          {pid ? (
            <section className={styles.snapshot}>
              <div className={styles.snapshotHeader}>
                <div>
                  <span className={styles.overline}>Latest snapshot</span>
                  <h2>Recorded context</h2>
                </div>
                <p>{sourceCount} source record{sourceCount === 1 ? "" : "s"} · {pid.createdAt.toLocaleString("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC</p>
              </div>
              <pre className={styles.content}>{pid.content}</pre>
            </section>
          ) : (
            <section className={styles.empty}>
              <Database size={28} weight="duotone" aria-hidden="true" />
              <p>No Project Intelligence snapshot exists yet. Generate one after recording real project memory or decisions.</p>
            </section>
          )}
        </>
      )}

      <MemoryManager initialRecords={clientRecords} />
    </div>
  );
}

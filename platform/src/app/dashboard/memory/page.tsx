import { Database, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RefreshProjectIntelligenceButton } from "./RefreshProjectIntelligenceButton";
import styles from "./ProjectIntelligence.module.css";

export const dynamic = "force-dynamic";

/**
 * Shows the authenticated user's latest immutable PID snapshot.
 * Failure mode: unavailable storage renders an explicit unavailable state; no memory summary is fabricated.
 */
export default async function MemoryPage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  let pid: { content: string; createdAt: Date; sources: string } | null = null;
  let storageUnavailable = false;
  try {
    pid = await prisma.projectIntelligenceRecord.findFirst({
      where: { userId: session.user.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { content: true, createdAt: true, sources: true },
    });
  } catch (error) {
    storageUnavailable = true;
    console.error("[project-intelligence] dashboard read failed", error instanceof Error ? error.name : "unknown");
  }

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
          <p>An append-only snapshot of your recorded platform memory and consequential decisions. It is private to your account.</p>
        </div>
        <Database size={44} weight="duotone" aria-hidden="true" className={styles.headerIcon} />
      </header>

      <section className={styles.notice} aria-label="External synchronization status">
        <WarningCircle size={20} weight="duotone" aria-hidden="true" />
        <p><strong>Provider not configured.</strong> This platform stores PID snapshots locally. It does not currently pin or sync them to Claude or Codex project knowledge.</p>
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
              <p>A new immutable record is generated from your accessible memory and decisions. Existing snapshots remain preserved.</p>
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
    </div>
  );
}

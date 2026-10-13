import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ADMIN_NAV } from "../nav";
import styles from "../Admin.module.css";
import { ChangelogEntryForm } from "./ChangelogEntryForm";
import { ChangelogVisibilityTable } from "./ChangelogVisibilityTable";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Changelog — SkillOS Labs Inc Admin" };

export default async function AdminChangelogPage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  let entries: Array<{
    id: string;
    version: string;
    type: string;
    title: string;
    releaseDate: Date;
    isBreaking: boolean;
    visibility: string;
    source: string;
  }> = [];
  let dataAvailable = true;

  try {
    entries = await prisma.changelogEntry.findMany({
      // Admin view sees ALL entries regardless of visibility
      orderBy: [{ releaseDate: "desc" }, { createdAt: "desc" }],
      take: 100,
      select: {
        id: true,
        version: true,
        type: true,
        title: true,
        releaseDate: true,
        isBreaking: true,
        visibility: true,
        source: true,
      },
    });
  } catch (error) {
    dataAvailable = false;
    console.error(`[admin/changelog] unavailable: ${error instanceof Error ? error.name : "unknown"}\n`);
  }

  return (
    <div className={styles.adminLayout}>
      <aside className={styles.adminSidebar}>
        <p className={styles.sidebarHeader}>Admin</p>
        <nav className={styles.navMenu}>
          {ADMIN_NAV.map(({ href, icon: Icon, label }) => (
            <Link
              key={href}
              href={href}
              className={`${styles.navLink} ${href === "/admin/changelog" ? styles.navLinkActive : ""}`}
            >
              <span className={styles.navIcon}><Icon size={17} aria-hidden="true" /></span>
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className={styles.adminMain}>
        <h1 className={styles.pageTitle}>Changelog</h1>
        <p className={styles.reviewSubtitle}>
          Public ledger of meaningful release changes. INTERNAL entries are visible only here — promote them to PUBLIC after operator review.
        </p>

        <ChangelogEntryForm />

        <section className="card" style={{ marginTop: "var(--space-6)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-4)" }}>
            <h2 className={styles.cardTitle} style={{ margin: 0 }}>All entries</h2>
            <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
              {entries.filter((e) => e.visibility === "INTERNAL").length} hidden from public
            </span>
          </div>

          {!dataAvailable ? (
            <p className={styles.emptyState} role="status">
              <WarningCircle size={16} aria-hidden="true" /> Changelog data is temporarily unavailable.
            </p>
          ) : entries.length === 0 ? (
            <p className={styles.emptyState}>No entries published yet.</p>
          ) : (
            <ChangelogVisibilityTable entries={entries} />
          )}
        </section>
      </div>
    </div>
  );
}

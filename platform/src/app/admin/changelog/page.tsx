import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ADMIN_NAV } from "../nav";
import styles from "../Admin.module.css";
import { ChangelogEntryForm } from "./ChangelogEntryForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Changelog — SkillOS Labs Inc Admin" };

export default async function AdminChangelogPage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  let entries: Array<{ id: string; version: string; type: string; title: string; releaseDate: Date; isBreaking: boolean }> = [];
  let dataAvailable = true;
  try {
    entries = await prisma.changelogEntry.findMany({ orderBy: [{ releaseDate: "desc" }, { createdAt: "desc" }], take: 50, select: { id: true, version: true, type: true, title: true, releaseDate: true, isBreaking: true } });
  } catch (error) {
    dataAvailable = false;
    console.error(`[admin/changelog] unavailable: ${error instanceof Error ? error.name : "unknown"}\n`);
  }

  return <div className={styles.adminLayout}>
    <aside className={styles.adminSidebar}><p className={styles.sidebarHeader}>Admin</p><nav className={styles.navMenu}>{ADMIN_NAV.map(({ href, icon: Icon, label }) => <Link key={href} href={href} className={`${styles.navLink} ${href === "/admin/changelog" ? styles.navLinkActive : ""}`}><span className={styles.navIcon}><Icon size={17} aria-hidden="true" /></span>{label}</Link>)}</nav></aside>
    <div className={styles.adminMain}>
      <h1 className={styles.pageTitle}>Changelog</h1><p className={styles.reviewSubtitle}>A public, reviewable ledger of meaningful release changes.</p>
      <ChangelogEntryForm />
      <section className="card" style={{ marginTop: "var(--space-6)" }}><h2 className={styles.cardTitle}>Recent entries</h2>
        {!dataAvailable ? <p className={styles.emptyState} role="status"><WarningCircle size={16} aria-hidden="true" /> Changelog data is temporarily unavailable.</p>
          : entries.length === 0 ? <p className={styles.emptyState}>No entries published yet.</p>
            : <div className={styles.tableContainer}><table className={styles.dataTable}><thead><tr><th scope="col">Date</th><th scope="col">Version</th><th scope="col">Type</th><th scope="col">Title</th></tr></thead><tbody>{entries.map((entry) => <tr key={entry.id}><td>{entry.releaseDate.toLocaleDateString()}</td><td>v{entry.version}</td><td>{entry.type}{entry.isBreaking ? " · breaking" : ""}</td><td>{entry.title}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  </div>;
}

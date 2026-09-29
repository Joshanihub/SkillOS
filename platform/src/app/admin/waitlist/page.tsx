/**
 * admin/waitlist/page.tsx
 *
 * BUILD P — Admin Waitlist View
 *
 * Shows all WaitlistEntry records: total count, table of signups,
 * and a CSV download link. Admin-only.
 *
 * Pattern: identical auth gate to admin/review/page.tsx
 * (session present + role === "admin" → else redirect to /dashboard)
 */

import { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  UserList,
  DownloadSimple,
  EnvelopeSimple,
  CalendarBlank,
} from "@phosphor-icons/react/dist/ssr";
import { prisma } from "@/lib/prisma";
import styles from "../Admin.module.css";
import { ADMIN_NAV } from "../nav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Waitlist — Admin — SkillOS Labs Inc",
};

const SOURCE_LABEL: Record<string, string> = {
  homepage: "Homepage",
  pricing: "Pricing",
  docs: "Docs",
  cli: "CLI",
};

const PLAN_BADGE: Record<string, { label: string; color: string }> = {
  pro: { label: "Pro", color: "#e8601f" },
  team: { label: "Team", color: "#7c3aed" },
  enterprise: { label: "Enterprise", color: "#0f766e" },
};

export default async function AdminWaitlistPage() {
  const session = await auth();
  if (!session || session.user.role !== "admin") redirect("/dashboard");

  let entries: Array<{
    id: string;
    email: string;
    name: string | null;
    useCase: string | null;
    source: string;
    plan: string | null;
    createdAt: Date;
  }> = [];

  let totalCount = 0;
  let dataAvailable = true;

  try {
    [entries, totalCount] = await Promise.all([
      prisma.waitlistEntry.findMany({
        orderBy: { createdAt: "desc" },
        take: 250,
        select: {
          id: true,
          email: true,
          name: true,
          useCase: true,
          source: true,
          plan: true,
          createdAt: true,
        },
      }),
      prisma.waitlistEntry.count(),
    ]);
  } catch (dbError) {
    console.error("[admin/waitlist] database unavailable", {
      errorType: dbError instanceof Error ? dbError.name : "unknown",
    });
    dataAvailable = false;
  }

  return (
    <div className={styles.layout}>
      {/* Sidebar */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <span className={styles.sidebarTitle}>Admin</span>
        </div>
        <nav aria-label="Admin navigation">
          {ADMIN_NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`${styles.navItem} ${href === "/admin/waitlist" ? styles.navItemActive : ""}`}
            >
              <Icon size={16} weight="duotone" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <div className={styles.main}>
        {/* Header */}
        <div className={styles.pageHeader}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
            <UserList size={28} weight="duotone" style={{ color: "var(--accent)" }} aria-hidden />
            <div>
              <h1 className={styles.pageTitle}>Early Access Waitlist</h1>
              <p className={styles.pageSubtitle}>
                {dataAvailable
                  ? `${totalCount.toLocaleString()} entr${totalCount === 1 ? "y" : "ies"} — ordered newest first`
                  : "Database unavailable"}
              </p>
            </div>
          </div>

          <a
            href="/api/admin/waitlist/export"
            download
            className="btn btn--secondary"
            id="waitlist-export-btn"
            style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}
          >
            <DownloadSimple size={16} weight="bold" aria-hidden />
            Download CSV
          </a>
        </div>

        {/* Stats strip */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "var(--space-4)",
            marginBottom: "var(--space-8)",
          }}
        >
          {[
            {
              label: "Total signups",
              value: dataAvailable ? totalCount.toLocaleString() : "—",
              icon: UserList,
            },
            {
              label: "From homepage",
              value: dataAvailable
                ? entries.filter((e) => e.source === "homepage").length.toLocaleString()
                : "—",
              icon: EnvelopeSimple,
            },
            {
              label: "Most recent",
              value:
                dataAvailable && entries[0]
                  ? entries[0].createdAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })
                  : "—",
              icon: CalendarBlank,
            },
          ].map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              style={{
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-xl)",
                padding: "var(--space-5)",
                display: "flex",
                flexDirection: "column",
                gap: "var(--space-2)",
              }}
            >
              <Icon size={20} weight="duotone" style={{ color: "var(--accent)" }} aria-hidden />
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "var(--text-2xl)",
                  fontWeight: 400,
                }}
              >
                {value}
              </span>
              <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                {label}
              </span>
            </div>
          ))}
        </div>

        {/* Table */}
        {!dataAvailable ? (
          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-xl)",
              padding: "var(--space-10)",
              textAlign: "center",
              color: "var(--text-secondary)",
            }}
          >
            Database unavailable — waitlist data cannot be loaded right now.
          </div>
        ) : entries.length === 0 ? (
          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-xl)",
              padding: "var(--space-10)",
              textAlign: "center",
              color: "var(--text-secondary)",
            }}
          >
            <UserList size={40} weight="duotone" style={{ color: "var(--text-tertiary)", marginBottom: "var(--space-4)" }} aria-hidden />
            <p style={{ margin: 0 }}>No waitlist entries yet. Share the site to start collecting signups.</p>
          </div>
        ) : (
          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-xl)",
              overflow: "hidden",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
              <thead>
                <tr
                  style={{
                    background: "var(--surface-1, rgba(0,0,0,0.03))",
                    borderBottom: "1px solid var(--border-subtle)",
                  }}
                >
                  {["Email", "Name", "Use case", "Source", "Plan", "Signed up"].map((col) => (
                    <th
                      key={col}
                      scope="col"
                      style={{
                        padding: "var(--space-3) var(--space-4)",
                        textAlign: "left",
                        fontWeight: 700,
                        color: "var(--text-secondary)",
                        fontSize: "var(--text-xs)",
                        letterSpacing: "0.06em",
                        textTransform: "uppercase",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, i) => (
                  <tr
                    key={entry.id}
                    style={{
                      borderBottom:
                        i < entries.length - 1 ? "1px solid var(--border-subtle)" : "none",
                    }}
                  >
                    <td
                      style={{
                        padding: "var(--space-3) var(--space-4)",
                        fontFamily: "var(--font-mono)",
                        fontSize: "var(--text-xs)",
                        color: "var(--text-primary)",
                        maxWidth: "220px",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {entry.email}
                    </td>
                    <td
                      style={{
                        padding: "var(--space-3) var(--space-4)",
                        color: entry.name ? "var(--text-primary)" : "var(--text-tertiary)",
                        maxWidth: "140px",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {entry.name ?? <em>—</em>}
                    </td>
                    <td
                      style={{
                        padding: "var(--space-3) var(--space-4)",
                        color: entry.useCase ? "var(--text-secondary)" : "var(--text-tertiary)",
                        maxWidth: "240px",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={entry.useCase ?? undefined}
                    >
                      {entry.useCase ?? <em>—</em>}
                    </td>
                    <td style={{ padding: "var(--space-3) var(--space-4)", whiteSpace: "nowrap" }}>
                      <span
                        style={{
                          fontFamily: "var(--font-mono)",
                          fontSize: "var(--text-xs)",
                          background: "var(--surface-1, rgba(0,0,0,0.04))",
                          padding: "2px 6px",
                          borderRadius: "4px",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {SOURCE_LABEL[entry.source] ?? entry.source}
                      </span>
                    </td>
                    <td style={{ padding: "var(--space-3) var(--space-4)", whiteSpace: "nowrap" }}>
                      {entry.plan && PLAN_BADGE[entry.plan] ? (
                        <span
                          style={{
                            fontSize: "var(--text-xs)",
                            fontWeight: 700,
                            color: PLAN_BADGE[entry.plan].color,
                            background: `${PLAN_BADGE[entry.plan].color}18`,
                            padding: "2px 8px",
                            borderRadius: "4px",
                          }}
                        >
                          {PLAN_BADGE[entry.plan].label}
                        </span>
                      ) : (
                        <em style={{ color: "var(--text-tertiary)" }}>—</em>
                      )}
                    </td>
                    <td
                      style={{
                        padding: "var(--space-3) var(--space-4)",
                        fontFamily: "var(--font-mono)",
                        fontSize: "var(--text-xs)",
                        color: "var(--text-tertiary)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {entry.createdAt.toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

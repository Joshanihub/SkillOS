import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ShieldCheck,
  MagnifyingGlass,
  ArrowClockwise,
  Clock,
  User as UserIcon,
  WarningCircle,
} from "@phosphor-icons/react/dist/ssr";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ADMIN_NAV } from "../nav";
import adminStyles from "../Admin.module.css";
import styles from "./AuditLog.module.css";
import { AuditDiffViewer } from "./AuditDiffViewer";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Audit Log — SkillOS Labs Inc Admin",
  description: "Administrative events recorded by the application. The database table is not independently tamper-evident.",
};

type AuditRow = {
  id: string;
  adminId: string;
  action: string;
  targetType: string;
  targetId: string;
  before: string | null;
  after: string | null;
  ipAddress: string | null;
  createdAt: Date;
  admin: {
    id: string;
    name: string | null;
    email: string | null;
    image: string | null;
  };
};

function getActionBadgeClass(action: string): string {
  const lower = action.toLowerCase();
  if (
    lower.includes("create") ||
    lower.includes("approve") ||
    lower.includes("admit") ||
    lower.includes("enable")
  ) {
    return styles.actionBadge_create;
  }
  if (
    lower.includes("reject") ||
    lower.includes("delete") ||
    lower.includes("revoke") ||
    lower.includes("disable")
  ) {
    return styles.actionBadge_danger;
  }
  if (
    lower.includes("update") ||
    lower.includes("changed") ||
    lower.includes("modify") ||
    lower.includes("rotate")
  ) {
    return styles.actionBadge_update;
  }
  return styles.actionBadge_info;
}

function formatRelativeTime(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSec < 60) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

export default async function AdminAuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    action?: string;
    targetType?: string;
    page?: string;
  }>;
}) {
  const session = await auth();
  if (!session || session.user.role !== "platform_owner") {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const actionFilter = params.action?.trim() ?? "";
  const targetTypeFilter = params.targetType?.trim() ?? "";
  const page = Math.max(1, parseInt(params.page ?? "1", 10) || 1);
  const PAGE_SIZE = 25;
  const skip = (page - 1) * PAGE_SIZE;

  let logs: AuditRow[] = [];
  let totalCount = 0;
  let totalAllTime = 0;
  let eventsLast24h = 0;
  let uniqueAdmins = 0;
  let availableActions: { action: string; count: number }[] = [];
  let availableTargetTypes: { targetType: string; count: number }[] = [];
  let dataAvailable = true;

  try {
    const whereConditions: Record<string, unknown>[] = [];

    if (actionFilter) {
      whereConditions.push({ action: actionFilter });
    }

    if (targetTypeFilter) {
      whereConditions.push({ targetType: targetTypeFilter });
    }

    if (query) {
      whereConditions.push({
        OR: [
          { action: { contains: query, mode: "insensitive" } },
          { targetId: { contains: query, mode: "insensitive" } },
          { before: { contains: query, mode: "insensitive" } },
          { after: { contains: query, mode: "insensitive" } },
        ],
      });
    }

    const where = whereConditions.length > 0 ? { AND: whereConditions } : {};
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [
      dbLogs,
      filteredCount,
      allTimeCount,
      last24h,
      actionGroups,
      targetGroups,
      adminGroups,
    ] = await Promise.all([
      prisma.adminAuditLog.findMany({
        where,
        skip,
        take: PAGE_SIZE,
        orderBy: { createdAt: "desc" },
        include: {
          admin: {
            select: {
              id: true,
              name: true,
              email: true,
              image: true,
            },
          },
        },
      }),
      prisma.adminAuditLog.count({ where }),
      prisma.adminAuditLog.count(),
      prisma.adminAuditLog.count({ where: { createdAt: { gte: oneDayAgo } } }),
      prisma.adminAuditLog.groupBy({
        by: ["action"],
        _count: { action: true },
        orderBy: { _count: { action: "desc" } },
      }),
      prisma.adminAuditLog.groupBy({
        by: ["targetType"],
        _count: { targetType: true },
        orderBy: { _count: { targetType: "desc" } },
      }),
      prisma.adminAuditLog.groupBy({
        by: ["adminId"],
      }),
    ]);

    logs = dbLogs;
    totalCount = filteredCount;
    totalAllTime = allTimeCount;
    eventsLast24h = last24h;
    uniqueAdmins = adminGroups.length;
    availableActions = actionGroups.map((g) => ({
      action: g.action,
      count: g._count.action,
    }));
    availableTargetTypes = targetGroups.map((g) => ({
      targetType: g.targetType,
      count: g._count.targetType,
    }));
  } catch (err) {
    dataAvailable = false;
    console.error("[admin/audit-log] Audit store query failed:", err);
  }

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  function buildUrl(overrides: Record<string, string>): string {
    const p = new URLSearchParams();
    if (query) p.set("q", query);
    if (actionFilter) p.set("action", actionFilter);
    if (targetTypeFilter) p.set("targetType", targetTypeFilter);
    if (page > 1) p.set("page", String(page));

    Object.entries(overrides).forEach(([k, v]) => {
      if (v) p.set(k, v);
      else p.delete(k);
    });

    const queryStr = p.toString();
    return queryStr ? `/admin/audit-log?${queryStr}` : `/admin/audit-log`;
  }

  return (
    <div className={adminStyles.adminLayout}>
      {/* ── Sidebar ──────────────────────────────────────────────────────── */}
      <aside className={adminStyles.adminSidebar}>
        <div className={adminStyles.sidebarHeader}>Admin Console</div>
        <nav className={adminStyles.navMenu} aria-label="Admin navigation">
          {ADMIN_NAV.map(({ href, label, icon: Icon }) => {
            const isActive = href === "/admin/audit-log";
            return (
              <Link
                key={href}
                href={href}
                className={`${adminStyles.navLink} ${isActive ? adminStyles.navLinkActive : ""}`}
                aria-label={label}
              >
                <Icon size={16} weight="duotone" aria-hidden="true" />
                {label}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* ── Main Content ─────────────────────────────────────────────────── */}
      <div className={adminStyles.adminMain}>
        <div className={styles.pageWrapper}>
          {/* Header */}
          <div className={styles.headerRow}>
            <div className={styles.titleArea}>
              <h1>
                <ShieldCheck size={28} weight="fill" color="#38bdf8" aria-hidden="true" />
                Administrative Audit Log
              </h1>
              <p className={styles.subtitle}>
                Immutable record of administrative mutations, policy alterations, PR approvals,
                and consequential governance actions.
              </p>
            </div>
            <div>
              <span className={styles.badgeImmutable}>
                Append-Only Ledger · Never Deleted
              </span>
            </div>
          </div>

          {/* Database Outage Alert */}
          {!dataAvailable && (
            <div
              role="alert"
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "var(--space-3)",
                padding: "var(--space-4)",
                background: "rgba(239, 68, 68, 0.1)",
                border: "1px solid rgba(239, 68, 68, 0.3)",
                borderRadius: "var(--radius-md)",
                color: "var(--text-primary)",
              }}
            >
              <WarningCircle
                size={20}
                weight="fill"
                style={{ color: "#ef4444", flexShrink: 0, marginTop: "2px" }}
                aria-hidden="true"
              />
              <div>
                <strong>Audit database is temporarily unavailable.</strong>
                <p
                  style={{
                    margin: "var(--space-1) 0 0",
                    fontSize: "var(--text-sm)",
                    color: "var(--text-secondary)",
                  }}
                >
                  Audit records could not be read, so their current persistence state is unknown. No history is inferred.
                </p>
              </div>
            </div>
          )}

          {/* Stats Grid */}
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Total Events</span>
              <span className={styles.statValue}>{totalAllTime.toLocaleString()}</span>
              <span className={styles.statHint}>All-time recorded administrative changes</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Last 24 Hours</span>
              <span className={styles.statValue} style={{ color: "#38bdf8" }}>
                {eventsLast24h.toLocaleString()}
              </span>
              <span className={styles.statHint}>Recent operations volume</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Matching Query</span>
              <span className={styles.statValue}>{totalCount.toLocaleString()}</span>
              <span className={styles.statHint}>Filtered search results</span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>Active Administrators</span>
              <span className={styles.statValue}>{uniqueAdmins.toLocaleString()}</span>
              <span className={styles.statHint}>Distinct mutation authors</span>
            </div>
          </div>

          {/* Filters Bar */}
          <form method="GET" action="/admin/audit-log" className={styles.filterForm}>
            <div className={styles.searchBox}>
              <MagnifyingGlass
                size={16}
                weight="bold"
                color="var(--text-tertiary)"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                defaultValue={query}
                placeholder="Search action, target ID, or diff text…"
                aria-label="Search audit log"
                className={styles.searchInput}
              />
            </div>

            <select
              name="action"
              defaultValue={actionFilter}
              aria-label="Filter by action"
              className={styles.selectInput}
            >
              <option value="">All Actions ({availableActions.length})</option>
              {availableActions.map(({ action, count }) => (
                <option key={action} value={action}>
                  {action} ({count})
                </option>
              ))}
            </select>

            <select
              name="targetType"
              defaultValue={targetTypeFilter}
              aria-label="Filter by target type"
              className={styles.selectInput}
            >
              <option value="">All Targets ({availableTargetTypes.length})</option>
              {availableTargetTypes.map(({ targetType, count }) => (
                <option key={targetType} value={targetType}>
                  {targetType} ({count})
                </option>
              ))}
            </select>

            <div className={styles.filterActions}>
              <button type="submit" className="btn btn--secondary" style={{ minHeight: "38px" }}>
                Filter
              </button>
              {(query || actionFilter || targetTypeFilter) && (
                <Link href="/admin/audit-log" className={styles.resetBtn}>
                  Reset
                </Link>
              )}
            </div>
          </form>

          {/* Log Table Container */}
          <div className={styles.tableContainer}>
            {logs.length === 0 ? (
              <div className={styles.emptyState}>
                <Clock size={40} weight="thin" color="var(--text-tertiary)" aria-hidden="true" />
                <h3 className={styles.emptyStateTitle}>No audit events found</h3>
                <p className={styles.emptyStateSubtitle}>
                  {query || actionFilter || targetTypeFilter
                    ? "Try adjusting your filters or search keywords."
                    : "No administrative actions have been recorded yet."}
                </p>
              </div>
            ) : (
              <table className={styles.auditTable} aria-label="Administrative audit events">
                <thead>
                  <tr>
                    <th scope="col">Timestamp</th>
                    <th scope="col">Administrator</th>
                    <th scope="col">Action</th>
                    <th scope="col">Target</th>
                    <th scope="col">State Changes &amp; Snapshot</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => {
                    const badgeClass = getActionBadgeClass(log.action);
                    return (
                      <tr key={log.id}>
                        <td className={styles.timestampCol}>
                          <div className={styles.timeAbsolute}>
                            {new Date(log.createdAt).toISOString().replace("T", " ").slice(0, 19)}
                          </div>
                          <div className={styles.timeRelative}>
                            {formatRelativeTime(new Date(log.createdAt))}
                          </div>
                        </td>

                        <td>
                          <div className={styles.adminCol}>
                            <span className={styles.adminName}>
                              {log.admin.name || "Administrator"}
                            </span>
                            <span className={styles.adminEmail}>
                              {log.admin.email || log.adminId}
                            </span>
                            {log.ipAddress && (
                              <span className={styles.adminIp}>IP: {log.ipAddress}</span>
                            )}
                          </div>
                        </td>

                        <td>
                          <span className={`${styles.actionBadge} ${badgeClass}`}>
                            {log.action}
                          </span>
                        </td>

                        <td>
                          <div className={styles.targetCol}>
                            <span className={styles.targetType}>{log.targetType}</span>
                            <code className={styles.targetId} title={log.targetId}>
                              {log.targetId}
                            </code>
                          </div>
                        </td>

                        <td>
                          <AuditDiffViewer
                            id={log.id}
                            before={log.before}
                            after={log.after}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className={styles.pagination}>
                <span className={styles.paginationStatus}>
                  Page {page} of {totalPages} ({totalCount.toLocaleString()} total entries)
                </span>
                <div className={styles.paginationControls}>
                  <Link
                    href={buildUrl({ page: String(page - 1) })}
                    className={`${styles.pageBtn} ${page <= 1 ? styles.pageBtnDisabled : ""}`}
                    aria-disabled={page <= 1}
                    tabIndex={page <= 1 ? -1 : undefined}
                  >
                    Previous
                  </Link>
                  <Link
                    href={buildUrl({ page: String(page + 1) })}
                    className={`${styles.pageBtn} ${page >= totalPages ? styles.pageBtnDisabled : ""}`}
                    aria-disabled={page >= totalPages}
                    tabIndex={page >= totalPages ? -1 : undefined}
                  >
                    Next
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

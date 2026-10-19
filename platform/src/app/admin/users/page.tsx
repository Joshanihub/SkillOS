import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ADMIN_NAV } from "../nav";
import styles from "../Admin.module.css";
import Link from "next/link";
import {
  Buildings,
  CalendarBlank,
  Crown,
  DownloadSimple,
  EnvelopeSimple,
  Eye,
  GithubLogo,
  MagnifyingGlass,
  UsersThree,
} from "@phosphor-icons/react/dist/ssr";
import { ViewUserButton } from "./ViewUserButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Users — SkillOS Labs Inc Admin" };

type UserRow = {
  id: string;
  name: string | null;
  email: string | null;
  githubHandle: string | null;
  role: string;
  platformOwnership: { id: string } | null;
  image: string | null;
  createdAt: Date;
  subscription: {
    plan: string;
    status: string;
  } | null;
  _count: {
    contributions: number;
    orgMemberships: number;
  };
};

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; plan?: string; page?: string }>;
}) {
  const session = await auth();
  if (!session || session.user.role !== "platform_owner") redirect("/dashboard");

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const planFilter = params.plan ?? "";
  const page = Math.max(1, parseInt(params.page ?? "1", 10));
  const PAGE_SIZE = 25;
  const skip = (page - 1) * PAGE_SIZE;

  let users: UserRow[] = [];
  let totalCount = 0;
  let dataAvailable = true;

  try {
    const where = {
      AND: [
        query
          ? {
            OR: [
              { name: { contains: query, mode: "insensitive" as const } },
              { email: { contains: query, mode: "insensitive" as const } },
              { githubHandle: { contains: query, mode: "insensitive" as const } },
            ],
          }
          : {},
        planFilter
          ? { subscription: { plan: planFilter } }
          : {},
      ],
    };

    [users, totalCount] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: PAGE_SIZE,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          email: true,
          githubHandle: true,
          role: true,
          platformOwnership: { select: { id: true } },
          image: true,
          createdAt: true,
          subscription: { select: { plan: true, status: true } },
          _count: {
            select: { contributions: true, orgMemberships: true },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);
  } catch {
    dataAvailable = false;
    console.error("[admin/users] User list is unavailable.\n");
  }

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const PLAN_COLORS: Record<string, string> = {
    free: "var(--text-tertiary)",
    pro: "var(--accent)",
    team: "#8b5cf6",
    enterprise: "#f59e0b",
  };

  function buildUrl(overrides: Record<string, string>) {
    const p = new URLSearchParams();
    if (query) p.set("q", query);
    if (planFilter) p.set("plan", planFilter);
    if (page > 1) p.set("page", String(page));
    Object.entries(overrides).forEach(([k, v]) => {
      if (v) p.set(k, v);
      else p.delete(k);
    });
    return `/admin/users?${p.toString()}`;
  }

  return (
    <div className={styles.adminLayout}>
      {/* ── Sidebar ──────────────────────────────────────────────────────── */}
      <aside className={styles.adminSidebar}>
        <div className={styles.sidebarHeader}>Admin Console</div>
        <nav className={styles.navMenu} aria-label="Admin navigation">
          {ADMIN_NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={styles.navLink}
              aria-label={label}
            >
              <Icon size={16} weight="duotone" aria-hidden="true" />
              {label}
            </Link>
          ))}
          <Link
            href="/admin/users"
            className={`${styles.navLink} ${styles.navLinkActive}`}
            aria-label="Users"
            aria-current="page"
          >
            <UsersThree size={16} weight="duotone" aria-hidden="true" />
            Users
          </Link>
        </nav>
      </aside>

      {/* ── Main Content ─────────────────────────────────────────────────── */}
      <div className={styles.adminMain}>
        <div className={styles.adminHeader}>
          <div>
            <h1 className={styles.adminTitle}>
              <UsersThree size={24} weight="duotone" aria-hidden="true" />
              Users
            </h1>
            <p className={styles.adminSubtitle}>
              {dataAvailable
                ? `${totalCount.toLocaleString()} registered users`
                : "User data is temporarily unavailable."}
            </p>
          </div>
          <div>
            <a
              href={`/api/admin/users/export${query || planFilter
                ? `?${new URLSearchParams({
                  ...(query ? { q: query } : {}),
                  ...(planFilter ? { plan: planFilter } : {}),
                }).toString()}`
                : ""
                }`}
              download
              className="btn btn--secondary"
              id="users-export-btn"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "var(--space-2)",
                fontSize: "var(--text-sm)",
              }}
            >
              <DownloadSimple size={16} weight="bold" aria-hidden="true" />
              Export CSV
            </a>
          </div>
        </div>

        {/* ── Filters ────────────────────────────────────────────────── */}
        <form
          method="GET"
          action="/admin/users"
          style={{
            display: "flex",
            gap: "var(--space-3)",
            marginBottom: "var(--space-6)",
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "var(--space-2)",
              flex: "1 1 260px",
              background: "var(--surface-1)",
              border: "1px solid var(--surface-3)",
              borderRadius: "var(--radius-md)",
              padding: "0 var(--space-3)",
            }}
          >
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
              placeholder="Search by name, email, or GitHub handle…"
              aria-label="Search users"
              style={{
                border: "none",
                background: "transparent",
                outline: "none",
                padding: "var(--space-2) 0",
                width: "100%",
                fontSize: "var(--text-sm)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <select
            name="plan"
            defaultValue={planFilter}
            aria-label="Filter by plan"
            style={{
              background: "var(--surface-1)",
              border: "1px solid var(--surface-3)",
              borderRadius: "var(--radius-md)",
              padding: "var(--space-2) var(--space-3)",
              fontSize: "var(--text-sm)",
              color: "var(--text-primary)",
              cursor: "pointer",
            }}
          >
            <option value="">All plans</option>
            <option value="free">Free</option>
            <option value="pro">Pro</option>
            <option value="team">Team</option>
            <option value="enterprise">Enterprise</option>
          </select>

          <button
            type="submit"
            className="btn btn--secondary"
            style={{ fontSize: "var(--text-sm)" }}
          >
            Filter
          </button>

          {(query || planFilter) && (
            <Link
              href="/admin/users"
              className="btn btn--secondary"
              style={{ fontSize: "var(--text-sm)" }}
            >
              Clear
            </Link>
          )}
        </form>

        {/* ── Table ──────────────────────────────────────────────────── */}
        <div
          className="card"
          style={{ padding: 0, overflow: "hidden", marginBottom: "var(--space-6)" }}
        >
          {!dataAvailable ? (
            <div
              style={{ padding: "var(--space-12)", textAlign: "center", color: "var(--text-secondary)" }}
            >
              <UsersThree size={36} weight="duotone" style={{ marginBottom: "var(--space-3)", opacity: 0.4 }} />
              <p>User data is temporarily unavailable. Database may be degraded.</p>
            </div>
          ) : users.length === 0 ? (
            <div
              style={{ padding: "var(--space-12)", textAlign: "center", color: "var(--text-secondary)" }}
            >
              <MagnifyingGlass size={36} weight="duotone" style={{ marginBottom: "var(--space-3)", opacity: 0.4 }} />
              <p>No users match your search.</p>
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}
              >
                <thead>
                  <tr style={{ background: "var(--surface-1)" }}>
                    {["User", "Plan", "Role", "Contributions", "Orgs", "Joined", ""].map(
                      (h) => (
                        <th
                          key={h}
                          style={{
                            padding: "var(--space-3) var(--space-4)",
                            textAlign: "left",
                            fontWeight: 700,
                            fontSize: "var(--text-xs)",
                            textTransform: "uppercase",
                            letterSpacing: "0.08em",
                            color: "var(--text-tertiary)",
                            whiteSpace: "nowrap",
                            borderBottom: "1px solid var(--surface-2)",
                          }}
                        >
                          {h}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr
                      key={user.id}
                      style={{ borderTop: "1px solid var(--surface-2)" }}
                      id={`user-row-${user.id}`}
                    >
                      {/* User identity */}
                      <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                          {user.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={user.image}
                              alt=""
                              width={32}
                              height={32}
                              style={{ borderRadius: "50%", flexShrink: 0 }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: "50%",
                                background: "var(--surface-2)",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                              }}
                            >
                              <UsersThree size={16} weight="duotone" color="var(--text-tertiary)" />
                            </div>
                          )}
                          <div>
                            <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                              {user.name ?? "—"}
                            </div>
                            {user.email && (
                              <div
                                style={{
                                  fontSize: "var(--text-xs)",
                                  color: "var(--text-tertiary)",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "var(--space-1)",
                                }}
                              >
                                <EnvelopeSimple size={11} aria-hidden="true" />
                                {user.email}
                              </div>
                            )}
                            {user.githubHandle && (
                              <div
                                style={{
                                  fontSize: "var(--text-xs)",
                                  color: "var(--text-tertiary)",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "var(--space-1)",
                                }}
                              >
                                <GithubLogo size={11} aria-hidden="true" />
                                {user.githubHandle}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Plan */}
                      <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: "var(--text-xs)",
                            textTransform: "uppercase",
                            letterSpacing: "0.05em",
                            color: PLAN_COLORS[user.subscription?.plan ?? "free"] ?? "var(--text-tertiary)",
                          }}
                        >
                          {user.subscription?.plan ?? "free"}
                        </span>
                        {user.subscription?.status && user.subscription.status !== "active" && (
                          <span
                            style={{
                              marginLeft: "var(--space-2)",
                              fontSize: "var(--text-xs)",
                              color: "#ef4444",
                            }}
                          >
                            {user.subscription.status}
                          </span>
                        )}
                      </td>

                      {/* Role */}
                      <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                        {user.platformOwnership || user.role === "admin" ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "var(--space-1)",
                              color: "var(--accent)",
                              fontWeight: 600,
                              fontSize: "var(--text-xs)",
                            }}
                          >
                            <Crown size={12} weight="fill" /> {user.platformOwnership ? "Founder / Owner" : "Admin"}
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-tertiary)", fontSize: "var(--text-xs)" }}>
                            User
                          </span>
                        )}
                      </td>

                      {/* Contributions */}
                      <td
                        style={{
                          padding: "var(--space-3) var(--space-4)",
                          fontFamily: "var(--font-mono)",
                          fontSize: "var(--text-xs)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {user._count.contributions.toLocaleString()}
                      </td>

                      {/* Orgs */}
                      <td
                        style={{
                          padding: "var(--space-3) var(--space-4)",
                          fontSize: "var(--text-xs)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {user._count.orgMemberships > 0 ? (
                          <span style={{ display: "flex", alignItems: "center", gap: "var(--space-1)" }}>
                            <Buildings size={12} aria-hidden="true" />
                            {user._count.orgMemberships}
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-tertiary)" }}>—</span>
                        )}
                      </td>

                      {/* Joined */}
                      <td
                        style={{
                          padding: "var(--space-3) var(--space-4)",
                          fontSize: "var(--text-xs)",
                          color: "var(--text-tertiary)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: "var(--space-1)" }}>
                          <CalendarBlank size={11} aria-hidden="true" />
                          {user.createdAt.toLocaleDateString("en-GB", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </td>

                      {/* Actions */}
                      <td style={{ padding: "var(--space-3) var(--space-4)" }}>
                        <div style={{ display: "flex", gap: "var(--space-2)" }}>
                          <ViewUserButton userId={user.id} />
                          <a
                            href={`mailto:${user.email ?? ""}`}
                            aria-label={`Email ${user.name ?? "user"}`}
                            style={{
                              color: "var(--text-tertiary)",
                              display: "inline-flex",
                              alignItems: "center",
                              padding: "var(--space-2)",
                            }}
                          >
                            <EnvelopeSimple size={16} weight="duotone" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ── Pagination ─────────────────────────────────────────────── */}
        {totalPages > 1 && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontSize: "var(--text-sm)",
              color: "var(--text-secondary)",
            }}
          >
            <span>
              Page {page} of {totalPages} · {totalCount.toLocaleString()} users
            </span>
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              {page > 1 && (
                <Link
                  href={buildUrl({ page: String(page - 1) })}
                  className="btn btn--secondary"
                  style={{ fontSize: "var(--text-sm)" }}
                >
                  ← Previous
                </Link>
              )}
              {page < totalPages && (
                <Link
                  href={buildUrl({ page: String(page + 1) })}
                  className="btn btn--secondary"
                  style={{ fontSize: "var(--text-sm)" }}
                >
                  Next →
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

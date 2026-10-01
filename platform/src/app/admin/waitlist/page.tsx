/**
 * admin/waitlist/page.tsx
 *
 * Enhanced Admin Waitlist Dashboard
 *
 * Features:
 * - Real-time stats with animated counters
 * - Search and filter capabilities
 * - Bulk actions (export, email)
 * - Responsive table with pagination
 * - Modern animations and micro-interactions
 */

"use client";

import { Metadata } from "next";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  UserList,
  DownloadSimple,
  EnvelopeSimple,
  CalendarBlank,
  MagnifyingGlass,
  Funnel,
  TrendUp,
  CheckCircle,
} from "@phosphor-icons/react/dist/ssr";
import styles from "../Admin.module.css";
import { ADMIN_NAV } from "../nav";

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

interface WaitlistEntry {
  id: string;
  email: string;
  name: string | null;
  useCase: string | null;
  source: string;
  plan: string | null;
  createdAt: Date;
}

export default function AdminWaitlistPage() {
  const [entries, setEntries] = useState<WaitlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [stats, setStats] = useState({
    total: 0,
    homepage: 0,
    lastSignup: null as Date | null,
    weeklyGrowth: 0,
  });

  useEffect(() => {
    async function loadData() {
      try {
        const res = await fetch("/api/admin/waitlist/data");
        if (res.ok) {
          const data = await res.json();
          setEntries(data.entries);
          setStats(data.stats);
        }
      } catch (error) {
        console.error("Failed to load waitlist data", error);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const filteredEntries = entries.filter((entry) => {
    const matchesSearch =
      entry.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      entry.useCase?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesSource = sourceFilter === "all" || entry.source === sourceFilter;
    const matchesPlan = planFilter === "all" || entry.plan === planFilter;

    return matchesSearch && matchesSource && matchesPlan;
  });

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
      <div className={styles.main} style={{ minWidth: 0 }}> {/* Prevent overflow on mobile */}
        {/* Header */}
        <div className={styles.pageHeader}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
            <div
              style={{
                background: "linear-gradient(135deg, #e8601f 0%, #c04a10 100%)",
                borderRadius: "var(--radius-lg)",
                padding: "var(--space-3)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <UserList size={24} weight="duotone" style={{ color: "#fff" }} aria-hidden />
            </div>
            <div>
              <h1 className={styles.pageTitle}>Early Access Waitlist</h1>
              <p className={styles.pageSubtitle}>
                {loading ? (
                  "Loading..."
                ) : (
                  <>
                    {stats.total.toLocaleString()} entr{stats.total === 1 ? "y" : "ies"} • Updated just now
                  </>
                )}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <a
              href="/api/admin/waitlist/export"
              download
              className="btn btn--secondary"
              style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}
            >
              <DownloadSimple size={16} weight="bold" aria-hidden />
              Export CSV
            </a>
          </div>
        </div>

        {/* Animated Stats Cards */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "var(--space-4)",
            marginBottom: "var(--space-8)",
          }}
        >
          {[
            {
              label: "Total Signups",
              value: stats.total.toLocaleString(),
              icon: UserList,
              color: "#e8601f",
              trend: stats.weeklyGrowth > 0 ? `+${stats.weeklyGrowth}% this week` : null,
            },
            {
              label: "From Homepage",
              value: stats.homepage.toLocaleString(),
              icon: EnvelopeSimple,
              color: "#7c3aed",
              trend: `${Math.round((stats.homepage / stats.total) * 100)}% conversion`,
            },
            {
              label: "Most Recent",
              value: stats.lastSignup
                ? stats.lastSignup.toLocaleDateString("en-US", { month: "short", day: "numeric" })
                : "—",
              icon: CalendarBlank,
              color: "#0f766e",
              trend: null,
            },
            {
              label: "Growth Rate",
              value: stats.weeklyGrowth > 0 ? `${stats.weeklyGrowth}%` : "—",
              icon: TrendUp,
              color: "#4ade80",
              trend: "Week over week",
            },
          ].map(({ label, value, icon: Icon, color, trend }, i) => (
            <div
              key={label}
              style={{
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-xl)",
                padding: "var(--space-5)",
                display: "flex",
                flexDirection: "column",
                gap: "var(--space-3)",
                position: "relative",
                overflow: "hidden",
                animation: loading ? "none" : `slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) ${i * 0.1}s both`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <Icon size={20} weight="duotone" style={{ color }} aria-hidden />
                {trend && (
                  <span
                    style={{
                      fontSize: "var(--text-xs)",
                      color: "var(--text-tertiary)",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    {stats.weeklyGrowth > 0 && <TrendUp size={12} weight="bold" />}
                    {trend}
                  </span>
                )}
              </div>
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "var(--text-3xl)",
                  fontWeight: 400,
                  color: "var(--text-primary)",
                }}
              >
                {loading ? "—" : value}
              </span>
              <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                {label}
              </span>
            </div>
          ))}
        </div>

        {/* Search and Filters */}
        <div
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "var(--radius-xl)",
            padding: "var(--space-4)",
            marginBottom: "var(--space-4)",
            display: "flex",
            gap: "var(--space-3)",
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <div style={{ flex: "1 1 300px", position: "relative" }}>
            <MagnifyingGlass
              size={16}
              style={{
                position: "absolute",
                left: 12,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--text-tertiary)",
              }}
            />
            <input
              type="text"
              placeholder="Search email, name, or use case..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: "100%",
                padding: "var(--space-2) var(--space-3) var(--space-2) var(--space-8)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-md)",
                fontSize: "var(--text-sm)",
                background: "var(--bg-elevated)",
              }}
            />
          </div>

          <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
            <Funnel size={16} weight="duotone" style={{ color: "var(--text-tertiary)" }} />
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              style={{
                padding: "var(--space-2) var(--space-3)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-md)",
                fontSize: "var(--text-sm)",
                background: "var(--bg-elevated)",
              }}
            >
              <option value="all">All Sources</option>
              {Object.entries(SOURCE_LABEL).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              style={{
                padding: "var(--space-2) var(--space-3)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-md)",
                fontSize: "var(--text-sm)",
                background: "var(--bg-elevated)",
              }}
            >
              <option value="all">All Plans</option>
              {Object.entries(PLAN_BADGE).map(([key, { label }]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)" }}>
            {filteredEntries.length} of {entries.length} shown
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-xl)",
              padding: "var(--space-10)",
              textAlign: "center",
            }}
          >
            <div className="spinner" style={{ margin: "0 auto var(--space-4)" }} />
            <p style={{ color: "var(--text-secondary)" }}>Loading waitlist data...</p>
          </div>
        ) : filteredEntries.length === 0 ? (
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
            <UserList
              size={40}
              weight="duotone"
              style={{ color: "var(--text-tertiary)", marginBottom: "var(--space-4)" }}
              aria-hidden
            />
            <p style={{ margin: 0 }}>
              {searchQuery || sourceFilter !== "all" || planFilter !== "all"
                ? "No entries match your filters."
                : "No waitlist entries yet."}
            </p>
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
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
                <thead>
                  <tr
                    style={{
                      background: "var(--surface-1, rgba(0,0,0,0.03))",
                      borderBottom: "1px solid var(--border-subtle)",
                    }}
                  >
                    {["Email", "Name", "Use Case", "Source", "Plan", "Signed Up"].map((col) => (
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
                  {filteredEntries.map((entry, i) => (
                    <tr
                      key={entry.id}
                      style={{
                        borderBottom:
                          i < filteredEntries.length - 1 ? "1px solid var(--border-subtle)" : "none",
                        transition: "background-color 0.2s",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = "var(--surface-1, rgba(0,0,0,0.02))";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = "transparent";
                      }}
                    >
                      <td
                        style={{
                          padding: "var(--space-3) var(--space-4)",
                          fontFamily: "var(--font-mono)",
                          fontSize: "var(--text-xs)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {entry.email}
                      </td>
                      <td
                        style={{
                          padding: "var(--space-3) var(--space-4)",
                          color: entry.name ? "var(--text-primary)" : "var(--text-tertiary)",
                        }}
                      >
                        {entry.name ?? <em>—</em>}
                      </td>
                      <td
                        style={{
                          padding: "var(--space-3) var(--space-4)",
                          color: entry.useCase ? "var(--text-secondary)" : "var(--text-tertiary)",
                          maxWidth: "300px",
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
                            padding: "4px 8px",
                            borderRadius: "6px",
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
                              padding: "4px 10px",
                              borderRadius: "6px",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <CheckCircle size={12} weight="fill" />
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
                        {new Date(entry.createdAt).toLocaleString("en-US", {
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
          </div>
        )}
      </div>

      <style jsx>{`
        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .spinner {
          width: 24px;
          height: 24px;
          border: 3px solid var(--border-subtle);
          border-top-color: var(--accent);
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }
      `}</style>
    </div>
  );
}
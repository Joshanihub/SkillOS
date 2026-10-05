"use client";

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
  createdAt: string;
}

export function WaitlistClient() {
  const [entries, setEntries] = useState<WaitlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [stats, setStats] = useState({
    total: 0,
    homepage: 0,
    lastSignup: null as string | null,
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

  const statCards = [
    {
      label: "Total Signups",
      value: loading ? "—" : stats.total.toLocaleString(),
      icon: UserList,
      color: "#e8601f",
      trend: stats.weeklyGrowth > 0 ? `+${stats.weeklyGrowth}% this week` : null,
    },
    {
      label: "From Homepage",
      value: loading ? "—" : stats.homepage.toLocaleString(),
      icon: EnvelopeSimple,
      color: "#7c3aed",
      trend: stats.total > 0 ? `${Math.round((stats.homepage / stats.total) * 100)}% conversion` : null,
    },
    {
      label: "Most Recent",
      value: loading || !stats.lastSignup ? "—" : new Date(stats.lastSignup).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      icon: CalendarBlank,
      color: "#0f766e",
      trend: null,
    },
    {
      label: "Growth Rate",
      value: loading ? "—" : stats.weeklyGrowth > 0 ? `${stats.weeklyGrowth}%` : "—",
      icon: TrendUp,
      color: "#4ade80",
      trend: "Week over week",
    },
  ];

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

      {/* Main */}
      <div className={styles.main} style={{ minWidth: 0 }}>
        <div className={styles.pageHeader}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
            <div style={{ background: "linear-gradient(135deg,#e8601f,#c04a10)", borderRadius: "var(--radius-lg)", padding: "var(--space-3)", display: "flex" }}>
              <UserList size={24} weight="duotone" style={{ color: "#fff" }} aria-hidden />
            </div>
            <div>
              <h1 className={styles.pageTitle}>Early Access Waitlist</h1>
              <p className={styles.pageSubtitle}>
                {loading ? "Loading…" : `${stats.total.toLocaleString()} entr${stats.total === 1 ? "y" : "ies"} · Updated just now`}
              </p>
            </div>
          </div>
          <a href="/api/admin/waitlist/export" download className="btn btn--secondary" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}>
            <DownloadSimple size={16} weight="bold" aria-hidden /> Export CSV
          </a>
        </div>

        {/* Stat cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: "var(--space-4)", marginBottom: "var(--space-8)" }}>
          {statCards.map(({ label, value, icon: Icon, color, trend }, i) => (
            <div
              key={label}
              style={{
                background: "var(--bg-surface)",
                border: "1px solid var(--border-default)",
                borderRadius: "var(--radius-xl)",
                padding: "var(--space-5)",
                display: "flex",
                flexDirection: "column",
                gap: "var(--space-3)",
                boxShadow: "var(--shadow-sm)",
                animation: loading ? "none" : `slideUp 0.5s cubic-bezier(.16,1,.3,1) ${i * 0.1}s both`
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ width: 36, height: 36, borderRadius: "var(--radius-md)", background: `${color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon size={20} weight="duotone" style={{ color }} aria-hidden />
                </div>
                {trend && (
                  <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", fontWeight: 600, background: "var(--surface-1)", padding: "2px 8px", borderRadius: "var(--radius-full)", border: "1px solid var(--border-subtle)" }}>
                    {trend}
                  </span>
                )}
              </div>
              <span style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-3xl)", fontWeight: 700, color: "var(--text-primary)", letterSpacing: "-0.02em" }}>
                {value}
              </span>
              <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                {label}
              </span>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div style={{ background: "var(--bg-surface)", border: "1px solid var(--border-default)", borderRadius: "var(--radius-xl)", padding: "var(--space-4)", marginBottom: "var(--space-6)", display: "flex", gap: "var(--space-3)", flexWrap: "wrap", alignItems: "center", boxShadow: "var(--shadow-sm)" }}>
          <div style={{ flex: "1 1 260px", minWidth: 0, position: "relative" }}>
            <MagnifyingGlass size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--text-secondary)", pointerEvents: "none" }} />
            <input
              type="search"
              placeholder="Search email, name, or use case…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input"
              style={{ paddingLeft: "var(--space-9)", width: "100%" }}
              aria-label="Search waitlist"
            />
          </div>
          <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap", flex: "1 1 260px", minWidth: 0 }}>
            <Funnel size={16} weight="duotone" style={{ color: "var(--text-secondary)", flexShrink: 0 }} aria-hidden />
            <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="input" style={{ flex: "1 1 120px", minWidth: "120px" }} aria-label="Filter by source">
              <option value="all">All Sources</option>
              {Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)} className="input" style={{ flex: "1 1 120px", minWidth: "120px" }} aria-label="Filter by plan">
              <option value="all">All Plans</option>
              {Object.entries(PLAN_BADGE).map(([k, { label }]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
          <span style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", fontWeight: 500, whiteSpace: "nowrap", marginLeft: "auto" }}>
            <strong>{filteredEntries.length}</strong> of {entries.length} shown
          </span>
        </div>

        {/* Table */}
        {loading ? (
          <div className="card" style={{ textAlign: "center", padding: "var(--space-10)" }}>
            <p style={{ color: "var(--text-secondary)" }}>Loading waitlist data…</p>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="card" style={{ textAlign: "center", padding: "var(--space-10)", color: "var(--text-secondary)" }}>
            <UserList size={40} weight="duotone" style={{ color: "var(--text-tertiary)", marginBottom: "var(--space-4)" }} aria-hidden />
            <p style={{ margin: 0, fontWeight: 500 }}>{searchQuery || sourceFilter !== "all" || planFilter !== "all" ? "No entries match your filters." : "No waitlist entries yet."}</p>
          </div>
        ) : (
          <div style={{ background: "var(--bg-surface)", border: "1px solid var(--border-default)", borderRadius: "var(--radius-xl)", overflow: "hidden", boxShadow: "var(--shadow-sm)" }}>
            <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
                <thead>
                  <tr style={{ background: "var(--surface-1)", borderBottom: "1px solid var(--border-default)" }}>
                    {["Email", "Name", "Use Case", "Source", "Plan", "Signed Up"].map((col) => (
                      <th key={col} scope="col" style={{ padding: "var(--space-3) var(--space-4)", textAlign: "left", fontWeight: 700, color: "var(--text-primary)", fontSize: "var(--text-xs)", letterSpacing: "0.06em", textTransform: "uppercase", whiteSpace: "nowrap" }}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.map((entry, i) => (
                    <tr key={entry.id} style={{ borderBottom: i < filteredEntries.length - 1 ? "1px solid var(--border-subtle)" : "none", transition: "background var(--duration-fast)" }}>
                      <td style={{ padding: "var(--space-3) var(--space-4)", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-primary)" }}>{entry.email}</td>
                      <td style={{ padding: "var(--space-3) var(--space-4)", color: entry.name ? "var(--text-primary)" : "var(--text-tertiary)", fontWeight: entry.name ? 500 : 400 }}>{entry.name ?? <em>—</em>}</td>
                      <td style={{ padding: "var(--space-3) var(--space-4)", color: "var(--text-secondary)", maxWidth: 260 }} title={entry.useCase ?? undefined}>{entry.useCase ?? <em style={{ color: "var(--text-tertiary)" }}>—</em>}</td>
                      <td style={{ padding: "var(--space-3) var(--space-4)", whiteSpace: "nowrap" }}>
                        <span style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", background: "var(--surface-2)", border: "1px solid var(--border-subtle)", padding: "4px 8px", borderRadius: 6, color: "var(--text-primary)", fontWeight: 600 }}>{SOURCE_LABEL[entry.source] ?? entry.source}</span>
                      </td>
                      <td style={{ padding: "var(--space-3) var(--space-4)", whiteSpace: "nowrap" }}>
                        {entry.plan && PLAN_BADGE[entry.plan] ? (
                          <span style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: PLAN_BADGE[entry.plan].color, background: `${PLAN_BADGE[entry.plan].color}18`, border: `1px solid ${PLAN_BADGE[entry.plan].color}40`, padding: "4px 10px", borderRadius: 6, display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <CheckCircle size={12} weight="fill" />{PLAN_BADGE[entry.plan].label}
                          </span>
                        ) : <em style={{ color: "var(--text-tertiary)" }}>—</em>}
                      </td>
                      <td style={{ padding: "var(--space-3) var(--space-4)", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
                        {new Date(entry.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes slideUp { from { opacity:0;transform:translateY(20px) } to { opacity:1;transform:translateY(0) } }
      `}</style>
    </div>
  );
}

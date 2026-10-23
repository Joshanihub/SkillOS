"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Lifebuoy,
  MagnifyingGlass,
  Funnel,
  CheckCircle,
  WarningCircle,
  ChatCircleText,
  Clock,
  X,
  FloppyDisk,
  ArrowSquareOut,
} from "@phosphor-icons/react";
import styles from "../Admin.module.css";
import { ADMIN_NAV } from "../nav";

interface SupportTicket {
  id: string;
  ticketNumber: string;
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  priority: string;
  status: string;
  adminNotes: string | null;
  createdAt: string;
  updatedAt: string;
  responses: Array<{
    id: string;
    authorRole: string;
    authorName: string;
    message: string;
    createdAt: string;
  }>;
}

export function AdminSupportClient({ initialTickets }: { initialTickets: SupportTicket[] }) {
  const [tickets, setTickets] = useState<SupportTicket[]>(initialTickets);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");

  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [adminNotes, setAdminNotes] = useState("");
  const [replyText, setReplyText] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const [isReplying, setIsReplying] = useState(false);

  // Filtered tickets
  const filtered = tickets.filter((t) => {
    const matchesSearch =
      t.ticketNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.subject.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.name.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus = statusFilter === "all" || t.status === statusFilter;
    const matchesCategory = categoryFilter === "all" || t.category === categoryFilter;
    const matchesPriority = priorityFilter === "all" || t.priority === priorityFilter;

    return matchesSearch && matchesStatus && matchesCategory && matchesPriority;
  });

  const stats = {
    total: tickets.length,
    open: tickets.filter((t) => t.status === "open").length,
    inProgress: tickets.filter((t) => t.status === "in_progress").length,
    resolved: tickets.filter((t) => t.status === "resolved" || t.status === "closed").length,
  };

  const handleOpenDetail = (ticket: SupportTicket) => {
    setSelectedTicket(ticket);
    setAdminNotes(ticket.adminNotes || "");
    setReplyText("");
  };

  const handleUpdateTicket = async (updates: {
    status?: string;
    priority?: string;
    adminNotes?: string;
  }) => {
    if (!selectedTicket) return;
    setIsUpdating(true);

    try {
      const res = await fetch(`/api/support/${selectedTicket.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update ticket");

      setTickets((prev) =>
        prev.map((t) => (t.id === selectedTicket.id ? { ...t, ...updates } : t))
      );
      setSelectedTicket((prev) => (prev ? { ...prev, ...updates } : null));
    } catch (err) {
      console.error(err);
      alert("Failed to update ticket");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleAdminReply = async () => {
    if (!selectedTicket || !replyText.trim()) return;
    setIsReplying(true);

    try {
      const res = await fetch(`/api/support/${selectedTicket.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: replyText.trim() }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send response");

      const newResponse = data.response;
      setTickets((prev) =>
        prev.map((t) =>
          t.id === selectedTicket.id
            ? { ...t, responses: [...(t.responses || []), newResponse] }
            : t
        )
      );
      setSelectedTicket((prev) =>
        prev ? { ...prev, responses: [...(prev.responses || []), newResponse] } : null
      );
      setReplyText("");
    } catch (err) {
      console.error(err);
      alert("Failed to send reply");
    } finally {
      setIsReplying(false);
    }
  };

  const priorityColor = (p: string) => {
    switch (p) {
      case "urgent":
        return "#ef4444";
      case "high":
        return "#f97316";
      case "medium":
        return "#eab308";
      default:
        return "#6b7280";
    }
  };

  return (
    <div className={styles.adminLayout}>
      {/* Sidebar */}
      <aside className={styles.adminSidebar}>
        <div className={styles.sidebarHeader}>SkillOS Admin</div>
        <nav className={styles.navMenu} aria-label="Admin Navigation">
          {ADMIN_NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`${styles.navLink} ${
                href === "/admin/support" ? styles.navLinkActive : ""
              }`}
            >
              <Icon size={18} weight="duotone" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
      </aside>

      {/* Main Content */}
      <main className={styles.adminMain} style={{ padding: "var(--space-8)" }}>
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-6)" }}>
          <div>
            <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-3xl)", color: "var(--text-primary)", margin: 0 }}>
              Support Ticket Triage
            </h1>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", margin: "4px 0 0" }}>
              Review, triage, and reply to developer issues, bug reports, and enterprise service inquiries.
            </p>
          </div>
        </div>

        {/* Stats Row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "var(--space-4)",
            marginBottom: "var(--space-6)",
          }}
        >
          <div style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)", padding: "var(--space-4)" }}>
            <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", textTransform: "uppercase" }}>
              Total Tickets
            </div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", color: "var(--text-primary)", marginTop: 4 }}>
              {stats.total}
            </div>
          </div>
          <div style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)", padding: "var(--space-4)" }}>
            <div style={{ fontSize: "var(--text-xs)", color: "#3b82f6", textTransform: "uppercase", fontWeight: 700 }}>
              Open / Needs Action
            </div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", color: "#3b82f6", marginTop: 4 }}>
              {stats.open}
            </div>
          </div>
          <div style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)", padding: "var(--space-4)" }}>
            <div style={{ fontSize: "var(--text-xs)", color: "#eab308", textTransform: "uppercase", fontWeight: 700 }}>
              In Progress
            </div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", color: "#eab308", marginTop: 4 }}>
              {stats.inProgress}
            </div>
          </div>
          <div style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)", padding: "var(--space-4)" }}>
            <div style={{ fontSize: "var(--text-xs)", color: "#22c55e", textTransform: "uppercase", fontWeight: 700 }}>
              Resolved
            </div>
            <div style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", color: "#22c55e", marginTop: 4 }}>
              {stats.resolved}
            </div>
          </div>
        </div>

        {/* Filters */}
        <div
          style={{
            background: "var(--bg-surface)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "var(--radius-lg)",
            padding: "var(--space-4)",
            display: "flex",
            gap: "var(--space-3)",
            flexWrap: "wrap",
            alignItems: "center",
            marginBottom: "var(--space-6)",
          }}
        >
          <div style={{ flex: "1 1 250px", position: "relative" }}>
            <MagnifyingGlass
              size={16}
              style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-tertiary)" }}
            />
            <input
              type="text"
              placeholder="Search by ticket #, subject, or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px 8px 36px",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-md)",
                background: "var(--bg-elevated)",
                fontSize: "var(--text-sm)",
              }}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: "8px 12px", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)", background: "var(--bg-elevated)", fontSize: "var(--text-sm)" }}
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            style={{ padding: "8px 12px", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)", background: "var(--bg-elevated)", fontSize: "var(--text-sm)" }}
          >
            <option value="all">All Categories</option>
            <option value="general">General</option>
            <option value="bug">Bug</option>
            <option value="billing">Billing</option>
            <option value="enterprise">Enterprise</option>
            <option value="feature">Feature</option>
            <option value="security">Security</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            style={{ padding: "8px 12px", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)", background: "var(--bg-elevated)", fontSize: "var(--text-sm)" }}
          >
            <option value="all">All Priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>

        {/* Tickets Table */}
        <div style={{ background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-xl)", overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
              <thead>
                <tr style={{ background: "var(--surface-1)", borderBottom: "1px solid var(--border-subtle)" }}>
                  {["Ticket #", "Subject", "Submitter", "Category", "Priority", "Status", "Date", "Action"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      style={{
                        padding: "12px 16px",
                        textAlign: "left",
                        fontSize: "var(--text-xs)",
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: "32px", textAlign: "center", color: "var(--text-tertiary)" }}>
                      No support tickets found matching criteria.
                    </td>
                  </tr>
                ) : (
                  filtered.map((t) => (
                    <tr
                      key={t.id}
                      style={{
                        borderBottom: "1px solid var(--border-subtle)",
                        cursor: "pointer",
                        transition: "background 0.15s",
                      }}
                      onClick={() => handleOpenDetail(t)}
                    >
                      <td style={{ padding: "12px 16px", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--accent)", fontWeight: 700 }}>
                        {t.ticketNumber}
                      </td>
                      <td style={{ padding: "12px 16px", fontWeight: 600, color: "var(--text-primary)", maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {t.subject}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <div style={{ color: "var(--text-primary)" }}>{t.name}</div>
                        <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>{t.email}</div>
                      </td>
                      <td style={{ padding: "12px 16px", textTransform: "capitalize" }}>
                        {t.category}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <span
                          style={{
                            fontSize: "var(--text-xs)",
                            fontWeight: 700,
                            textTransform: "uppercase",
                            color: priorityColor(t.priority),
                            background: `${priorityColor(t.priority)}18`,
                            padding: "3px 8px",
                            borderRadius: "4px",
                          }}
                        >
                          {t.priority}
                        </span>
                      </td>
                      <td style={{ padding: "12px 16px", textTransform: "capitalize" }}>
                        {t.status.replace("_", " ")}
                      </td>
                      <td style={{ padding: "12px 16px", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                        {new Date(t.createdAt).toLocaleDateString()}
                      </td>
                      <td style={{ padding: "12px 16px" }}>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenDetail(t);
                          }}
                        >
                          Triage
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Ticket Detail Drawer / Modal */}
        {selectedTicket && (
          <div
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: "rgba(0,0,0,0.5)",
              display: "flex",
              justifyContent: "flex-end",
              zIndex: 100,
            }}
            onClick={() => setSelectedTicket(null)}
          >
            <div
              style={{
                width: "100%",
                maxWidth: "600px",
                background: "var(--bg-surface)",
                height: "100%",
                overflowY: "auto",
                padding: "var(--space-8)",
                boxShadow: "var(--shadow-xl)",
                display: "flex",
                flexDirection: "column",
                gap: "var(--space-6)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--accent)", fontWeight: 700 }}>
                    {selectedTicket.ticketNumber}
                  </span>
                  <h2 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", color: "var(--text-primary)", margin: "4px 0" }}>
                    {selectedTicket.subject}
                  </h2>
                  <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                    From {selectedTicket.name} ({selectedTicket.email}) • {new Date(selectedTicket.createdAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTicket(null)}
                  style={{ background: "none", border: "none", color: "var(--text-tertiary)", cursor: "pointer" }}
                >
                  <X size={24} />
                </button>
              </div>

              {/* Status & Priority Controls */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-3)", padding: "var(--space-4)", background: "var(--surface-1)", borderRadius: "var(--radius-lg)" }}>
                <div>
                  <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", display: "block", marginBottom: 4 }}>
                    Status
                  </label>
                  <select
                    value={selectedTicket.status}
                    onChange={(e) => handleUpdateTicket({ status: e.target.value })}
                    disabled={isUpdating}
                    style={{ width: "100%", padding: "6px 10px", borderRadius: "6px", background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)" }}
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", display: "block", marginBottom: 4 }}>
                    Priority
                  </label>
                  <select
                    value={selectedTicket.priority}
                    onChange={(e) => handleUpdateTicket({ priority: e.target.value })}
                    disabled={isUpdating}
                    style={{ width: "100%", padding: "6px 10px", borderRadius: "6px", background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)" }}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              {/* Original Message */}
              <div>
                <h4 style={{ fontSize: "var(--text-xs)", textTransform: "uppercase", color: "var(--text-tertiary)", marginBottom: "var(--space-2)" }}>
                  Original Message
                </h4>
                <div style={{ padding: "var(--space-4)", background: "var(--surface-1)", borderRadius: "var(--radius-md)", fontSize: "var(--text-sm)", color: "var(--text-primary)", whiteSpace: "pre-wrap" }}>
                  {selectedTicket.message}
                </div>
              </div>

              {/* Thread Responses */}
              {selectedTicket.responses && selectedTicket.responses.length > 0 && (
                <div>
                  <h4 style={{ fontSize: "var(--text-xs)", textTransform: "uppercase", color: "var(--text-tertiary)", marginBottom: "var(--space-2)" }}>
                    Thread History ({selectedTicket.responses.length})
                  </h4>
                  <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
                    {selectedTicket.responses.map((r) => (
                      <div
                        key={r.id}
                        style={{
                          padding: "var(--space-3) var(--space-4)",
                          borderRadius: "var(--radius-md)",
                          background: r.authorRole === "admin" ? "rgba(232, 96, 31, 0.08)" : "var(--surface-2)",
                          borderLeft: r.authorRole === "admin" ? "3px solid var(--accent)" : "3px solid var(--border-default)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginBottom: 4 }}>
                          <span style={{ fontWeight: 600, color: r.authorRole === "admin" ? "var(--accent)" : "var(--text-primary)" }}>
                            {r.authorName} ({r.authorRole})
                          </span>
                          <span>{new Date(r.createdAt).toLocaleString()}</span>
                        </div>
                        <p style={{ margin: 0, fontSize: "var(--text-sm)", color: "var(--text-primary)", whiteSpace: "pre-wrap" }}>
                          {r.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Admin Reply Form */}
              <div>
                <h4 style={{ fontSize: "var(--text-xs)", textTransform: "uppercase", color: "var(--text-tertiary)", marginBottom: "var(--space-2)" }}>
                  Send Reply to User
                </h4>
                <textarea
                  style={{
                    width: "100%",
                    minHeight: "100px",
                    padding: "10px",
                    borderRadius: "var(--radius-md)",
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: "var(--text-sm)",
                    color: "var(--text-primary)",
                    marginBottom: "var(--space-2)",
                  }}
                  placeholder="Type an official support response..."
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={isReplying || !replyText.trim()}
                  onClick={handleAdminReply}
                >
                  <ChatCircleText size={16} />
                  {isReplying ? "Sending..." : "Send Response"}
                </button>
              </div>

              {/* Internal Admin Notes */}
              <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-4)" }}>
                <h4 style={{ fontSize: "var(--text-xs)", textTransform: "uppercase", color: "var(--text-tertiary)", marginBottom: "var(--space-2)" }}>
                  Internal Admin Notes
                </h4>
                <textarea
                  style={{
                    width: "100%",
                    minHeight: "80px",
                    padding: "10px",
                    borderRadius: "var(--radius-md)",
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: "var(--text-sm)",
                    color: "var(--text-primary)",
                    marginBottom: "var(--space-2)",
                  }}
                  placeholder="Private notes (not visible to users)..."
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  disabled={isUpdating}
                  onClick={() => handleUpdateTicket({ adminNotes })}
                >
                  <FloppyDisk size={16} /> Save Notes
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

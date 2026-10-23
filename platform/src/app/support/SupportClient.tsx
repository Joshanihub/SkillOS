"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Lifebuoy,
  BookOpen,
  Code,
  Sparkle,
  CreditCard,
  PaperPlaneRight,
  CheckCircle,
  WarningCircle,
  CaretDown,
  CaretUp,
  Clock,
  ChatCircleText,
} from "@phosphor-icons/react";
import styles from "./Support.module.css";

interface SupportClientProps {
  userSession: {
    id: string;
    name?: string | null;
    email?: string | null;
  } | null;
  initialTickets?: Array<{
    id: string;
    ticketNumber: string;
    subject: string;
    message: string;
    category: string;
    priority: string;
    status: string;
    createdAt: string;
    responses: Array<{
      id: string;
      authorRole: string;
      authorName: string;
      message: string;
      createdAt: string;
    }>;
  }>;
}

const FAQ_ITEMS = [
  {
    q: "How do I connect SkillOS to Cursor or Claude Desktop via MCP?",
    a: "Follow the MCP setup guide or open the Connect IDE dialog to configure your client. The tools available to you depend on the deployed server and your account's authorization.",
  },
  {
    q: "What is the Skill Definition Standard (SDS)?",
    a: "SDS is the schema used to describe and validate SkillOS skill artifacts. A passing structural check does not guarantee that a model will produce deterministic or correct outputs.",
  },
  {
    q: "How do subscriptions and pay-per-execution billing work?",
    a: "Plan access is determined by the current account entitlements. Payment actions are available only when a payment provider is configured; check Pricing and your Subscription page for the options currently shown to your account.",
  },
  {
    q: "How can I publish my own custom skills to the registry?",
    a: "Use Skill Studio to draft a skill, validate its artifact structure, and submit it for review through Contribute. Structural validation does not guarantee model behavior or publication; review is a separate step.",
  },
  {
    q: "What enterprise service levels are currently available?",
    a: "This page does not publish an uptime SLA or promise dedicated hosting or support. Contact us to confirm current availability before relying on an enterprise service commitment.",
  },
];

export function SupportClient({ userSession, initialTickets = [] }: SupportClientProps) {
  const [name, setName] = useState(userSession?.name || "");
  const [email, setEmail] = useState(userSession?.email || "");
  const [category, setCategory] = useState("general");
  const [priority, setPriority] = useState("medium");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<{
    success: boolean;
    ticketNumber?: string;
    message: string;
  } | null>(null);

  const [tickets, setTickets] = useState(initialTickets);
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [isReplying, setIsReplying] = useState(false);

  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSubmissionResult(null);

    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          category,
          priority,
          subject: subject.trim(),
          message: message.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit ticket");
      }

      setSubmissionResult({
        success: true,
        ticketNumber: data.ticket.ticketNumber,
        message: `Your ticket (${data.ticket.ticketNumber}) has been created. Our team has received your request.`,
      });

      // Add to local state if logged in
      if (userSession) {
        setTickets([data.ticket, ...tickets]);
      }

      // Reset form fields
      setSubject("");
      setMessage("");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Submission failed.";
      setSubmissionResult({ success: false, message: msg });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendReply = async (ticketId: string) => {
    if (!replyText.trim()) return;
    setIsReplying(true);

    try {
      const res = await fetch(`/api/support/${ticketId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: replyText.trim() }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send reply");

      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId
            ? { ...t, responses: [...(t.responses || []), data.response] }
            : t
        )
      );
      setReplyText("");
    } catch (err) {
      console.error(err);
    } finally {
      setIsReplying(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "in_progress":
        return <span className={styles.badgeInProgress}>In Progress</span>;
      case "resolved":
      case "closed":
        return <span className={styles.badgeResolved}>Resolved</span>;
      default:
        return <span className={styles.badgeOpen}>Open</span>;
    }
  };

  return (
    <div className={styles.page}>
      {/* Hero */}
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.eyebrow}>
            <Lifebuoy size={14} weight="fill" />
            SkillOS Support & Developer Hub
          </div>
          <h1 className={styles.title}>
            How can we help you <em>build</em>?
          </h1>
          <p className={styles.subtitle}>
            Help with integrations, skill authoring, MCP configuration, and current enterprise service availability.
          </p>

          {/* Quick Links */}
          <div className={styles.quickGrid}>
            <Link href="/docs" className={styles.quickCard}>
              <div className={styles.quickCardTitle}>
                <BookOpen size={18} color="var(--accent)" /> Documentation
              </div>
              <div className={styles.quickCardDesc}>
                Architectural guides, skill authoring schemas, and CLI references.
              </div>
            </Link>

            <Link href="/docs/mcp" className={styles.quickCard}>
              <div className={styles.quickCardTitle}>
                <Code size={18} color="var(--accent)" /> Connect IDE & MCP
              </div>
              <div className={styles.quickCardDesc}>
                Setup guides for Cursor, Claude Desktop, Windsurf, and VS Code.
              </div>
            </Link>

            <Link href="/skills" className={styles.quickCard}>
              <div className={styles.quickCardTitle}>
                <Sparkle size={18} color="var(--accent)" /> Skill Registry
              </div>
              <div className={styles.quickCardDesc}>
                Explore the registry and check each skill's status, access level, and implementation limits.
              </div>
            </Link>

            <Link href="/pricing" className={styles.quickCard}>
              <div className={styles.quickCardTitle}>
                <CreditCard size={18} color="var(--accent)" /> Pricing & Plans
              </div>
              <div className={styles.quickCardDesc}>
                Details on rate limits, team seats, and enterprise deployment options.
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* Main Grid: Ticket Form + FAQ */}
      <main className="container">
        <div className={styles.contentGrid}>
          {/* Support Ticket Form */}
          <div className={styles.card}>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", marginBottom: "var(--space-2)" }}>
              Open a Support Ticket
            </h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", marginBottom: "var(--space-6)" }}>
              Need hands-on assistance or encountered an issue? Submit your request directly to our team.
            </p>

            {submissionResult && (
              <div
                style={{
                  padding: "var(--space-4)",
                  borderRadius: "var(--radius-md)",
                  marginBottom: "var(--space-6)",
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-3)",
                  background: submissionResult.success ? "rgba(34, 197, 94, 0.1)" : "rgba(239, 68, 68, 0.1)",
                  border: `1px solid ${submissionResult.success ? "rgba(34, 197, 94, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                  color: submissionResult.success ? "#22c55e" : "#ef4444",
                }}
                role="alert"
              >
                {submissionResult.success ? (
                  <CheckCircle size={24} weight="bold" />
                ) : (
                  <WarningCircle size={24} weight="bold" />
                )}
                <span style={{ fontSize: "var(--text-sm)" }}>{submissionResult.message}</span>
              </div>
            )}

            <form onSubmit={handleSubmitTicket} className={styles.form}>
              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label htmlFor="ticket-name" className={styles.label}>
                    Your Name
                  </label>
                  <input
                    id="ticket-name"
                    type="text"
                    className={styles.input}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ada Lovelace"
                    required
                  />
                </div>
                <div className={styles.formGroup}>
                  <label htmlFor="ticket-email" className={styles.label}>
                    Email Address
                  </label>
                  <input
                    id="ticket-email"
                    type="email"
                    className={styles.input}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ada@example.com"
                    required
                  />
                </div>
              </div>

              <div className={styles.formRow}>
                <div className={styles.formGroup}>
                  <label htmlFor="ticket-category" className={styles.label}>
                    Category
                  </label>
                  <select
                    id="ticket-category"
                    className={styles.select}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="general">General Inquiry</option>
                    <option value="bug">Bug Report / Execution Failure</option>
                    <option value="billing">Billing & Subscription</option>
                    <option value="enterprise">Enterprise service availability</option>
                    <option value="feature">Feature Request</option>
                    <option value="security">Security Vulnerability</option>
                  </select>
                </div>

                <div className={styles.formGroup}>
                  <label htmlFor="ticket-priority" className={styles.label}>
                    Priority Level
                  </label>
                  <select
                    id="ticket-priority"
                    className={styles.select}
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                  >
                    <option value="low">Low — General Question</option>
                    <option value="medium">Medium — Normal Request</option>
                    <option value="high">High — Blocking Workflow</option>
                    <option value="urgent">Urgent — Production Outage</option>
                  </select>
                </div>
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="ticket-subject" className={styles.label}>
                  Subject
                </label>
                <input
                  id="ticket-subject"
                  type="text"
                  className={styles.input}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Connector auth handshake timing out"
                  required
                />
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="ticket-message" className={styles.label}>
                  Detailed Description
                </label>
                <textarea
                  id="ticket-message"
                  className={styles.textarea}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe what occurred, steps to reproduce, or any relevant logs/errors..."
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn--primary"
                disabled={isSubmitting}
                style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "var(--space-2)" }}
              >
                <PaperPlaneRight size={18} weight="bold" />
                {isSubmitting ? "Submitting Ticket..." : "Submit Ticket"}
              </button>
            </form>
          </div>

          {/* Right Column: FAQ Accordion */}
          <div className={styles.card}>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", marginBottom: "var(--space-2)" }}>
              Frequently Asked Questions
            </h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", marginBottom: "var(--space-6)" }}>
              Instant answers to common developer questions.
            </p>

            <div>
              {FAQ_ITEMS.map((item, index) => {
                const isOpen = openFaq === index;
                return (
                  <div key={index} className={styles.faqItem}>
                    <div
                      className={styles.faqQuestion}
                      onClick={() => setOpenFaq(isOpen ? null : index)}
                    >
                      <span>{item.q}</span>
                      {isOpen ? <CaretUp size={16} /> : <CaretDown size={16} />}
                    </div>
                    {isOpen && <p className={styles.faqAnswer}>{item.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* User Tickets History (if logged in) */}
        {userSession && tickets.length > 0 && (
          <section className={styles.ticketsSection}>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", marginBottom: "var(--space-4)" }}>
              My Support Requests ({tickets.length})
            </h2>

            <div>
              {tickets.map((t) => {
                const isExpanded = expandedTicketId === t.id;
                return (
                  <div key={t.id} className={styles.ticketItem}>
                    <div className={styles.ticketHeader}>
                      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                        <span style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--accent)", fontWeight: 700 }}>
                          {t.ticketNumber}
                        </span>
                        <h3 className={styles.ticketSubject}>{t.subject}</h3>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                        {getStatusBadge(t.status)}
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => setExpandedTicketId(isExpanded ? null : t.id)}
                        >
                          {isExpanded ? "Close Thread" : "View Thread"}
                        </button>
                      </div>
                    </div>

                    <div className={styles.ticketMeta}>
                      <span>Category: {t.category}</span>
                      <span>•</span>
                      <span>Priority: {t.priority}</span>
                      <span>•</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <Clock size={12} /> {new Date(t.createdAt).toLocaleDateString()}
                      </span>
                    </div>

                    {isExpanded && (
                      <div style={{ marginTop: "var(--space-4)", borderTop: "1px solid var(--border-subtle)", paddingTop: "var(--space-4)" }}>
                        <div style={{ padding: "var(--space-3) var(--space-4)", background: "var(--surface-1)", borderRadius: "var(--radius-md)", marginBottom: "var(--space-4)" }}>
                          <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginBottom: 4 }}>
                            Original Message
                          </div>
                          <p style={{ margin: 0, fontSize: "var(--text-sm)", color: "var(--text-primary)", whiteSpace: "pre-wrap" }}>
                            {t.message}
                          </p>
                        </div>

                        {/* Responses */}
                        {t.responses && t.responses.length > 0 && (
                          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", marginBottom: "var(--space-4)" }}>
                            {t.responses.map((r) => (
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
                        )}

                        {/* Reply input */}
                        <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
                          <input
                            type="text"
                            className={styles.input}
                            placeholder="Type a reply to update this ticket..."
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSendReply(t.id);
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={isReplying || !replyText.trim()}
                            onClick={() => handleSendReply(t.id)}
                            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                          >
                            <ChatCircleText size={16} /> Reply
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

"use client";

import React, { useState } from "react";
import {
  Database,
  MagnifyingGlass,
  Plus,
  ArrowClockwise,
  Trash,
  ArrowSquareOut,
  FileText,
  X,
  CheckCircle,
  Clock,
  CircleNotch,
  Rss,
  Warning,
  Globe,
} from "@phosphor-icons/react";
import styles from "./Knowledge.module.css";

export interface KnowledgeDocumentItem {
  id: string;
  sourceId: string;
  sourceType: string;
  title: string;
  url: string | null;
  authorityScore: number;
  publishedAt: string | null;
  retrievedAt: string;
  expiresAt: string | null;
  content: string;
  metadata: string;
}

export interface KnowledgeStats {
  total: number;
  active: number;
  expired: number;
  avgAuthority: number;
  sourcesBreakdown: Record<string, number>;
}

interface Props {
  initialDocs: KnowledgeDocumentItem[];
  initialStats: KnowledgeStats;
  dataAvailable?: boolean;
}

export function KnowledgeDashboard({ initialDocs, initialStats, dataAvailable = true }: Props): React.JSX.Element {
  const [docs, setDocs] = useState<KnowledgeDocumentItem[]>(initialDocs);
  const [stats, setStats] = useState<KnowledgeStats>(initialStats);
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isIngestOpen, setIsIngestOpen] = useState(false);
  const [ingestTab, setIngestTab] = useState<"url" | "text" | "crawl">("url");
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeDocumentItem | null>(null);

  // Form State
  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [textInput, setTextInput] = useState("");
  const [crawlPagesInput, setCrawlPagesInput] = useState("5");
  const [sourceIdInput, setSourceIdInput] = useState("manual-ingest");
  const [authorityInput, setAuthorityInput] = useState<string>("80");
  const [ttlInput, setTtlInput] = useState<string>("90");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const showBanner = (text: string, type: "success" | "error" = "success") => {
    setBannerMsg({ text, type });
    setTimeout(() => setBannerMsg(null), 5000);
  };

  const handleSearch = async (q: string, source: string, status: string) => {
    setIsSearching(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (source !== "all") params.set("sourceType", source);
      if (status !== "all") params.set("status", status);

      const res = await fetch(`/api/knowledge?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setDocs(data.items);
      } else {
        showBanner("Could not refresh knowledge documents.", "error");
      }
    } catch {
      showBanner("Could not refresh knowledge documents.", "error");
    } finally {
      setIsSearching(false);
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this document from the knowledge store?")) return;

    setDeletingDocumentId(id);
    try {
      const res = await fetch(`/api/knowledge?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDocs((prev) => prev.filter((d) => d.id !== id));
        setStats((prev) => ({
          ...prev,
          total: Math.max(0, prev.total - 1),
          active: Math.max(0, prev.active - 1),
        }));
        showBanner("Document removed from persistent store.");
      } else {
        showBanner("Failed to delete document.", "error");
      }
    } catch {
      showBanner("Failed to delete document.", "error");
    } finally {
      setDeletingDocumentId(null);
    }
  };

  const handlePollFeeds = async () => {
    setIsPolling(true);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "poll_feeds" }),
      });
      if (res.ok) {
        showBanner("Scheduled RSS feed polling dispatched. New items will appear as feeds update.");
      } else {
        showBanner("Failed to trigger RSS poll.", "error");
      }
    } catch {
      showBanner("Error triggering feed poll.", "error");
    } finally {
      setIsPolling(false);
    }
  };

  const handleIngestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const payload: Record<string, unknown> = {
        sourceId: sourceIdInput || "manual-ingest",
        authorityScore: parseInt(authorityInput, 10) || 80,
      };

      if (ttlInput && parseInt(ttlInput, 10) > 0) {
        payload.ttlDays = parseInt(ttlInput, 10);
      }

      if (ingestTab === "crawl") {
        if (!urlInput.trim()) {
          showBanner("Please enter a valid website URL to crawl.", "error");
          setIsSubmitting(false);
          return;
        }
        const crawlRes = await fetch("/api/knowledge/crawl", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: urlInput.trim(),
            maxPages: parseInt(crawlPagesInput, 10) || 5,
            sourceId: sourceIdInput || "site-crawl",
            authorityScore: parseInt(authorityInput, 10) || 80,
          }),
        });
        if (crawlRes.ok) {
          const data = await crawlRes.json();
          showBanner(`Crawl queued: ${data.pagesQueued} page(s) dispatched to Inngest background engine.`);
          setIsIngestOpen(false);
          setUrlInput("");
          setTimeout(() => handleSearch(searchQuery, sourceFilter, statusFilter), 2000);
          return;
        } else {
          const errData = await crawlRes.json().catch(() => ({}));
          showBanner(errData.error || "Failed to dispatch crawl.", "error");
          return;
        }
      }

      if (ingestTab === "url") {
        if (!urlInput.trim()) {
          showBanner("Please enter a valid URL.", "error");
          setIsSubmitting(false);
          return;
        }
        payload.url = urlInput.trim();
        if (titleInput.trim()) payload.title = titleInput.trim();
      } else {
        if (!textInput.trim() || !titleInput.trim()) {
          showBanner("Title and text content are required.", "error");
          setIsSubmitting(false);
          return;
        }
        payload.title = titleInput.trim();
        payload.text = textInput.trim();
      }

      const res = await fetch("/api/knowledge/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        showBanner("Document queued for ingestion via Inngest background worker.");
        setIsIngestOpen(false);
        setUrlInput("");
        setTitleInput("");
        setTextInput("");
        // Reload docs
        setTimeout(() => handleSearch(searchQuery, sourceFilter, statusFilter), 1500);
      } else {
        const errData = await res.json().catch(() => ({}));
        showBanner(errData.error || "Ingestion failed.", "error");
      }
    } catch (err) {
      showBanner("Network error during ingestion.", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getScoreClass = (score: number) => {
    if (score >= 80) return styles.scoreHigh;
    if (score >= 60) return styles.scoreMedium;
    return styles.scoreLow;
  };

  const now = new Date().getTime();

  return (
    <div className={styles.page}>
      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.iconWrap}>
            <Database size={32} weight="duotone" />
          </div>
          <div>
            <div className={styles.titleRow}>
              <h1>Knowledge Store</h1>
              <span className={styles.badge}>Inngest Engine Active</span>
            </div>
            <p className={styles.subtitle}>
              Persistent knowledge document store and grounding engine. Powered by Inngest durable workers for multi-page crawling, URL scraping, and automated RSS polling.
            </p>
          </div>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={handlePollFeeds}
            disabled={isPolling}
            title="Trigger hourly RSS feed poll immediately"
          >
            <Rss size={16} weight="bold" />
            {isPolling ? "Polling..." : "Poll Feeds"}
          </button>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => setIsIngestOpen(true)}
          >
            <Plus size={16} weight="bold" />
            Ingest Content
          </button>
        </div>
      </header>

      {/* Banner */}
      {bannerMsg && (
        <div
          style={{
            marginBottom: "var(--space-6)",
            padding: "var(--space-3) var(--space-4)",
            borderRadius: "var(--radius-sm)",
            backgroundColor: bannerMsg.type === "success" ? "rgba(34, 197, 94, 0.15)" : "rgba(239, 68, 68, 0.15)",
            border: bannerMsg.type === "success" ? "1px solid rgba(34, 197, 94, 0.3)" : "1px solid rgba(239, 68, 68, 0.3)",
            color: bannerMsg.type === "success" ? "#4ade80" : "#f87171",
            display: "flex",
            alignItems: "center",
            gap: "var(--space-2)",
            fontSize: "var(--text-sm)",
          }}
        >
          <CheckCircle size={18} weight="bold" />
          <span>{bannerMsg.text}</span>
        </div>
      )}

      {/* Storage unavailable notice */}
      {!dataAvailable && (
        <div role="status" style={{ display: "flex", alignItems: "flex-start", gap: "var(--space-3)", padding: "var(--space-4)", background: "rgba(245, 158, 11, 0.1)", border: "1px solid rgba(245, 158, 11, 0.4)", borderRadius: "var(--radius-md)", marginBottom: "var(--space-6)", color: "var(--text-primary)" }}>
          <Warning size={20} weight="fill" style={{ color: "var(--amber, #f59e0b)", flexShrink: 0, marginTop: "0.125rem" }} aria-hidden="true" />
          <div>
            <strong>Knowledge store is temporarily unavailable.</strong>
            <p style={{ marginTop: "var(--space-1)", fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
              Document data cannot be loaded right now. No content is being inferred. Verify the database connection and try again. Existing documents have not been changed.
            </p>
          </div>
        </div>
      )}

      {/* Stats Cards */}
      <div className={styles.statsGrid}>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Total Documents</span>
          <span className={styles.statValue}>{stats.total}</span>
          <span className={styles.statHint}>Across all ingested sources</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Active in Grounding</span>
          <span className={styles.statValue} style={{ color: "#4ade80" }}>{stats.active}</span>
          <span className={styles.statHint}>Eligible for workflow retrieval</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Expired / Archived</span>
          <span className={styles.statValue} style={{ color: stats.expired > 0 ? "#facc15" : "inherit" }}>
            {stats.expired}
          </span>
          <span className={styles.statHint}>Excluded by TTL expiration</span>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>Avg Authority Score</span>
          <span className={styles.statValue}>{stats.avgAuthority} / 100</span>
          <span className={styles.statHint}>Domain-weighted heuristic</span>
        </div>
      </div>

      {/* Controls Bar */}
      <div className={styles.controlsBar}>
          <div className={styles.searchBox} aria-busy={isSearching}>
          <MagnifyingGlass size={18} color="var(--text-secondary)" />
          <input
            type="text"
            placeholder="Search documents by keyword, title, or content..."
            value={searchQuery}
            onChange={(e) => {
              const q = e.target.value;
              setSearchQuery(q);
              handleSearch(q, sourceFilter, statusFilter);
            }}
          />
        </div>

        <div className={styles.filterGroup}>
          <select
            className={styles.selectInput}
            value={sourceFilter}
            onChange={(e) => {
              const src = e.target.value;
              setSourceFilter(src);
              handleSearch(searchQuery, src, statusFilter);
            }}
          >
            <option value="all">All Sources</option>
            <option value="feed">RSS Feeds</option>
            <option value="api">API Ingest</option>
            <option value="tavily">Web Search</option>
            <option value="internal_doc">Internal Docs</option>
            <option value="database">Database</option>
          </select>

          <select
            className={styles.selectInput}
            value={statusFilter}
            onChange={(e) => {
              const st = e.target.value;
              setStatusFilter(st);
              handleSearch(searchQuery, sourceFilter, st);
            }}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="expired">Expired Only</option>
          </select>

          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => handleSearch(searchQuery, sourceFilter, statusFilter)}
            disabled={isSearching}
            aria-busy={isSearching}
            title="Refresh list"
          >
            {isSearching ? <CircleNotch size={16} className="animate-spin" /> : <ArrowClockwise size={16} />}
          </button>
        </div>
      </div>

      {/* Document List */}
      <div className={styles.docsList}>
        {docs.length === 0 ? (
          <div className={styles.emptyState}>
            <FileText size={48} weight="thin" style={{ margin: "0 auto var(--space-3)" }} />
            <h3>No knowledge documents found</h3>
            <p style={{ marginTop: "var(--space-1)", fontSize: "var(--text-sm)" }}>
              Ingest content via URL or text, or trigger the hourly RSS feed poll to populate the persistent store.
            </p>
          </div>
        ) : (
          docs.map((doc) => {
            const isExpired = doc.expiresAt && new Date(doc.expiresAt).getTime() <= now;

            return (
              <div
                key={doc.id}
                className={styles.docCard}
                onClick={() => setSelectedDoc(doc)}
                role="button"
                tabIndex={0}
              >
                <div className={styles.docHeader}>
                  <h3 className={styles.docTitle}>{doc.title}</h3>
                  <div className={styles.docTags}>
                    <span className={styles.sourceBadge}>{doc.sourceType}</span>
                    <span className={`${styles.scorePill} ${getScoreClass(doc.authorityScore)}`}>
                      {doc.authorityScore} Authority
                    </span>
                    {isExpired && (
                      <span
                        className={styles.sourceBadge}
                        style={{ background: "rgba(239, 68, 68, 0.15)", color: "#f87171" }}
                      >
                        Expired
                      </span>
                    )}
                  </div>
                </div>

                <p className={styles.docSnippet}>{doc.content}</p>

                <div className={styles.docFooter}>
                  <div className={styles.docMeta}>
                    <span>Source: {doc.sourceId}</span>
                    <span>•</span>
                    <span>Retrieved: {new Date(doc.retrievedAt).toLocaleDateString()}</span>
                    {doc.publishedAt && (
                      <>
                        <span>•</span>
                        <span>Published: {new Date(doc.publishedAt).toLocaleDateString()}</span>
                      </>
                    )}
                    {doc.url && (
                      <>
                        <span>•</span>
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            color: "var(--accent)",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                          }}
                        >
                          Visit Link <ArrowSquareOut size={13} />
                        </a>
                      </>
                    )}
                  </div>

                  <div className={styles.docActions}>
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
                      onClick={(e) => handleDelete(doc.id, e)}
                      disabled={deletingDocumentId === doc.id}
                      aria-busy={deletingDocumentId === doc.id}
                      title="Delete document"
                    >
                      {deletingDocumentId === doc.id ? <CircleNotch size={14} className="animate-spin" /> : <Trash size={14} />}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal: Ingest New Knowledge */}
      {isIngestOpen && (
        <div className={styles.modalOverlay} onClick={() => setIsIngestOpen(false)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2>Ingest Knowledge Document</h2>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => setIsIngestOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.tabs}>
              <button
                type="button"
                className={`${styles.tab} ${ingestTab === "url" ? styles.tabActive : ""}`}
                onClick={() => setIngestTab("url")}
              >
                Scrape Web URL
              </button>
              <button
                type="button"
                className={`${styles.tab} ${ingestTab === "crawl" ? styles.tabActive : ""}`}
                onClick={() => setIngestTab("crawl")}
              >
                Crawl Website (Inngest)
              </button>
              <button
                type="button"
                className={`${styles.tab} ${ingestTab === "text" ? styles.tabActive : ""}`}
                onClick={() => setIngestTab("text")}
              >
                Raw Text Document
              </button>
            </div>

            <form onSubmit={handleIngestSubmit} style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
              {ingestTab === "crawl" ? (
                <>
                  <div className={styles.formGroup}>
                    <label>Website Root URL to Crawl *</label>
                    <input
                      type="url"
                      required
                      placeholder="https://docs.example.com or https://company.org"
                      className={styles.formInput}
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                    />
                    <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginTop: "4px" }}>
                      Discovers same-origin links and queues each page into Inngest for background extraction.
                    </span>
                  </div>
                  <div className={styles.formGroup}>
                    <label>Max Pages to Crawl (1–10)</label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      className={styles.formInput}
                      value={crawlPagesInput}
                      onChange={(e) => setCrawlPagesInput(e.target.value)}
                    />
                  </div>
                </>
              ) : ingestTab === "url" ? (
                <>
                  <div className={styles.formGroup}>
                    <label>Article or Webpage URL *</label>
                    <input
                      type="url"
                      required
                      placeholder="https://example.com/article..."
                      className={styles.formInput}
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label>Title Override (Optional)</label>
                    <input
                      type="text"
                      placeholder="Leave empty to auto-extract from page"
                      className={styles.formInput}
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className={styles.formGroup}>
                    <label>Document Title *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Q3 Company Strategy & Regulatory Standards"
                      className={styles.formInput}
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label>Text Content *</label>
                    <textarea
                      required
                      rows={6}
                      placeholder="Paste markdown, guidelines, or factual document content here..."
                      className={`${styles.formInput} ${styles.formTextarea}`}
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-3)" }}>
                <div className={styles.formGroup}>
                  <label>Authority Score (0–100)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    className={styles.formInput}
                    value={authorityInput}
                    onChange={(e) => setAuthorityInput(e.target.value)}
                  />
                </div>
                <div className={styles.formGroup}>
                  <label>TTL Expiration (Days)</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="90"
                    className={styles.formInput}
                    value={ttlInput}
                    onChange={(e) => setTtlInput(e.target.value)}
                  />
                </div>
              </div>

              <div className={styles.formGroup}>
                <label>Source Identifier</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={sourceIdInput}
                  onChange={(e) => setSourceIdInput(e.target.value)}
                />
              </div>

              <div className={styles.modalFooter}>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => setIsIngestOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn--primary btn--sm"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Queueing..." : "Queue Ingestion"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Document Detail Preview */}
      {selectedDoc && (
        <div className={styles.modalOverlay} onClick={() => setSelectedDoc(null)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h2>Document Details</h2>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => setSelectedDoc(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              <div>
                <h3 style={{ fontSize: "var(--text-lg)", marginBottom: "var(--space-1)" }}>
                  {selectedDoc.title}
                </h3>
                <div className={styles.docTags}>
                  <span className={styles.sourceBadge}>{selectedDoc.sourceType}</span>
                  <span className={`${styles.scorePill} ${getScoreClass(selectedDoc.authorityScore)}`}>
                    Score: {selectedDoc.authorityScore}
                  </span>
                  <span className={styles.sourceBadge}>ID: {selectedDoc.id}</span>
                </div>
              </div>

              {selectedDoc.url && (
                <div>
                  <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>URL</label>
                  <div>
                    <a
                      href={selectedDoc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "var(--accent)", fontSize: "var(--text-sm)" }}
                    >
                      {selectedDoc.url}
                    </a>
                  </div>
                </div>
              )}

              <div>
                <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Content</label>
                <div
                  style={{
                    background: "var(--surface-2)",
                    padding: "var(--space-3)",
                    borderRadius: "var(--radius-sm)",
                    maxHeight: "260px",
                    overflowY: "auto",
                    fontSize: "var(--text-sm)",
                    whiteSpace: "pre-wrap",
                    lineHeight: 1.6,
                  }}
                >
                  {selectedDoc.content}
                </div>
              </div>

              <div>
                <label style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>Metadata</label>
                <pre
                  style={{
                    background: "var(--surface-2)",
                    padding: "var(--space-2)",
                    borderRadius: "var(--radius-sm)",
                    fontSize: "var(--text-xs)",
                    overflowX: "auto",
                  }}
                >
                  {selectedDoc.metadata || "{}"}
                </pre>
              </div>
            </div>

            <div className={styles.modalFooter}>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setSelectedDoc(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

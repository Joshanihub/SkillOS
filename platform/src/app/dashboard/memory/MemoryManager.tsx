"use client";

import { useState } from "react";
import {
  Brain,
  Plus,
  Trash,
  MagnifyingGlass,
  Tag,
  CircleNotch,
  Check,
  WarningCircle,
  CaretDown,
  CaretUp,
} from "@phosphor-icons/react";

export type ClientMemoryRecord = {
  id: string;
  title: string;
  category: string;
  content: string;
  tags: string[];
  isSeeded: boolean;
  authorSkill?: string | null;
  timestamp: string;
  isOwner: boolean;
};

const CATEGORIES = [
  { id: "all", label: "All Context" },
  { id: "adr", label: "ADR (Decisions)" },
  { id: "standard", label: "Standards" },
  { id: "execution_pattern", label: "Execution Patterns" },
  { id: "agent_context", label: "Agent Context" },
] as const;

export function MemoryManager({
  initialRecords,
}: {
  initialRecords: ClientMemoryRecord[];
}) {
  const [records, setRecords] = useState<ClientMemoryRecord[]>(initialRecords);
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // New form fields
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<"adr" | "standard" | "execution_pattern" | "agent_context">("adr");
  const [newContent, setNewContent] = useState("");
  const [newTags, setNewTags] = useState("");

  const filteredRecords = records.filter((r) => {
    const matchesCategory = filterCategory === "all" || r.category === filterCategory;
    const matchesSearch =
      !searchQuery.trim() ||
      r.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.tags.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleCreateMemory(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;

    setSubmitting(true);
    setNotice(null);

    const parsedTags = newTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      const res = await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          category: newCategory,
          content: newContent.trim(),
          tags: parsedTags,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Failed to save memory item");

      const created: ClientMemoryRecord = {
        id: data.memory.id,
        title: data.memory.title,
        category: data.memory.category,
        content: data.memory.content,
        tags: data.memory.tags ?? [],
        isSeeded: false,
        authorSkill: null,
        timestamp: new Date().toISOString(),
        isOwner: true,
      };

      setRecords((prev) => [created, ...prev]);
      setNotice({ type: "success", text: `Memory item "${created.title}" recorded in real time.` });
      setNewTitle("");
      setNewContent("");
      setNewTags("");
      setIsAdding(false);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Error saving memory record",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteMemory(id: string, title: string) {
    if (!confirm(`Are you sure you want to remove memory item "${title}"?`)) return;

    try {
      const res = await fetch(`/api/memory?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete memory item");

      setRecords((prev) => prev.filter((r) => r.id !== id));
      setNotice({ type: "success", text: `Removed "${title}".` });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Error removing memory record",
      });
    }
  }

  return (
    <section style={{ marginTop: "var(--space-10)", maxWidth: "100%", overflowX: "hidden" }} aria-labelledby="memory-items-heading">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "var(--space-4)", marginBottom: "var(--space-6)" }}>
        <div>
          <span className="overline">Persistent Memory Records</span>
          <h2 id="memory-items-heading" style={{ marginTop: "var(--space-2)" }}>
            Project Intelligence & Governance Knowledge
          </h2>
          <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", marginTop: "var(--space-1)" }}>
            Live contextual memory accessible by your AI skills and workflow engines during tool calls.
          </p>
        </div>

        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={() => {
            setIsAdding(!isAdding);
            setNotice(null);
          }}
          style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <Plus size={16} weight="bold" />
          <span>{isAdding ? "Close Form" : "Record New Memory"}</span>
        </button>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            padding: "var(--space-3) var(--space-4)",
            borderRadius: "var(--radius-md)",
            marginBottom: "var(--space-4)",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontSize: "var(--text-sm)",
            background: notice.type === "success" ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)",
            color: notice.type === "success" ? "#22c55e" : "#ef4444",
            border: `1px solid ${notice.type === "success" ? "rgba(34,197,94,0.3)" : "rgba(239,68,68,0.3)"}`,
          }}
        >
          {notice.type === "success" ? <Check size={18} /> : <WarningCircle size={18} />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Add Memory Form */}
      {isAdding && (
        <form
          onSubmit={handleCreateMemory}
          className="card"
          style={{
            padding: "var(--space-6)",
            marginBottom: "var(--space-6)",
            border: "1px solid var(--accent)",
            background: "var(--surface-2)",
          }}
        >
          <h3 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)" }}>Add Context Memory</h3>
          <div style={{ display: "grid", gap: "var(--space-4)" }}>
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "var(--space-4)" }}>
              <div>
                <label style={{ display: "block", fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginBottom: "var(--space-1)" }}>
                  Title / Decision Summary *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. ADR-014: Authentication via NextAuth v5 & Google OAuth"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "var(--space-2) var(--space-3)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--border)",
                    background: "var(--surface-1)",
                    color: "var(--text-primary)",
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginBottom: "var(--space-1)" }}>
                  Category
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as any)}
                  style={{
                    width: "100%",
                    padding: "var(--space-2) var(--space-3)",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--border)",
                    background: "var(--surface-1)",
                    color: "var(--text-primary)",
                  }}
                >
                  <option value="adr">ADR (Decision)</option>
                  <option value="standard">Standard / Directive</option>
                  <option value="execution_pattern">Execution Pattern</option>
                  <option value="agent_context">Agent Context</option>
                </select>
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginBottom: "var(--space-1)" }}>
                Content / Rationale / Rules *
              </label>
              <textarea
                required
                rows={4}
                placeholder="State the decision context, trade-offs, constraints, or instructions for autonomous agents."
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                style={{
                  width: "100%",
                  padding: "var(--space-2) var(--space-3)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border)",
                  background: "var(--surface-1)",
                  color: "var(--text-primary)",
                  resize: "vertical",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: "var(--text-xs)", color: "var(--text-secondary)", marginBottom: "var(--space-1)" }}>
                Tags (comma separated)
              </label>
              <input
                type="text"
                placeholder="e.g. security, auth, oauth, nextjs"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                style={{
                  width: "100%",
                  padding: "var(--space-2) var(--space-3)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border)",
                  background: "var(--surface-1)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setIsAdding(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn btn--primary btn--sm"
                style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              >
                {submitting ? <CircleNotch size={14} className="spin" /> : <Plus size={14} weight="bold" />}
                <span>{submitting ? "Saving..." : "Record Memory"}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Filter and Search Bar */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)", alignItems: "center", marginBottom: "var(--space-6)", maxWidth: "100%", width: "100%" }}>
        <div style={{ display: "flex", gap: "var(--space-2)", overflowX: "auto", maxWidth: "100%", WebkitOverflowScrolling: "touch", paddingBottom: "4px" }}>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`btn ${filterCategory === cat.id ? "btn--primary" : "btn--secondary"} btn--sm`}
              onClick={() => setFilterCategory(cat.id)}
              style={{ whiteSpace: "nowrap", flexShrink: 0 }}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div style={{ flex: "1 1 200px", minWidth: "160px", maxWidth: "100%", position: "relative" }}>
          <input
            type="text"
            placeholder="Search memory..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: "100%",
              padding: "var(--space-2) var(--space-3) var(--space-2) var(--space-8)",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border)",
              background: "var(--surface-1)",
              color: "var(--text-primary)",
              fontSize: "var(--text-sm)",
            }}
          />
          <MagnifyingGlass
            size={16}
            style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "var(--text-tertiary)" }}
          />
        </div>
      </div>

      {/* Memory Cards Grid */}
      {filteredRecords.length === 0 ? (
        <div className="card" style={{ padding: "var(--space-8)", textAlign: "center", color: "var(--text-secondary)" }}>
          <Brain size={32} style={{ margin: "0 auto var(--space-2)", opacity: 0.5 }} />
          <p>No memory items found matching the selected criteria.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: "var(--space-3)" }}>
          {filteredRecords.map((item) => {
            const isExpanded = expandedIds.has(item.id);
            return (
              <div
                key={item.id}
                className="card"
                style={{
                  padding: "var(--space-4) var(--space-5)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-md)",
                  background: "var(--surface-1)",
                  minWidth: 0,
                  maxWidth: "100%",
                  overflow: "hidden",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "var(--space-4)", minWidth: 0, maxWidth: "100%" }}>
                  <div style={{ flex: 1, minWidth: 0, cursor: "pointer" }} onClick={() => toggleExpand(item.id)}>
                    <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap", marginBottom: "var(--space-1)" }}>
                      <span className="badge badge--free" style={{ fontSize: "11px", textTransform: "uppercase" }}>
                        {item.category.replace(/_/g, " ")}
                      </span>
                      {item.isSeeded && <span className="badge badge--stable" style={{ fontSize: "11px" }}>Platform Baseline</span>}
                      {item.authorSkill && (
                        <span style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
                          by {item.authorSkill}
                        </span>
                      )}
                      <span style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
                        {new Date(item.timestamp).toLocaleDateString()}
                      </span>
                    </div>

                    <strong style={{ fontSize: "var(--text-base)", color: "var(--text-primary)", display: "block", wordBreak: "break-word" }}>
                      {item.title}
                    </strong>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => toggleExpand(item.id)}
                      style={{ padding: "4px 8px" }}
                      title={isExpanded ? "Collapse" : "Expand"}
                    >
                      {isExpanded ? <CaretUp size={14} /> : <CaretDown size={14} />}
                    </button>

                    {item.isOwner && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => handleDeleteMemory(item.id, item.title)}
                        style={{ padding: "4px 8px", color: "var(--text-tertiary)" }}
                        title="Delete memory record"
                      >
                        <Trash size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Content */}
                <div
                  style={{
                    marginTop: "var(--space-2)",
                    fontSize: "var(--text-sm)",
                    color: "var(--text-secondary)",
                    lineHeight: 1.6,
                    whiteSpace: isExpanded ? "pre-wrap" : "nowrap",
                    overflow: "hidden",
                    textOverflow: isExpanded ? "clip" : "ellipsis",
                    maxWidth: "100%",
                  }}
                >
                  {item.content}
                </div>

                {item.tags.length > 0 && (
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "var(--space-3)" }}>
                    {item.tags.map((tag) => (
                      <span
                        key={tag}
                        style={{
                          fontSize: "11px",
                          padding: "2px 6px",
                          borderRadius: "4px",
                          background: "var(--surface-2)",
                          color: "var(--text-tertiary)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                        }}
                      >
                        <Tag size={10} />
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

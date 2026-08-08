"use client";

import { useState } from "react";
import { 
  Brain, 
  Plus, 
  Download, 
  Tag, 
  Bookmark, 
  ShieldCheck, 
  Check, 
  MagnifyingGlass,
  FileText
} from "@phosphor-icons/react";
import { RevealSection } from "@/components/RevealSection";
import { INITIAL_MEMORIES, MemoryRecord, MemoryCategory, exportMemoryContext } from "@/lib/memory";

export default function MemoryDashboardPage() {
  const [memories, setMemories] = useState<MemoryRecord[]>(INITIAL_MEMORIES);
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [copied, setCopied] = useState(false);

  // New memory form state
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<MemoryCategory>("adr");
  const [newContent, setNewContent] = useState("");
  const [newTags, setNewTags] = useState("");

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle || !newContent) return;

    const record: MemoryRecord = {
      id: `mem_${Date.now()}`,
      title: newTitle,
      category: newCategory,
      content: newContent,
      tags: newTags.split(",").map(t => t.trim()).filter(Boolean),
      authorSkill: "user-defined",
      timestamp: new Date().toISOString()
    };

    setMemories([record, ...memories]);
    setNewTitle("");
    setNewContent("");
    setNewTags("");
    setShowAddForm(false);
  };

  const handleExport = () => {
    const exportedText = exportMemoryContext(memories);
    navigator.clipboard.writeText(exportedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const filteredMemories = memories.filter(m => {
    if (activeCategory !== "all" && m.category !== activeCategory) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.tags.some(t => t.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const getCategoryBadge = (cat: MemoryCategory) => {
    switch (cat) {
      case "adr":
        return <span className="badge" style={{ background: "var(--accent)15", color: "var(--accent)", borderColor: "var(--accent)30" }}>ADR</span>;
      case "standard":
        return <span className="badge badge--stable">Standard</span>;
      case "execution_pattern":
        return <span className="badge" style={{ background: "#3B82F615", color: "#3B82F6", borderColor: "#3B82F630" }}>Pattern</span>;
      default:
        return <span className="badge" style={{ background: "#8B5CF615", color: "#8B5CF6", borderColor: "#8B5CF630" }}>Context</span>;
    }
  };

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", paddingBottom: "var(--space-16)" }}>
      {/* Header */}
      <RevealSection>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "var(--space-8)" }}>
          <div>
            <span className="overline">Phase 5.4 Context Engine</span>
            <h1 style={{ fontSize: "var(--text-3xl)", fontWeight: 700, marginBottom: "var(--space-2)" }}>
              Memory Layer & Knowledge Base
            </h1>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", maxWidth: "65ch" }}>
              Store persistent Architectural Decision Records (ADRs), project standards, and agent context. Skills automatically read from this knowledge store during activation.
            </p>
          </div>

          <div style={{ display: "flex", gap: "var(--space-3)" }}>
            <button onClick={handleExport} className="btn btn--outline btn--sm" style={{ gap: 6 }}>
              {copied ? <Check size={14} color="var(--success)" /> : <Download size={14} />}
              {copied ? "Context Copied" : "Export Context"}
            </button>
            <button onClick={() => setShowAddForm(!showAddForm)} className="btn btn--primary btn--sm" style={{ gap: 6 }}>
              <Plus size={14} weight="bold" /> Add Memory
            </button>
          </div>
        </header>
      </RevealSection>

      {/* Add Memory Form */}
      {showAddForm && (
        <RevealSection>
          <form onSubmit={handleAddMemory} style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-xl)", padding: "var(--space-6)", marginBottom: "var(--space-8)" }}>
            <h3 style={{ fontSize: "var(--text-base)", fontWeight: 600, marginBottom: "var(--space-4)" }}>Add Knowledge Record</h3>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 200px", gap: "var(--space-4)", marginBottom: "var(--space-4)" }}>
              <div>
                <label className="overline" style={{ display: "block", marginBottom: "var(--space-1)" }}>Title</label>
                <input type="text" className="input" value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="e.g. ADR-002: Use Redis for Session Caching" style={{ width: "100%" }} required />
              </div>
              <div>
                <label className="overline" style={{ display: "block", marginBottom: "var(--space-1)" }}>Category</label>
                <select className="input" value={newCategory} onChange={e => setNewCategory(e.target.value as MemoryCategory)} style={{ width: "100%" }}>
                  <option value="adr">ADR (Architectural Decision)</option>
                  <option value="standard">Project Standard</option>
                  <option value="execution_pattern">Execution Pattern</option>
                  <option value="agent_context">Agent Context</option>
                </select>
              </div>
            </div>

            <div style={{ marginBottom: "var(--space-4)" }}>
              <label className="overline" style={{ display: "block", marginBottom: "var(--space-1)" }}>Content / Decision Summary</label>
              <textarea className="input" rows={3} value={newContent} onChange={e => setNewContent(e.target.value)} placeholder="Detailed rationale, constraints, and instructions for agents..." style={{ width: "100%", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)" }} required />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "var(--space-4)", alignItems: "flex-end" }}>
              <div>
                <label className="overline" style={{ display: "block", marginBottom: "var(--space-1)" }}>Tags (comma-separated)</label>
                <input type="text" className="input" value={newTags} onChange={e => setNewTags(e.target.value)} placeholder="database, caching, architecture" style={{ width: "100%" }} />
              </div>
              <button type="submit" className="btn btn--primary btn--sm">Save Record</button>
            </div>
          </form>
        </RevealSection>
      )}

      {/* Filter & Search Bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-6)", flexWrap: "wrap", gap: "var(--space-4)" }}>
        <div style={{ display: "flex", gap: "var(--space-2)" }}>
          {["all", "adr", "standard", "execution_pattern", "agent_context"].map(cat => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`btn btn--sm ${activeCategory === cat ? "btn--primary" : "btn--secondary"}`}
              style={{ borderRadius: "var(--radius-full)", textTransform: "capitalize" }}
            >
              {cat.replace("_", " ")}
            </button>
          ))}
        </div>

        <div style={{ position: "relative" }}>
          <input
            type="text"
            className="input"
            placeholder="Search memories or tags..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{ paddingLeft: 32, width: 260 }}
          />
          <MagnifyingGlass size={16} style={{ position: "absolute", left: 10, top: 10, color: "var(--text-tertiary)" }} />
        </div>
      </div>

      {/* Memory Cards Stream */}
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
        {filteredMemories.map((mem, idx) => (
          <RevealSection key={mem.id} delay={idx * 0.05}>
            <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-xl)", padding: "var(--space-6)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "var(--space-3)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {getCategoryBadge(mem.category)}
                  <h3 style={{ fontSize: "var(--text-base)", fontWeight: 600 }}>{mem.title}</h3>
                </div>
                <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                  {new Date(mem.timestamp).toLocaleDateString()}
                </span>
              </div>

              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: "var(--space-4)", fontFamily: "var(--font-mono)", background: "var(--surface-1)", padding: "var(--space-4)", borderRadius: "var(--radius-md)" }}>
                {mem.content}
              </p>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
                <span>Author Skill: <code style={{ color: "var(--text-secondary)" }}>{mem.authorSkill ?? "User"}</code></span>
                
                <div style={{ display: "flex", gap: 6 }}>
                  {mem.tags.map(t => (
                    <span key={t} style={{ background: "var(--surface-2)", color: "var(--text-tertiary)", padding: "2px 8px", borderRadius: "var(--radius-sm)" }}>
                      #{t}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </RevealSection>
        ))}
      </div>
    </div>
  );
}

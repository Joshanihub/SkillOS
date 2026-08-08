"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";

const STEPS = [
  { id: 1, title: "Define your expertise",    desc: "Tell us what domain you want to encode."                       },
  { id: 2, title: "Demonstrate the process",  desc: "Walk through how you'd approach the task, step by step."      },
  { id: 3, title: "AI extracts the structure",desc: "We extract the decision tree, failure modes, and quality gates."},
  { id: 4, title: "Review the SDS draft",     desc: "Edit each of the 13 skill components in a structured editor." },
  { id: 5, title: "Validate & publish",       desc: "Run the 3-test harness and publish to the registry."          },
];

const SDS_COMPONENT_LABELS = [
  "Skill Metadata",
  "Professional Identity",
  "Knowledge Taxonomy",
  "Capability Boundaries",
  "Decision Engine",
  "Constraint Matrix",
  "Failure Mode Library",
  "Quality Gates",
  "Output Templates",
  "Ethical Constraint Layer",
  "Safety Layer",
  "Collaboration Contract",
  "Validation Record",
];

type Phase = "landing" | "recording" | "extracting" | "reviewing" | "submitting" | "done";

interface Message { role: "system" | "user" | "assistant"; content: string; }

interface SDSDraft {
  skill_name: string;
  display_name: string;
  tier: number;
  domain: string;
  description: string;
  completeness_pct: number;
  missing_components: string[];
  extraction_method: "llm" | "template";
  components: Record<string, string>;
}

const INITIAL_MESSAGES: Message[] = [
  {
    role: "assistant",
    content:
      "Welcome to Skill Studio. I'll guide you through recording your expertise as a SkillOS skill.\n\n**First question:** What is your area of expertise, and what specific task should this skill help with?\n\nBe as specific as you would be describing the role to a colleague. For example: *\"I'm a healthcare attorney specialising in HIPAA compliance audits for hospital systems.\"*",
  },
];

const COMPONENT_KEYS = [
  "metadata", "professional_identity", "knowledge_taxonomy", "capability_boundaries",
  "decision_engine", "constraint_matrix", "failure_modes", "quality_gates",
  "output_templates", "ethical_constraints", "safety_layer", "collaboration_contract",
  "validation_record",
];

export default function StudioPage() {
  const [phase, setPhase] = useState<Phase>("landing");
  const [messages, setMessages] = useState<Message[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SDSDraft | null>(null);
  const [editedComponents, setEditedComponents] = useState<Record<string, string>>({});
  const [activeComponent, setActiveComponent] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || isLoading) return;

    const userMsg: Message = { role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);

    try {
      const res = await fetch("/api/studio/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, message: text, messages: [...messages, userMsg] }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(err.error ?? `HTTP ${res.status}`);
      }

      const data = await res.json() as { sessionId: string; reply: string; readyToExtract: boolean };
      if (data.sessionId) setSessionId(data.sessionId);
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);

      if (data.readyToExtract) {
        setTimeout(() => startExtraction(data.sessionId ?? sessionId), 1200);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `⚠️ ${err instanceof Error ? err.message : "Something went wrong. Please try again."}` },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const startExtraction = async (sid: string | null) => {
    if (!sid) return;
    setPhase("extracting");
    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: "✨ Great — I have enough context to extract the skill structure. Running the SDS extraction now..." },
    ]);

    try {
      // Build transcript text for the extract API
      const transcript = messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
      const res = await fetch("/api/studio/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript, skill_hint: "" }),
      });

      if (!res.ok) throw new Error(`Extract failed: ${res.status}`);
      const data = await res.json() as { draft: SDSDraft };
      setDraft(data.draft);
      setEditedComponents(data.draft.components ?? {});
      setPhase("reviewing");
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `⚠️ Extraction failed: ${err instanceof Error ? err.message : "Unknown error"}. Please try again.` },
      ]);
      setPhase("recording");
    }
  };

  const submitDraft = async () => {
    if (!draft || !sessionId) return;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/studio/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          skillName: draft.skill_name,
          displayName: draft.display_name,
          components: editedComponents,
        }),
      });
      if (!res.ok) throw new Error(`Submit failed: ${res.status}`);
      setPhase("done");
    } catch (err) {
      alert(`Submission failed: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Landing ────────────────────────────────────────────────────────────────
  if (phase === "landing") {
    return (
      <div className="container section">
        <div style={{ textAlign: "center", marginBottom: "var(--space-12)" }}>
          <div style={{ fontSize: "3.5rem", marginBottom: "var(--space-5)" }}>🎙️</div>
          <h1 style={{ marginBottom: "var(--space-4)" }}>Skill Studio</h1>
          <p style={{ maxWidth: "52ch", marginInline: "auto", fontSize: "var(--text-lg)", marginBottom: "var(--space-8)" }}>
            You don't need to know prompt engineering. Walk through how you work —
            we'll extract the structure and build the skill for you.
          </p>
          <button className="btn btn--primary btn--lg" id="studio-start-btn" onClick={() => setPhase("recording")}>
            Start Recording
          </button>
        </div>

        <div id="how-it-works" style={{ maxWidth: 720, marginInline: "auto" }}>
          <h2 style={{ textAlign: "center", marginBottom: "var(--space-8)" }}>How it works</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
            {STEPS.map((step) => (
              <div key={step.id} className="card" style={{ display: "flex", gap: "var(--space-5)", alignItems: "flex-start" }}>
                <div style={{
                  width: 36, height: 36, borderRadius: "var(--radius-full)",
                  background: "var(--accent)", color: "white",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontFamily: "var(--font-display)", fontWeight: 800, flexShrink: 0,
                }}>{step.id}</div>
                <div>
                  <div style={{ fontWeight: 700, marginBottom: "var(--space-1)" }}>{step.title}</div>
                  <p style={{ margin: 0, fontSize: "var(--text-sm)" }}>{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Extracting ─────────────────────────────────────────────────────────────
  if (phase === "extracting") {
    return (
      <div className="container section" style={{ textAlign: "center" }}>
        <div style={{ fontSize: "3rem", marginBottom: "var(--space-6)" }}>✨</div>
        <h2>Extracting skill structure…</h2>
        <p style={{ marginTop: "var(--space-4)", marginInline: "auto", color: "var(--text-secondary)" }}>
          Analysing your demonstration and generating all 13 SDS components.
        </p>
        <div style={{ marginTop: "var(--space-8)", maxWidth: 360, marginInline: "auto" }}>
          {SDS_COMPONENT_LABELS.map((label, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-3)", fontSize: "var(--text-sm)", color: "var(--text-tertiary)" }}>
              <div className="skeleton" style={{ width: 16, height: 16, borderRadius: "var(--radius-full)", flexShrink: 0 }} />
              {String(i + 1).padStart(2, "0")}. {label}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ── Reviewing — real SDS draft editor ─────────────────────────────────────
  if (phase === "reviewing" && draft) {
    const currentKey = COMPONENT_KEYS[activeComponent];
    return (
      <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", minHeight: "calc(100svh - 64px)" }}>
        {/* Sidebar — component navigator */}
        <aside style={{ background: "var(--surface-1)", borderRight: "1px solid var(--surface-2)", padding: "var(--space-5)", overflowY: "auto", position: "sticky", top: 64, height: "calc(100svh - 64px)" }}>
          <div style={{ marginBottom: "var(--space-5)" }}>
            <div style={{ fontWeight: 800, fontSize: "var(--text-sm)", marginBottom: "var(--space-1)" }}>{draft.display_name}</div>
            <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
              <span className={`badge badge--tier-${draft.tier}`}>Tier {draft.tier}</span>
              <span className="badge">{draft.domain}</span>
            </div>
            <div style={{ marginTop: "var(--space-3)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
              Completeness: <strong style={{ color: draft.completeness_pct >= 80 ? "var(--accent)" : "#ef4444" }}>{draft.completeness_pct}%</strong>
            </div>
            <div style={{ marginTop: "var(--space-2)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
              Extracted via: <strong>{draft.extraction_method}</strong>
            </div>
          </div>

          <div style={{ fontWeight: 700, fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-tertiary)", marginBottom: "var(--space-3)" }}>
            13 Components
          </div>
          <nav style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
            {SDS_COMPONENT_LABELS.map((label, i) => (
              <button
                key={i}
                onClick={() => setActiveComponent(i)}
                id={`sds-nav-${i}`}
                style={{
                  background: activeComponent === i ? "var(--accent)15" : "transparent",
                  border: "none",
                  borderRadius: "var(--radius-md)",
                  padding: "var(--space-2) var(--space-3)",
                  textAlign: "left",
                  cursor: "pointer",
                  color: activeComponent === i ? "var(--accent)" : "var(--text-secondary)",
                  fontWeight: activeComponent === i ? 700 : 400,
                  fontSize: "var(--text-sm)",
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                }}
              >
                <span style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)", flexShrink: 0 }}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                {label}
              </button>
            ))}
          </nav>

          <div style={{ marginTop: "var(--space-6)", display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
            <button
              className="btn btn--primary"
              id="studio-submit-btn"
              onClick={submitDraft}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Submitting…" : "Submit for Review"}
            </button>
            <button className="btn btn--ghost btn--sm" onClick={() => { setPhase("landing"); setMessages(INITIAL_MESSAGES); setSessionId(null); setDraft(null); }}>
              ← Start over
            </button>
          </div>
        </aside>

        {/* Editor pane */}
        <main style={{ padding: "var(--space-8)", overflowY: "auto" }}>
          <div style={{ maxWidth: 760, marginInline: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-6)" }}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-lg)", fontWeight: 700, color: "var(--accent)" }}>
                {String(activeComponent + 1).padStart(2, "0")}
              </span>
              <h2 style={{ margin: 0 }}>{SDS_COMPONENT_LABELS[activeComponent]}</h2>
            </div>

            <textarea
              id={`sds-editor-${activeComponent}`}
              value={editedComponents[currentKey] ?? ""}
              onChange={(e) => setEditedComponents(prev => ({ ...prev, [currentKey]: e.target.value }))}
              className="input"
              style={{ width: "100%", minHeight: 480, resize: "vertical", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", lineHeight: 1.7 }}
              placeholder={`Enter content for component ${activeComponent + 1}: ${SDS_COMPONENT_LABELS[activeComponent]}`}
              aria-label={`Edit ${SDS_COMPONENT_LABELS[activeComponent]}`}
            />

            <div style={{ display: "flex", justifyContent: "space-between", marginTop: "var(--space-4)" }}>
              <button
                className="btn btn--secondary btn--sm"
                disabled={activeComponent === 0}
                onClick={() => setActiveComponent(i => i - 1)}
                id="sds-prev-btn"
              >
                ← Previous
              </button>
              {activeComponent < 12 ? (
                <button
                  className="btn btn--primary btn--sm"
                  onClick={() => setActiveComponent(i => i + 1)}
                  id="sds-next-btn"
                >
                  Next →
                </button>
              ) : (
                <button
                  className="btn btn--primary"
                  onClick={submitDraft}
                  disabled={isSubmitting}
                  id="sds-finish-btn"
                >
                  {isSubmitting ? "Submitting…" : "Submit for Review ✓"}
                </button>
              )}
            </div>

            {draft.missing_components.length > 0 && (
              <div className="card" style={{ marginTop: "var(--space-6)", borderColor: "#ef444440", background: "#ef444408" }}>
                <div style={{ fontSize: "var(--text-sm)", fontWeight: 700, color: "#ef4444", marginBottom: "var(--space-2)" }}>
                  ⚠️ Components needing attention
                </div>
                <ul style={{ margin: 0, paddingLeft: "var(--space-5)", fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                  {draft.missing_components.map(c => <li key={c}>{c}</li>)}
                </ul>
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  // ── Done ───────────────────────────────────────────────────────────────────
  if (phase === "done") {
    return (
      <div className="container section" style={{ textAlign: "center" }}>
        <div style={{ fontSize: "3rem", marginBottom: "var(--space-5)" }}>🎉</div>
        <h2>Skill submitted for review!</h2>
        <p style={{ marginInline: "auto", marginTop: "var(--space-4)", color: "var(--text-secondary)" }}>
          Your skill has been added to the admin review queue. You'll be notified when it's approved and published to the registry.
        </p>
        <div style={{ display: "flex", gap: "var(--space-4)", justifyContent: "center", marginTop: "var(--space-8)", flexWrap: "wrap" }}>
          <Link href="/skills" className="btn btn--primary">Browse Skills</Link>
          <button className="btn btn--secondary" onClick={() => { setPhase("landing"); setMessages(INITIAL_MESSAGES); setSessionId(null); setDraft(null); }}>
            Record Another
          </button>
        </div>
      </div>
    );
  }

  // ── Chat recording interface ───────────────────────────────────────────────
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "calc(100svh - 64px)" }}>
      <div style={{ background: "var(--surface-1)", borderBottom: "1px solid var(--surface-2)", padding: "var(--space-4) var(--space-6)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <span style={{ fontWeight: 700, fontFamily: "var(--font-display)" }}>🎙️ Recording Session</span>
          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginLeft: "var(--space-3)" }}>
            Guided chat · 5 rounds · answers build your SDS
          </span>
        </div>
        <button className="btn btn--ghost btn--sm" onClick={() => setPhase("landing")} id="studio-exit-btn">✕ Exit</button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "var(--space-6)", display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
        {messages.map((msg, i) => (
          <div key={i} style={{ alignSelf: msg.role === "user" ? "flex-end" : "flex-start", maxWidth: "72%" }}>
            <div style={{
              background: msg.role === "user" ? "var(--accent)" : "var(--surface-1)",
              color: msg.role === "user" ? "white" : "var(--text-primary)",
              borderRadius: msg.role === "user" ? "var(--radius-lg) var(--radius-lg) var(--radius-sm) var(--radius-lg)" : "var(--radius-lg) var(--radius-lg) var(--radius-lg) var(--radius-sm)",
              padding: "var(--space-4) var(--space-5)",
              fontSize: "var(--text-sm)",
              lineHeight: 1.6,
              whiteSpace: "pre-wrap",
              boxShadow: "var(--shadow-sm)",
            }}>
              {msg.content}
            </div>
          </div>
        ))}
        {isLoading && (
          <div style={{ alignSelf: "flex-start" }}>
            <div className="skeleton" style={{ width: 120, height: 36, borderRadius: "var(--radius-lg)" }} />
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div style={{ background: "var(--surface-1)", borderTop: "1px solid var(--surface-2)", padding: "var(--space-4) var(--space-6)", display: "flex", gap: "var(--space-3)" }}>
        <textarea
          id="studio-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
          placeholder="Describe your expertise or answer the question above… (Enter to send, Shift+Enter for newline)"
          className="input"
          style={{ flex: 1, resize: "none", minHeight: 52, maxHeight: 140 }}
          rows={2}
          aria-label="Chat input"
          disabled={isLoading}
        />
        <button className="btn btn--primary" onClick={sendMessage} disabled={isLoading || !input.trim()} id="studio-send-btn" aria-label="Send message">
          {isLoading ? "…" : "Send"}
        </button>
      </div>
    </div>
  );
}

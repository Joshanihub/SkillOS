"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import styles from "./Studio.module.css";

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
        <div className={styles.landingHeader}>
          <div className={styles.landingIcon}>🎙️</div>
          <h1>Skill Studio</h1>
          <p>
            You don't need to know prompt engineering. Walk through how you work —
            we'll extract the structure and build the skill for you.
          </p>
          <button className="btn btn--primary btn--lg" id="studio-start-btn" onClick={() => setPhase("recording")}>
            Start Recording
          </button>
        </div>

        <div id="how-it-works" className={styles.howItWorks}>
          <h2>How it works</h2>
          <div className={styles.stepsList}>
            {STEPS.map((step) => (
              <div key={step.id} className={`card ${styles.stepCard}`}>
                <div className={styles.stepNumber}>{step.id}</div>
                <div>
                  <div className={styles.stepTitle}>{step.title}</div>
                  <p className={styles.stepDesc}>{step.desc}</p>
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
      <div className={`container section ${styles.extractingContainer}`}>
        <div className={styles.extractingIcon}>✨</div>
        <h2>Extracting skill structure…</h2>
        <p className={styles.extractingSubtitle}>
          Analysing your demonstration and generating all 13 SDS components.
        </p>
        <div className={styles.extractingList}>
          {SDS_COMPONENT_LABELS.map((label, i) => (
            <div key={i} className={styles.extractingItem}>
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
      <div className={styles.reviewLayout}>
        {/* Sidebar — component navigator */}
        <aside className={styles.reviewSidebar}>
          <div className={styles.draftMeta}>
            <div className={styles.draftTitle}>{draft.display_name}</div>
            <div className={styles.draftBadges}>
              <span className={`badge badge--tier-${draft.tier}`}>Tier {draft.tier}</span>
              <span className="badge">{draft.domain}</span>
            </div>
            <div className={styles.draftStat}>
              Completeness: <strong style={{ color: draft.completeness_pct >= 80 ? "var(--accent)" : "#ef4444" }}>{draft.completeness_pct}%</strong>
            </div>
            <div className={styles.draftStat}>
              Extracted via: <strong>{draft.extraction_method}</strong>
            </div>
          </div>

          <div className={styles.componentNavTitle}>
            13 Components
          </div>
          <nav className={styles.componentList}>
            {SDS_COMPONENT_LABELS.map((label, i) => (
              <button
                key={i}
                onClick={() => setActiveComponent(i)}
                id={`sds-nav-${i}`}
                className={`${styles.componentBtn} ${activeComponent === i ? styles["componentBtn--active"] : ""}`}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                  <span style={{ fontFamily: "var(--font-mono)", flexShrink: 0 }}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {label}
                </div>
                {/* Visual completion indicator based on content existance */}
                {editedComponents[COMPONENT_KEYS[i]] && editedComponents[COMPONENT_KEYS[i]].length > 10 ? (
                  <span className={`${styles.statusIcon} ${styles["statusIcon--success"]}`}>●</span>
                ) : (
                   <span className={`${styles.statusIcon} ${styles["statusIcon--warning"]}`}>●</span>
                )}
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
        <section className={styles.reviewMain}>
          <div className={styles.reviewHeader}>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-lg)", fontWeight: 700, color: "var(--accent)" }}>
                {String(activeComponent + 1).padStart(2, "0")}
              </span>
              <h2 className={styles.reviewHeaderTitle}>{SDS_COMPONENT_LABELS[activeComponent]}</h2>
            </div>
          </div>

          <div className={styles.reviewContent}>
            <div style={{ maxWidth: 860, marginInline: "auto", height: "100%", display: "flex", flexDirection: "column" }}>
              <textarea
                id={`sds-editor-${activeComponent}`}
                value={editedComponents[currentKey] ?? ""}
                onChange={(e) => setEditedComponents(prev => ({ ...prev, [currentKey]: e.target.value }))}
                className={styles.componentTextarea}
                placeholder={`Enter content for component ${activeComponent + 1}: ${SDS_COMPONENT_LABELS[activeComponent]}`}
                aria-label={`Edit ${SDS_COMPONENT_LABELS[activeComponent]}`}
              />
              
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
          </div>
          
          <div className={styles.reviewFooter}>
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
        </section>
      </div>
    );
  }

  // ── Done ───────────────────────────────────────────────────────────────────
  if (phase === "done") {
    return (
      <div className={`container section ${styles.extractingContainer}`}>
        <div className={styles.landingIcon} style={{ animation: "none", transform: "none" }}>🎉</div>
        <h2>Skill submitted for review!</h2>
        <p className={styles.extractingSubtitle}>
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
    <div className={styles.recordingLayout}>
      <div className={styles.chatMain}>
        <div style={{ background: "var(--surface-1)", borderBottom: "1px solid var(--surface-2)", padding: "var(--space-4) var(--space-6)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <span style={{ fontWeight: 700, fontFamily: "var(--font-display)" }}>🎙️ Recording Session</span>
            <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginLeft: "var(--space-3)" }}>
              Guided chat · 5 rounds · answers build your SDS
            </span>
          </div>
          <button className="btn btn--ghost btn--sm" onClick={() => setPhase("landing")} id="studio-exit-btn">✕ Exit</button>
        </div>

        <div className={styles.chatMessages}>
          {messages.map((msg, i) => (
            <div key={i} className={`${styles.message} ${msg.role === "user" ? styles["message--user"] : styles["message--assistant"]}`}>
              <div className={styles.avatar}>
                {msg.role === "user" ? "👤" : "🤖"}
              </div>
              <div className={styles.messageContent}>
                {msg.content}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className={styles.typingIndicator}>
              <div className="skeleton" style={{ width: 120, height: 36, borderRadius: "var(--radius-lg)" }} />
              Analysing context...
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className={styles.chatInputArea}>
          <div className={styles.inputWrapper}>
            <textarea
              id="studio-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
              placeholder="Describe your expertise or answer the question above… (Enter to send, Shift+Enter for newline)"
              className={styles.chatInput}
              rows={1}
              aria-label="Chat input"
              disabled={isLoading}
            />
            <button className={styles.sendBtn} onClick={sendMessage} disabled={isLoading || !input.trim()} id="studio-send-btn" aria-label="Send message">
              ↑
            </button>
          </div>
        </div>
      </div>
      
      <aside className={styles.recordingSidebar}>
        <h3 className={styles.sidebarTitle}>Extraction Progress</h3>
        <div className={styles.checklist}>
          {/* Mock Checklist for the recording phase to provide feedback to user */}
          <div className={`${styles.checklistItem} ${messages.length > 2 ? styles["checklistItem--done"] : ""}`}>
            <div className={styles.checklistIcon}>✓</div>
            <div className={styles.checklistText}>Identify core expertise domain and tier</div>
          </div>
          <div className={`${styles.checklistItem} ${messages.length > 4 ? styles["checklistItem--done"] : ""}`}>
            <div className={styles.checklistIcon}>✓</div>
            <div className={styles.checklistText}>Extract capabilities and boundaries</div>
          </div>
          <div className={`${styles.checklistItem} ${messages.length > 6 ? styles["checklistItem--done"] : ""}`}>
            <div className={styles.checklistIcon}>✓</div>
            <div className={styles.checklistText}>Define quality gates and failure modes</div>
          </div>
          <div className={`${styles.checklistItem} ${messages.length > 8 ? styles["checklistItem--done"] : ""}`}>
            <div className={styles.checklistIcon}>✓</div>
            <div className={styles.checklistText}>Establish collaboration triggers</div>
          </div>
        </div>
        
        <div className={styles.extractBtnWrapper}>
          <button 
            className="btn btn--primary" 
            style={{ width: "100%", justifyContent: "center" }}
            onClick={async () => {
              if (sessionId) {
                setIsLoading(true);
                try {
                  const res = await fetch("/api/studio/extract", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ sessionId }),
                  });
                  if (!res.ok) throw new Error("Failed to extract");
                  const data = await res.json() as { draft: SDSDraft };
                  setDraft(data.draft);
                  const initialEdits: Record<string, string> = {};
                  for (let i = 0; i < COMPONENT_KEYS.length; i++) {
                    const k = COMPONENT_KEYS[i];
                    initialEdits[k] = data.draft.components[k] ?? "";
                  }
                  setEditedComponents(initialEdits);
                  setPhase("reviewing");
                } catch (e) {
                  alert(e instanceof Error ? e.message : "Failed to extract");
                } finally {
                  setIsLoading(false);
                }
              }
            }}
            disabled={messages.length < 5 || isLoading}
          >
            Generate SDS Draft
          </button>
          <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", textAlign: "center", marginTop: "var(--space-3)" }}>
            Requires at least 2 conversational rounds.
          </p>
        </div>
      </aside>
    </div>
  );
}

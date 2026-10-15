"use client";

import { useState } from "react";
import {
  CheckCircle,
  Copy,
  Lightning,
  CircleNotch,
  Sparkle,
  ArrowSquareOut,
  X,
  Question,
  Robot,
} from "@phosphor-icons/react";

interface SkillActionsProps {
  skillName: string;
  displayName?: string;
  canActivate: boolean;
  loginRequired: boolean;
  skillContent?: string;
}

interface McpToolResponse {
  result?: { content?: Array<{ text?: string }>; isError?: boolean };
}

interface FriendlyError {
  what: string;
  why: string;
  nextStep: string;
}

/**
 * SkillActions — AI-Agnostic skill activation and prompt blueprint delivery.
 * Equips any AI assistant (ChatGPT, Claude, Cursor, Gemini, local models) with the SDS 1.0 blueprint.
 */
export function SkillActions({
  skillName,
  displayName,
  canActivate,
  loginRequired,
  skillContent,
}: SkillActionsProps) {
  const [activating, setActivating] = useState(false);
  const [activationMessage, setActivationMessage] = useState<string | null>(null);
  const [friendlyError, setFriendlyError] = useState<FriendlyError | null>(null);
  const [copiedMcp, setCopiedMcp] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [copiedAiPrompt, setCopiedAiPrompt] = useState(false);

  const readableName = displayName || skillName.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  function readSpecification(): void {
    document.getElementById("skill-specification")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function formatAiPrompt(): string {
    const header = `You are operating as a SkillOS Senior Specialist: ${readableName}.`;
    const coreRules = `
OPERATING PRINCIPLES:
1. Understand the real underlying goal before jumping into generation.
2. Follow domain-specific quality gates and failure mode prevention.
3. State trade-offs explicitly and do not guess without calibrated confidence.
4. Review your own draft against industry standards before giving the final answer.`;

    if (!skillContent) {
      return `${header}\n${coreRules}\n\nReady. What task shall we work on?`;
    }

    // Extract core identity and decision instructions, keeping it compact for any LLM
    const cleanContent = skillContent
      .replace(/^---[\s\S]*?---/, "") // strip frontmatter
      .trim();

    return `${header}\n${coreRules}\n\n--- SPECIALIST BLUEPRINT ---\n${cleanContent.slice(0, 3000)}\n\n---\nReady. What task shall we tackle?`;
  }

  async function copyForAi(): Promise<void> {
    const prompt = formatAiPrompt();
    await navigator.clipboard.writeText(prompt);
    setCopiedAiPrompt(true);
    setTimeout(() => setCopiedAiPrompt(false), 2500);
  }

  async function activateSkill(): Promise<void> {
    if (loginRequired) {
      window.location.assign(`/login?from=${encodeURIComponent(`/skills/${skillName.replace(/_/g, "-")}`)}`);
      return;
    }
    if (!canActivate) {
      setFriendlyError({
        what: "This skill cannot be activated online right now.",
        why: "This skill may be gated by your current plan tier or temporarily reserved.",
        nextStep: "You can copy the instructions into your AI assistant directly using the button above.",
      });
      return;
    }

    setActivating(true);
    setActivationMessage(null);
    setFriendlyError(null);

    try {
      const response = await fetch("/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: `web-skill-${Date.now()}`,
          method: "tools/call",
          params: { name: "activate_skill", arguments: { skill_name: skillName } },
        }),
      });
      const payload = (await response.json()) as McpToolResponse;
      const toolText = payload.result?.content?.[0]?.text;
      if (!response.ok || payload.result?.isError) {
        setFriendlyError({
          what: "Online activation was not completed.",
          why: toolText ?? "The activation service returned an unexpected status.",
          nextStep: "Your account quota has not been charged. You can use this skill directly in your AI assistant right now.",
        });
        return;
      }
      setActivationMessage("✓ Skill activated! Ready in your web session and MCP AI client.");
    } catch {
      setFriendlyError({
        what: "Could not connect to the activation service.",
        why: "Network connection was interrupted.",
        nextStep: "Check your internet connection or copy the blueprint directly into your AI assistant.",
      });
    } finally {
      setActivating(false);
    }
  }

  async function copyMcpCall(): Promise<void> {
    await navigator.clipboard.writeText(`activate_skill({ skill_name: "${skillName}" })`);
    setCopiedMcp(true);
    setTimeout(() => setCopiedMcp(false), 2000);
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: "0.5rem", width: "100%" }}>
      {/* ── Primary Non-Technical Button: Use with Any AI ── */}
      <button
        type="button"
        onClick={() => setShowAiModal(true)}
        className="btn btn--primary"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "0.35rem",
          background: "var(--accent)",
          color: "#fff",
          fontWeight: 650,
        }}
        id="btn-use-with-ai"
      >
        <Sparkle size={16} /> Use with your AI
      </button>

      {/* ── Secondary Developer Buttons ── */}
      <button
        type="button"
        onClick={activateSkill}
        disabled={activating}
        className="btn btn--secondary"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "0.35rem",
        }}
        id="btn-activate-skill"
      >
        {activating ? (
          <>
            <CircleNotch size={15} style={{ animation: "spin 1s linear infinite" }} /> Activating...
          </>
        ) : (
          <>
            <Lightning size={15} /> Activate via MCP
          </>
        )}
      </button>

      <button
        type="button"
        onClick={copyMcpCall}
        className="btn btn--ghost"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "0.35rem",
        }}
        id="btn-copy-mcp"
      >
        {copiedMcp ? (
          <>
            <CheckCircle size={15} /> Copied!
          </>
        ) : (
          <>
            <Copy size={15} /> Copy MCP Call
          </>
        )}
      </button>

      <button
        type="button"
        onClick={readSpecification}
        className="btn btn--ghost"
        id="btn-read-spec"
      >
        Read Specification
      </button>

      {/* ── Activation Confirmation Notice ── */}
      {activationMessage && (
        <div
          role="status"
          aria-live="polite"
          style={{
            width: "100%",
            padding: "0.75rem 1rem",
            backgroundColor: "color-mix(in srgb, var(--accent) 12%, transparent)",
            border: "1px solid color-mix(in srgb, var(--accent) 40%, transparent)",
            borderRadius: "var(--radius-md)",
            color: "var(--text-primary)",
            fontSize: "0.875rem",
            fontWeight: 500,
            marginTop: "0.5rem",
          }}
        >
          {activationMessage}
        </div>
      )}

      {/* ── Non-Technical Friendly Error Box ── */}
      {friendlyError && (
        <div
          role="alert"
          style={{
            width: "100%",
            padding: "1rem",
            backgroundColor: "var(--surface-1)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            marginTop: "0.5rem",
            textAlign: "left",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.5rem" }}>
            <span style={{ fontWeight: 650, color: "var(--text-primary)", fontSize: "0.95rem" }}>
              {friendlyError.what}
            </span>
            <button
              type="button"
              onClick={() => setFriendlyError(null)}
              style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--text-tertiary)" }}
              aria-label="Dismiss message"
            >
              <X size={16} />
            </button>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem", margin: "0 0 0.5rem 0" }}>
            {friendlyError.why}
          </p>
          <p style={{ color: "var(--accent)", fontSize: "0.85rem", fontWeight: 550, margin: 0 }}>
            {friendlyError.nextStep}
          </p>
        </div>
      )}

      {/* ── MODAL: Use with Any AI Assistant ── */}
      {showAiModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-modal-title"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0, 0, 0, 0.65)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
            zIndex: 9999,
          }}
          onClick={() => setShowAiModal(false)}
        >
          <div
            style={{
              backgroundColor: "var(--bg-surface, #ffffff)",
              border: "1px solid var(--border-default)",
              borderRadius: "var(--radius-lg)",
              maxWidth: "540px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "clamp(1.25rem, 4vw, 1.75rem)",
              boxShadow: "0 20px 40px -8px rgba(0, 0, 0, 0.35)",
              textAlign: "left",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Sparkle size={20} style={{ color: "var(--accent)" }} />
                <h2 id="ai-modal-title" style={{ fontSize: "1.25rem", margin: 0, color: "var(--text-primary)" }}>
                  Use with Any AI Assistant
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAiModal(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--text-tertiary)",
                  padding: "4px",
                }}
                aria-label="Close dialog"
              >
                <X size={20} />
              </button>
            </div>

            <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", lineHeight: 1.5, marginBottom: "1.25rem" }}>
              This equips your AI (ChatGPT, Claude, Cursor, Gemini, local models, or corporate tools) with the exact guidelines, checks, and expertise of a senior{" "}
              <strong>{readableName}</strong>.
            </p>

            {/* Step 1 */}
            <div style={{ marginBottom: "1rem", padding: "12px", background: "var(--surface-1)", borderRadius: "var(--radius-md)" }}>
              <div style={{ fontWeight: 650, fontSize: "0.875rem", marginBottom: "0.5rem", color: "var(--text-primary)" }}>
                Step 1: Copy the Expert Instructions
              </div>
              <button
                type="button"
                onClick={copyForAi}
                className="btn btn--primary"
                style={{ width: "100%", justifyContent: "center" }}
              >
                {copiedAiPrompt ? (
                  <>
                    <CheckCircle size={17} /> Copied to Clipboard!
                  </>
                ) : (
                  <>
                    <Copy size={17} /> Click to Copy Instructions
                  </>
                )}
              </button>
            </div>

            {/* Step 2 */}
            <div style={{ marginBottom: "1rem", padding: "12px", background: "var(--surface-1)", borderRadius: "var(--radius-md)" }}>
              <div style={{ fontWeight: 650, fontSize: "0.875rem", marginBottom: "0.5rem", color: "var(--text-primary)" }}>
                Step 2: Open your AI Assistant
              </div>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <a
                  href="https://chatgpt.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--secondary"
                  style={{ flex: 1, justifyContent: "center", textDecoration: "none", minWidth: "120px" }}
                >
                  ChatGPT <ArrowSquareOut size={14} />
                </a>
                <a
                  href="https://claude.ai"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--secondary"
                  style={{ flex: 1, justifyContent: "center", textDecoration: "none", minWidth: "120px" }}
                >
                  Claude <ArrowSquareOut size={14} />
                </a>
                <a
                  href="https://gemini.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--secondary"
                  style={{ flex: 1, justifyContent: "center", textDecoration: "none", minWidth: "120px" }}
                >
                  Gemini <ArrowSquareOut size={14} />
                </a>
              </div>
            </div>

            {/* Step 3 */}
            <div style={{ marginBottom: "1.25rem", padding: "12px", background: "var(--surface-1)", borderRadius: "var(--radius-md)" }}>
              <div style={{ fontWeight: 650, fontSize: "0.875rem", marginBottom: "0.25rem", color: "var(--text-primary)" }}>
                Step 3: Paste and ask your task
              </div>
              <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                Paste the copied instructions into your AI conversation, then type your work task or document to review!
              </p>
            </div>

            {/* Help / Explanation */}
            <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.8rem", color: "var(--text-tertiary)" }}>
                <Question size={15} />
                <span>
                  <strong>Need deeper reasoning?</strong> If your AI assistant ever gives an answer that is too brief, reply:{" "}
                  <em>&ldquo;Expand on this using your specialist rules step-by-step.&rdquo;</em>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

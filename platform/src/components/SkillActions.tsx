"use client";

import { useState } from "react";
import {
  CheckCircle,
  Copy,
  Lightning,
  SpinnerGap,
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
 * Provides immediate, human-friendly access to a registry skill for both
 * ordinary ChatGPT users and developers.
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
  const [showChatGptModal, setShowChatGptModal] = useState(false);
  const [copiedChatGptPrompt, setCopiedChatGptPrompt] = useState(false);

  const readableName = displayName || skillName.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  function readSpecification(): void {
    document.getElementById("skill-specification")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function formatChatGptPrompt(): string {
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

    // Extract core identity and decision instructions, keeping it compact for ChatGPT
    const cleanContent = skillContent
      .replace(/^---[\s\S]*?---/, "") // strip frontmatter
      .trim();

    return `${header}\n${coreRules}\n\n--- SPECIALIST BLUEPRINT ---\n${cleanContent.slice(0, 3000)}\n\n---\nReady. What task shall we tackle?`;
  }

  async function copyForChatGPT(): Promise<void> {
    const prompt = formatChatGptPrompt();
    await navigator.clipboard.writeText(prompt);
    setCopiedChatGptPrompt(true);
    setTimeout(() => setCopiedChatGptPrompt(false), 2500);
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
        nextStep: "You can copy the instructions into ChatGPT directly using the button above.",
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
          nextStep: "Your account quota has not been charged. You can use this skill directly in ChatGPT right now.",
        });
        return;
      }
      setActivationMessage("✓ Skill activated! Ready in your web session and MCP AI client.");
    } catch {
      setFriendlyError({
        what: "Could not connect to the activation service.",
        why: "Network connection was interrupted.",
        nextStep: "Check your internet connection or copy the blueprint directly into ChatGPT.",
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
      {/* ── Primary Non-Technical Button: Use with ChatGPT ── */}
      <button
        type="button"
        onClick={() => setShowChatGptModal(true)}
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
        <Sparkle size={16} weight="fill" /> Use with your AI
      </button>

      <button type="button" onClick={readSpecification} className="btn btn--secondary">
        Read blueprint
      </button>

      <button
        type="button"
        onClick={activateSkill}
        disabled={activating || (!canActivate && !loginRequired)}
        className="btn btn--secondary"
        aria-busy={activating}
      >
        {activating ? (
          <>
            <SpinnerGap size={16} className="animate-spin" /> Activating…
          </>
        ) : (
          <>
            <Lightning size={16} weight="fill" /> {loginRequired ? "Sign in to activate" : "Activate online"}
          </>
        )}
      </button>

      <button
        type="button"
        onClick={copyMcpCall}
        className="btn btn--ghost"
        style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}
        title="Developer: copy the MCP tool call"
      >
        {copiedMcp ? <CheckCircle size={14} weight="fill" /> : <Copy size={14} />}
        {copiedMcp ? "Copied" : "MCP Call"}
      </button>

      {/* Success Message */}
      {activationMessage && (
        <p
          role="status"
          style={{
            width: "100%",
            margin: "0.5rem 0 0",
            color: "#166534",
            backgroundColor: "rgba(34, 197, 94, 0.1)",
            padding: "8px 12px",
            borderRadius: "var(--radius-md)",
            fontSize: "0.875rem",
            textAlign: "left",
          }}
        >
          {activationMessage}
        </p>
      )}

      {/* Friendly Error / Recovery Card */}
      {friendlyError && (
        <div
          role="alert"
          style={{
            width: "100%",
            margin: "0.75rem 0 0",
            padding: "12px 16px",
            borderRadius: "var(--radius-md)",
            border: "1px solid color-mix(in srgb, #dc2626 25%, transparent)",
            backgroundColor: "color-mix(in srgb, #dc2626 6%, var(--surface-0))",
            textAlign: "left",
            fontSize: "0.875rem",
          }}
        >
          <div style={{ fontWeight: 650, color: "#dc2626", marginBottom: 4 }}>
            What happened: {friendlyError.what}
          </div>
          <div style={{ color: "var(--text-secondary)", marginBottom: 4 }}>
            <strong>Why:</strong> {friendlyError.why}
          </div>
          <div style={{ color: "var(--text-primary)", fontWeight: 500 }}>
            <strong>What to do next:</strong> {friendlyError.nextStep}
          </div>
        </div>
      )}

      {/* ── MODAL: Use with ChatGPT in 10 Seconds ── */}
      {showChatGptModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="chatgpt-modal-title"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0, 0, 0, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
            zIndex: 9999,
          }}
          onClick={() => setShowChatGptModal(false)}
        >
          <div
            style={{
              backgroundColor: "var(--surface-0)",
              border: "1px solid var(--border-default)",
              borderRadius: "var(--radius-lg)",
              maxWidth: "540px",
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "clamp(1.25rem, 4vw, 1.75rem)",
              boxShadow: "0 20px 40px -8px rgba(0, 0, 0, 0.3)",
              textAlign: "left",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Sparkle size={22} weight="duotone" style={{ color: "var(--accent)" }} />
                <h2 id="chatgpt-modal-title" style={{ fontSize: "1.25rem", margin: 0, color: "var(--text-primary)" }}>
                  Use with your AI in 3 Steps
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowChatGptModal(false)}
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
              This equips your AI (ChatGPT, Claude, Cursor, or any assistant) with the exact guidelines, checks, and expertise of a senior{" "}
              <strong>{readableName}</strong>.
            </p>

            {/* Step 1 */}
            <div style={{ marginBottom: "1rem", padding: "12px", background: "var(--surface-1)", borderRadius: "var(--radius-md)" }}>
              <div style={{ fontWeight: 650, fontSize: "0.875rem", marginBottom: "0.5rem", color: "var(--text-primary)" }}>
                Step 1: Copy the Expert Instructions
              </div>
              <button
                type="button"
                onClick={copyForChatGPT}
                className="btn btn--primary"
                style={{ width: "100%", justifyContent: "center" }}
              >
                {copiedChatGptPrompt ? (
                  <>
                    <CheckCircle size={18} weight="fill" /> Copied to Clipboard!
                  </>
                ) : (
                  <>
                    <Copy size={18} /> Click to Copy Instructions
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
                  style={{ flex: 1, justifyContent: "center", textDecoration: "none", minWidth: "140px" }}
                >
                  Open ChatGPT <ArrowSquareOut size={16} />
                </a>
                <a
                  href="https://claude.ai"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--secondary"
                  style={{ flex: 1, justifyContent: "center", textDecoration: "none", minWidth: "140px" }}
                >
                  Open Claude <ArrowSquareOut size={16} />
                </a>
              </div>
            </div>

            {/* Step 3 */}
            <div style={{ marginBottom: "1.25rem", padding: "12px", background: "var(--surface-1)", borderRadius: "var(--radius-md)" }}>
              <div style={{ fontWeight: 650, fontSize: "0.875rem", marginBottom: "0.25rem", color: "var(--text-primary)" }}>
                Step 3: Paste and ask your task
              </div>
              <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                Paste the copied instructions into your chat, then type your work question!
              </p>
            </div>

            {/* Help / Explanation */}
            <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.8rem", color: "var(--text-tertiary)" }}>
                <Question size={14} />
                <span>
                  <strong>Need help?</strong> If ChatGPT ever gives an answer that is too brief, reply:{" "}
                  <em>&ldquo;Expand on this using your specialist rules.&rdquo;</em>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

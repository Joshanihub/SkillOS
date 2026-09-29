"use client";

import { useState } from "react";
import { CheckCircle, Copy, Lightning, SpinnerGap } from "@phosphor-icons/react";

interface SkillActionsProps {
  skillName: string;
  canActivate: boolean;
  loginRequired: boolean;
}

interface McpToolResponse {
  result?: { content?: Array<{ text?: string }>; isError?: boolean };
}

/**
 * Provides immediate, in-page access to a registry skill.
 *
 * Failure modes are intentional: unauthenticated callers are sent to login,
 * unavailable skills cannot be activated, and API errors are surfaced without
 * pretending that a prompt was loaded or that quota was consumed.
 */
export function SkillActions({ skillName, canActivate, loginRequired }: SkillActionsProps) {
  const [activating, setActivating] = useState(false);
  const [activationMessage, setActivationMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function readSpecification(): void {
    document.getElementById("skill-specification")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function activateSkill(): Promise<void> {
    if (loginRequired) {
      window.location.assign(`/login?from=${encodeURIComponent(`/skills/${skillName.replace(/_/g, "-")}`)}`);
      return;
    }
    if (!canActivate) {
      setActivationMessage("This skill is not available for activation from the registry.");
      return;
    }

    setActivating(true);
    setActivationMessage(null);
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
      const payload = await response.json() as McpToolResponse;
      const toolText = payload.result?.content?.[0]?.text;
      if (!response.ok || payload.result?.isError) {
        setActivationMessage(toolText ?? "Skill activation was not completed. Your quota has not been changed.");
        return;
      }
      setActivationMessage("Skill activated. Its complete governance specification is available below and ready through your SkillOS Labs Inc MCP connection.");
    } catch {
      setActivationMessage("Skill activation could not reach SkillOS Labs Inc. Your quota has not been changed.");
    } finally {
      setActivating(false);
    }
  }

  async function copyMcpCall(): Promise<void> {
    await navigator.clipboard.writeText(`activate_skill({ skill_name: "${skillName}" })`);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2_000);
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: "0.5rem", width: "100%" }}>
      <button type="button" onClick={readSpecification} className="btn btn--secondary">
        Read skill
      </button>
      <button type="button" onClick={activateSkill} disabled={activating || (!canActivate && !loginRequired)} className="btn btn--primary" aria-busy={activating}>
        {activating ? <><SpinnerGap size={16} className="animate-spin" /> Activating…</> : <><Lightning size={16} weight="fill" /> {loginRequired ? "Sign in to activate" : "Activate skill"}</>}
      </button>
      <button type="button" onClick={copyMcpCall} className="btn btn--secondary" title="Copy the MCP call for your AI client">
        {copied ? <CheckCircle size={16} weight="fill" /> : <Copy size={16} />}
        {copied ? "Copied" : "Copy MCP call"}
      </button>
      {activationMessage && <p role="status" style={{ width: "100%", margin: 0, color: "var(--text-secondary)", fontSize: "0.875rem", textAlign: "right" }}>{activationMessage}</p>}
    </div>
  );
}

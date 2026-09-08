"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Terminal, X, Copy, Check, Sparkle, Desktop, ArrowSquareOut } from "@phosphor-icons/react";

interface ConnectMcpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type TabType = "claude" | "cursor" | "remote" | "cli";

export function ConnectMcpModal({ isOpen, onClose }: ConnectMcpModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>("claude");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const SNIPPETS: Record<TabType, { title: string; filename: string; code: string; notes: string }> = {
    claude: {
      title: "Claude Desktop Integration",
      filename: "claude_desktop_config.json",
      code: JSON.stringify(
        {
          mcpServers: {
            skillos: {
              command: "node",
              args: ["c:/Dev/SkillOS/runtime/dist/index.js"],
            },
          },
        },
        null,
        2
      ),
      notes: "Add this configuration to your Claude Desktop config file to expose all 28 SkillOS tools directly inside Claude.",
    },
    cursor: {
      title: "Cursor IDE Integration",
      filename: ".cursor/mcp.json",
      code: JSON.stringify(
        {
          mcpServers: {
            skillos: {
              command: "node",
              args: ["${workspaceFolder}/runtime/dist/index.js"],
            },
          },
        },
        null,
        2
      ),
      notes: "Place this in your workspace's .cursor/mcp.json file. Cursor's agent will dynamically call SkillOS skills during development.",
    },
    remote: {
      title: "Remote MCP Server (HTTP / SSE)",
      filename: "Environment Config",
      code: JSON.stringify(
        {
          mcpServers: {
            "skillos-remote": {
              url: "http://localhost:8080/sse",
              headers: {
                Authorization: "Bearer ${MCP_AUTH_TOKEN}",
              },
            },
          },
        },
        null,
        2
      ),
      notes: "Run 'npm run http' inside the runtime/ directory to serve SkillOS skills over Server-Sent Events (SSE).",
    },
    cli: {
      title: "SkillOS Command Line Interface",
      filename: "Terminal",
      code: `# Run any skill directly from your shell:
npx @skillos/cli run fact-checker "Verify Article 83 regulatory thresholds"

# Start the MCP local server:
cd runtime && npm run dev

# Audit registry skills:
npm run sync:registry`,
      notes: "The SkillOS CLI allows developers and automated CI pipelines to execute skills without a browser.",
    },
  };

  const current = SNIPPETS[activeTab];

  function copyCode() {
    navigator.clipboard.writeText(current.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Connect SkillOS to IDE"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: "var(--z-modal, 1000)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "var(--space-4)",
        background: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(6px)",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 680,
          background: "var(--bg-surface, #121214)",
          border: "1px solid var(--border-default, rgba(255,255,255,0.12))",
          borderRadius: "var(--radius-2xl, 16px)",
          boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "var(--space-5) var(--space-6)",
            borderBottom: "1px solid var(--border-subtle, rgba(255,255,255,0.08))",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: "var(--radius-md, 8px)",
                background: "var(--accent-muted, rgba(232,96,31,0.12))",
                color: "var(--accent, #e8601f)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Terminal size={20} weight="bold" />
            </div>
            <div>
              <h2 style={{ fontSize: "var(--text-lg, 1.125rem)", fontWeight: 700, margin: 0, color: "var(--text-primary, #fff)" }}>
                Connect SkillOS to your IDE
              </h2>
              <p style={{ fontSize: "var(--text-xs, 0.75rem)", color: "var(--text-secondary, #a1a1aa)", margin: 0 }}>
                Instant Model Context Protocol (MCP) plug-and-play integration
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            style={{
              background: "transparent",
              border: "none",
              color: "var(--text-tertiary, #71717a)",
              cursor: "pointer",
              padding: 6,
              borderRadius: "var(--radius-sm, 4px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: "flex",
            gap: "var(--space-1)",
            padding: "var(--space-3) var(--space-6) 0",
            borderBottom: "1px solid var(--border-subtle, rgba(255,255,255,0.08))",
            background: "var(--surface-1, #0a0a0c)",
          }}
        >
          {[
            { id: "claude", label: "Claude Desktop", icon: <Desktop size={14} /> },
            { id: "cursor", label: "Cursor IDE", icon: <Sparkle size={14} /> },
            { id: "remote", label: "Remote SSE", icon: <Terminal size={14} /> },
            { id: "cli", label: "CLI Direct", icon: <Terminal size={14} /> },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id as TabType);
                setCopied(false);
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                fontSize: "var(--text-xs, 0.75rem)",
                fontWeight: 600,
                border: "none",
                borderBottom: `2px solid ${activeTab === tab.id ? "var(--accent, #e8601f)" : "transparent"}`,
                background: "transparent",
                color: activeTab === tab.id ? "var(--text-primary, #fff)" : "var(--text-tertiary, #71717a)",
                cursor: "pointer",
              }}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div style={{ padding: "var(--space-6)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-2)" }}>
            <span style={{ fontSize: "var(--text-xs, 0.75rem)", fontWeight: 700, color: "var(--text-tertiary, #71717a)", textTransform: "uppercase" }}>
              Target: {current.filename}
            </span>
            <button
              onClick={copyCode}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                background: copied ? "rgba(34,197,94,0.15)" : "var(--surface-2, rgba(255,255,255,0.06))",
                color: copied ? "#22c55e" : "var(--text-primary, #fff)",
                border: "1px solid var(--border-default, rgba(255,255,255,0.1))",
                borderRadius: "var(--radius-md, 6px)",
                padding: "4px 10px",
                fontSize: "var(--text-xs, 0.75rem)",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 150ms",
              }}
            >
              {copied ? <Check size={14} weight="bold" /> : <Copy size={14} />}
              {copied ? "Copied to clipboard!" : "Copy config"}
            </button>
          </div>

          <pre
            style={{
              margin: 0,
              padding: "var(--space-4)",
              background: "var(--surface-1, #0a0a0c)",
              border: "1px solid var(--border-default, rgba(255,255,255,0.1))",
              borderRadius: "var(--radius-lg, 10px)",
              fontSize: "var(--text-xs, 0.75rem)",
              fontFamily: "monospace",
              color: "var(--text-primary, #e4e4e7)",
              lineHeight: 1.6,
              overflowX: "auto",
              maxHeight: 220,
            }}
          >
            <code>{current.code}</code>
          </pre>

          <p style={{ marginTop: "var(--space-4)", fontSize: "var(--text-xs, 0.75rem)", color: "var(--text-secondary, #a1a1aa)", lineHeight: 1.6 }}>
            {current.notes}
          </p>

          <div
            style={{
              marginTop: "var(--space-5)",
              padding: "var(--space-3) var(--space-4)",
              background: "rgba(232,96,31,0.06)",
              border: "1px solid var(--accent-border, rgba(232,96,31,0.25))",
              borderRadius: "var(--radius-md, 8px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "var(--space-2)",
            }}
          >
            <span style={{ fontSize: "var(--text-xs, 0.75rem)", color: "var(--text-secondary, #a1a1aa)" }}>
              <strong>28 Standard Skills</strong> verified and ready for activation.
            </span>
            <Link
              href="/skills"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                color: "var(--accent, #e8601f)",
                fontSize: "var(--text-xs, 0.75rem)",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Explore Registry <ArrowSquareOut size={12} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

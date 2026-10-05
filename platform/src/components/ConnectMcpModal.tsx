"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Terminal,
  X,
  Copy,
  Check,
  Sparkle,
  Desktop,
  ArrowSquareOut,
  Lightning,
  DownloadSimple,
  Code,
} from "@phosphor-icons/react";

interface ConnectMcpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type TabType = "auto" | "antigravity" | "claude" | "cursor" | "windsurf" | "zed" | "vscode" | "remote";

export function ConnectMcpModal({ isOpen, onClose }: ConnectMcpModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>("auto");
  const [copied, setCopied] = useState(false);
  const [copiedCommand, setCopiedCommand] = useState(false);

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

  const SNIPPETS: Record<
    "antigravity" | "claude" | "cursor" | "windsurf" | "zed" | "vscode" | "remote",
    { title: string; filename: string; code: string; notes: string }
  > = {
    antigravity: {
      title: "Google DeepMind Antigravity / Gemini CLI",
      filename: "mcp_config.json",
      code: JSON.stringify(
        {
          mcpServers: {
            skillos: {
              command: "npx",
              args: ["-y", "skillos-cli@latest", "serve"],
            },
          },
        },
        null,
        2
      ),
      notes: "Place in ~/.gemini/antigravity-ide/mcp_config.json or configure via agy mcp add skillos.",
    },
    claude: {
      title: "Claude Desktop Integration",
      filename: "claude_desktop_config.json",
      code: JSON.stringify(
        {
          mcpServers: {
            skillos: {
              command: "npx",
              args: ["-y", "skillos-cli@latest", "serve"],
            },
            filesystem: {
              command: "npx",
              args: ["-y", "@modelcontextprotocol/server-filesystem", "${workspaceFolder}"],
            },
            memory: {
              command: "npx",
              args: ["-y", "@modelcontextprotocol/server-memory"],
            },
          },
        },
        null,
        2
      ),
      notes: "Place this in %APPDATA%\\Claude\\claude_desktop_config.json (Windows) or ~/Library/Application Support/Claude/claude_desktop_config.json (macOS).",
    },
    cursor: {
      title: "Cursor IDE Integration",
      filename: ".cursor/mcp.json",
      code: JSON.stringify(
        {
          mcpServers: {
            skillos: {
              command: "npx",
              args: ["-y", "skillos-cli@latest", "serve"],
            },
          },
        },
        null,
        2
      ),
      notes: "Place in ~/.cursor/mcp.json (global) or <project>/.cursor/mcp.json (workspace).",
    },
    windsurf: {
      title: "Windsurf (Codeium) Integration",
      filename: "mcp_config.json",
      code: JSON.stringify(
        {
          mcpServers: {
            skillos: {
              command: "npx",
              args: ["-y", "skillos-cli@latest", "serve"],
            },
          },
        },
        null,
        2
      ),
      notes: "Place in ~/.codeium/windsurf/mcp_config.json (macOS/Linux) or %APPDATA%\\Codeium\\windsurf\\mcp_config.json (Windows).",
    },
    zed: {
      title: "Zed Editor Integration",
      filename: "settings.json",
      code: JSON.stringify(
        {
          context_servers: {
            skillos: {
              command: {
                path: "npx",
                args: ["-y", "skillos-cli@latest", "serve"],
              },
            },
          },
        },
        null,
        2
      ),
      notes: "Add this context_servers block to your Zed settings.json (~/.config/zed/settings.json or %APPDATA%\\Zed\\settings.json).",
    },
    vscode: {
      title: "VS Code / Cline / Continue / Roo Integration",
      filename: ".vscode/mcp.json",
      code: JSON.stringify(
        {
          mcpServers: {
            skillos: {
              command: "npx",
              args: ["-y", "skillos-cli@latest", "serve"],
            },
          },
        },
        null,
        2
      ),
      notes: "Place in .vscode/mcp.json or import into Cline / Continue / Roo Code settings.",
    },
    remote: {
      title: "Remote MCP Server (Claude Remote / HTTP / OAuth 2.0)",
      filename: "Remote Connector URL",
      code: "https://founderskillos.xyz/api/mcp",
      notes: "In Claude (Add Custom Connector) or remote MCP clients, use this URL. Supports zero-config OAuth 2.0 with Claude published identity (CIMD), Sign in now, or Bearer API keys.",
    },
  };

  function copyCode(text: string) {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function copyInstallCommand() {
    navigator.clipboard.writeText("npx skillos-cli@latest install --with-connectors");
    setCopiedCommand(true);
    setTimeout(() => setCopiedCommand(false), 2000);
  }

  function downloadConfigFile(client: "claude" | "cursor" | "antigravity") {
    window.location.href = `/api/mcp/config?client=${client}&download=true`;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Connect SkillOS Labs Inc to IDE"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: "var(--z-modal, 1000)",
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        padding: 0,
        background: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(6px)",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <style>{`
        @media (min-width: 600px) {
          .connect-mcp-outer { align-items: center !important; padding: var(--space-4) !important; }
          .connect-mcp-modal { border-radius: var(--radius-2xl, 16px) !important; max-height: 92vh !important; }
        }
        @media (max-width: 599px) {
          .connect-mcp-modal { border-radius: 20px 20px 0 0 !important; max-height: 92dvh !important; }
        }
        .connect-mcp-cmd { word-break: break-all; overflow-wrap: anywhere; }
      `}</style>
      <div
        className="connect-mcp-modal"
        data-lenis-prevent="true"
        style={{
          width: "100%",
          maxWidth: 680,
          background: "var(--bg-surface, #121214)",
          border: "1px solid var(--border-default, rgba(255,255,255,0.12))",
          borderRadius: "20px 20px 0 0",
          boxShadow: "0 -8px 40px rgba(0,0,0,0.5)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          maxHeight: "92dvh",
        }}
      >
        {/* Drag handle for mobile bottom sheet feel */}
        <div style={{ display: "flex", justifyContent: "center", paddingTop: 10, paddingBottom: 4 }}>
          <div style={{ width: 40, height: 4, borderRadius: 9999, background: "rgba(255,255,255,0.2)" }} />
        </div>

        {/* Header */}
        <div
          style={{
            padding: "var(--space-4) var(--space-5)",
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
              <h2 style={{ fontSize: "clamp(0.9rem, 3vw, 1.125rem)", fontWeight: 700, margin: 0, color: "var(--text-primary, #fff)" }}>
                Connect SkillOS to your Agent
              </h2>
              <p style={{ fontSize: "var(--text-xs, 0.75rem)", color: "var(--text-secondary, #a1a1aa)", margin: 0 }}>
                MCP plug-and-play for 14+ AI tools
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
          data-lenis-prevent="true"
          style={{
            display: "flex",
            gap: "var(--space-1)",
            padding: "var(--space-3) var(--space-6) 0",
            borderBottom: "1px solid var(--border-subtle, rgba(255,255,255,0.08))",
            background: "var(--surface-1, #0a0a0c)",
            overflowX: "auto",
            overscrollBehavior: "contain",
          }}
        >
          {[
            { id: "auto", label: "Auto Install", icon: <Lightning size={14} weight="fill" /> },
            { id: "antigravity", label: "Antigravity", icon: <Terminal size={14} /> },
            { id: "claude", label: "Claude Desktop", icon: <Desktop size={14} /> },
            { id: "cursor", label: "Cursor IDE", icon: <Sparkle size={14} /> },
            { id: "windsurf", label: "Windsurf", icon: <Sparkle size={14} /> },
            { id: "zed", label: "Zed Editor", icon: <Code size={14} /> },
            { id: "vscode", label: "VS Code / Cline", icon: <Code size={14} /> },
            { id: "remote", label: "Remote Connector", icon: <Terminal size={14} /> },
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
                whiteSpace: "nowrap",
              }}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div
          data-lenis-prevent="true"
          style={{
            padding: "var(--space-4) var(--space-5)",
            flex: 1,
            overflowY: "auto",
            overscrollBehavior: "contain",
            WebkitOverflowScrolling: "touch",
          }}
        >
          {activeTab === "auto" ? (
            <div>
              <div
                style={{
                  background: "linear-gradient(135deg, rgba(232,96,31,0.1) 0%, rgba(232,96,31,0.02) 100%)",
                  border: "1.5px solid var(--accent-border, rgba(232,96,31,0.3))",
                  borderRadius: "var(--radius-xl, 12px)",
                  padding: "var(--space-5)",
                  marginBottom: "var(--space-5)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--space-2)", marginBottom: "var(--space-3)" }}>
                  <span style={{ fontSize: "var(--text-xs, 0.75rem)", fontWeight: 700, color: "var(--accent, #e8601f)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Automated Zero-Configuration Installer
                  </span>
                  <span style={{ fontSize: "var(--text-xs, 0.75rem)", background: "rgba(34,197,94,0.15)", color: "#22c55e", padding: "2px 8px", borderRadius: "999px", fontWeight: 600 }}>
                    Recommended
                  </span>
                </div>
                <p style={{ fontSize: "var(--text-sm, 0.875rem)", color: "var(--text-primary, #fff)", lineHeight: 1.6, margin: 0 }}>
                  Run this single command in your terminal. It auto-detects Claude Desktop, Antigravity / Gemini CLI, Cursor, Windsurf, Zed, and 7 more tools, creates safe backups, and merges SkillOS Labs Inc tools with zero manual JSON editing.
                </p>

                <div
                  style={{
                    marginTop: "var(--space-4)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "var(--space-2)",
                    background: "#000",
                    border: "1px solid var(--border-default, rgba(255,255,255,0.1))",
                    borderRadius: "var(--radius-md, 8px)",
                    padding: "var(--space-3) var(--space-4)",
                  }}
                >
                  <code className="connect-mcp-cmd" style={{ fontSize: "clamp(0.7rem, 2.5vw, 0.875rem)", color: "var(--accent, #e8601f)", fontWeight: 600, fontFamily: "monospace", wordBreak: "break-all" }}>
                    npx skillos-cli@latest install --with-connectors
                  </code>
                  <button
                    type="button"
                    onClick={copyInstallCommand}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      background: copiedCommand ? "#22c55e" : "var(--accent, #e8601f)",
                      color: "#fff",
                      border: "none",
                      borderRadius: "var(--radius-sm, 6px)",
                      padding: "8px 14px",
                      fontSize: "var(--text-xs, 0.75rem)",
                      fontWeight: 700,
                      cursor: "pointer",
                      transition: "all 150ms",
                      width: "100%",
                    }}
                  >
                    {copiedCommand ? <Check size={14} weight="bold" /> : <Copy size={14} />}
                    {copiedCommand ? "Copied!" : "Copy Command"}
                  </button>
                </div>
              </div>

              {/* Download Options */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "var(--space-4)",
                  background: "var(--surface-1, #0a0a0c)",
                  border: "1px solid var(--border-subtle, rgba(255,255,255,0.08))",
                  borderRadius: "var(--radius-lg, 10px)",
                  marginBottom: "var(--space-4)",
                  flexWrap: "wrap",
                  gap: "var(--space-3)",
                }}
              >
                <div>
                  <h4 style={{ margin: 0, fontSize: "var(--text-sm, 0.875rem)", fontWeight: 600, color: "var(--text-primary, #fff)" }}>
                    1-Click Config Downloads
                  </h4>
                  <p style={{ margin: 0, fontSize: "var(--text-xs, 0.75rem)", color: "var(--text-secondary, #a1a1aa)" }}>
                    Download dynamic configs pre-configured with your active connectors.
                  </p>
                </div>
                <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => downloadConfigFile("antigravity")}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      background: "var(--surface-2, rgba(255,255,255,0.08))",
                      color: "var(--text-primary, #fff)",
                      border: "1px solid var(--border-default, rgba(255,255,255,0.12))",
                      borderRadius: "var(--radius-md, 6px)",
                      padding: "6px 12px",
                      fontSize: "var(--text-xs, 0.75rem)",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <DownloadSimple size={14} />
                    Antigravity JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadConfigFile("claude")}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      background: "var(--surface-2, rgba(255,255,255,0.08))",
                      color: "var(--text-primary, #fff)",
                      border: "1px solid var(--border-default, rgba(255,255,255,0.12))",
                      borderRadius: "var(--radius-md, 6px)",
                      padding: "6px 12px",
                      fontSize: "var(--text-xs, 0.75rem)",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <DownloadSimple size={14} />
                    Claude JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadConfigFile("cursor")}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      background: "var(--surface-2, rgba(255,255,255,0.08))",
                      color: "var(--text-primary, #fff)",
                      border: "1px solid var(--border-default, rgba(255,255,255,0.12))",
                      borderRadius: "var(--radius-md, 6px)",
                      padding: "6px 12px",
                      fontSize: "var(--text-xs, 0.75rem)",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <DownloadSimple size={14} />
                    Cursor JSON
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div>
              {/* Manual JSON Config */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-2)" }}>
                <span style={{ fontSize: "var(--text-xs, 0.75rem)", fontWeight: 700, color: "var(--text-tertiary, #71717a)", textTransform: "uppercase" }}>
                  Target: {SNIPPETS[activeTab].filename}
                </span>
                <button
                  onClick={() => copyCode(SNIPPETS[activeTab].code)}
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
                  {copied ? "Copied!" : "Copy config"}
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
                  maxHeight: 200,
                }}
              >
                <code>{SNIPPETS[activeTab].code}</code>
              </pre>

              <p style={{ marginTop: "var(--space-3)", fontSize: "var(--text-xs, 0.75rem)", color: "var(--text-secondary, #a1a1aa)", lineHeight: 1.6 }}>
                {SNIPPETS[activeTab].notes}
              </p>
            </div>
          )}

          {/* Footer status */}
          <div
            style={{
              marginTop: "var(--space-4)",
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
              <strong>50 Standard Skills + Automated Connectors</strong> verified and ready.
            </span>
            <Link
              href="/skills"
              onClick={onClose}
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

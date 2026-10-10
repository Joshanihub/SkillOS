"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Desktop,
  Terminal,
  Copy,
  Check,
  Code,
  Sparkle,
  ArrowSquareOut,
  Lightning,
  ShieldCheck,
} from "@phosphor-icons/react";
import styles from "./ConnectIde.module.css";

type IdeTab = "claude" | "cursor" | "antigravity" | "windsurf" | "zed" | "vscode" | "remote";

const IDE_CONFIGS: Record<
  IdeTab,
  {
    name: string;
    filename: string;
    paths: { mac: string; win: string; linux: string };
    config: object;
    instructions: string[];
  }
> = {
  claude: {
    name: "Claude Desktop (Remote Connector)",
    filename: "Add via Settings UI",
    paths: {
      mac: "Settings → Connectors → Add Custom Connector",
      win: "Settings → Connectors → Add Custom Connector",
      linux: "Settings → Connectors → Add Custom Connector",
    },
    config: {
      url: "https://founderskillos.xyz/api/mcp",
      authentication: "Sign in when needed",
      provider: "SkillOS Labs Inc",
    },
    instructions: [
      "Open Claude Desktop → Settings → Connectors",
      "Click 'Add Custom Connector'",
      "Enter URL: https://founderskillos.xyz/api/mcp",
      "Set authentication to 'Sign in when needed' or configure OAuth",
      "Claude Desktop will handle authentication automatically",
    ],
  },
  cursor: {
    name: "Cursor",
    filename: ".cursor/mcp.json",
    paths: {
      mac: "~/.cursor/mcp.json (or project root .cursor/mcp.json)",
      win: "%USERPROFILE%\\.cursor\\mcp.json",
      linux: "~/.cursor/mcp.json",
    },
    config: {
      mcpServers: {
        skillos: {
          url: "https://founderskillos.xyz/api/mcp",
          headers: {
            Authorization: "Bearer ${env:SKILLOS_API_KEY}",
          },
        },
      },
    },
    instructions: [
      "Set environment variable: SKILLOS_API_KEY=your_api_key_here",
      "Open Cursor Settings > Features > MCP or edit .cursor/mcp.json",
      "Add the skillos server configuration as shown above",
      "Restart Cursor - the MCP connection will authenticate automatically",
      "Note: Cursor uses ${env:VAR_NAME} syntax for environment variables",
    ],
  },
  antigravity: {
    name: "Google Antigravity / Gemini CLI",
    filename: "mcp_config.json",
    paths: {
      mac: "~/.gemini/antigravity-ide/mcp_config.json",
      win: "%USERPROFILE%\\.gemini\\antigravity-ide\\mcp_config.json",
      linux: "~/.gemini/antigravity-ide/mcp_config.json",
    },
    config: {
      mcpServers: {
        skillos: {
          url: "https://founderskillos.xyz/api/mcp",
          headers: {
            Authorization: "Bearer ${env:SKILLOS_API_KEY}",
          },
        },
      },
    },
    instructions: [
      "Set environment variable: SKILLOS_API_KEY=your_api_key_here",
      "Locate your Antigravity configuration directory",
      "Add 'skillos' under the 'mcpServers' object in mcp_config.json",
      "Restart Antigravity - SkillOS tools will be available in agentic loops",
      "Note: Antigravity uses ${env:VAR_NAME} syntax for environment variables",
    ],
  },
  windsurf: {
    name: "Windsurf / Devin Desktop",
    filename: "mcp_config.json",
    paths: {
      mac: "~/.codeium/windsurf/mcp_config.json",
      win: "%USERPROFILE%\\.codeium\\windsurf\\mcp_config.json",
      linux: "~/.codeium/windsurf/mcp_config.json",
    },
    config: {
      mcpServers: {
        skillos: {
          serverUrl: "https://founderskillos.xyz/api/mcp",
          headers: {
            Authorization: "Bearer ${env:SKILLOS_API_KEY}",
          },
        },
      },
    },
    instructions: [
      "Set environment variable: SKILLOS_API_KEY=your_api_key_here",
      "Open Windsurf settings and locate mcp_config.json",
      "Add the skillos server configuration (Windsurf uses 'serverUrl' not 'url')",
      "Restart Windsurf to refresh the Cascade tool registry",
      "Note: Windsurf uses ${env:VAR_NAME} syntax for environment variables",
    ],
  },
  zed: {
    name: "Zed Editor",
    filename: "settings.json",
    paths: {
      mac: "~/.config/zed/settings.json",
      win: "%APPDATA%\\Zed\\settings.json",
      linux: "~/.config/zed/settings.json",
    },
    config: {
      context_servers: {
        skillos: {
          url: "https://founderskillos.xyz/api/mcp",
          headers: {
            Authorization: "Bearer ${env:SKILLOS_API_KEY}",
          },
        },
      },
    },
    instructions: [
      "Set environment variable: SKILLOS_API_KEY=your_api_key_here",
      "Open Zed Settings (Cmd/Ctrl + ,) to edit settings.json",
      "Add the 'context_servers' configuration as shown above",
      "Zed Assistant will authenticate and provide access to SkillOS tools",
      "Note: Zed uses ${env:VAR_NAME} syntax for environment variables",
    ],
  },
  vscode: {
    name: "VS Code",
    filename: ".vscode/mcp.json",
    paths: {
      mac: ".vscode/mcp.json (workspace) or user profile mcp.json",
      win: ".vscode\\mcp.json (workspace) or user profile mcp.json",
      linux: ".vscode/mcp.json (workspace) or user profile mcp.json",
    },
    config: {
      inputs: [
        {
          type: "promptString",
          id: "skillos-api-key",
          description: "SkillOS API Key",
          password: true,
        },
      ],
      servers: {
        skillos: {
          type: "http",
          url: "https://founderskillos.xyz/api/mcp",
          headers: {
            Authorization: "Bearer ${input:skillos-api-key}",
          },
        },
      },
    },
    instructions: [
      "Open Command Palette → MCP: Open User Configuration",
      "Add the servers configuration as shown above",
      "VS Code uses 'servers' not 'mcpServers' and includes an inputs section",
      "VS Code will securely prompt for your API key on first connection",
      "Alternatively, use ${env:SKILLOS_API_KEY} instead of ${input:skillos-api-key}",
    ],
  },
  remote: {
    name: "Remote HTTP (Any Client)",
    filename: "Generic MCP Config",
    paths: {
      mac: "https://founderskillos.xyz/api/mcp",
      win: "https://founderskillos.xyz/api/mcp",
      linux: "https://founderskillos.xyz/api/mcp",
    },
    config: {
      mcpServers: {
        skillos: {
          url: "https://founderskillos.xyz/api/mcp",
          headers: {
            Authorization: "Bearer YOUR_SKILLOS_API_KEY",
          },
        },
      },
    },
    instructions: [
      "Use this configuration for any MCP client that supports remote HTTP",
      "Replace YOUR_SKILLOS_API_KEY with your actual API key",
      "Or use environment variable syntax: ${env:SKILLOS_API_KEY}",
      "No local Node.js or NPX runtime required - connects directly to SkillOS cloud",
      "Full 45+ tools available via authenticated API",
    ],
  },
};

export function ConnectIdeClient() {
  const [activeTab, setActiveTab] = useState<IdeTab>("claude");
  const [copiedCli, setCopiedCli] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const current = IDE_CONFIGS[activeTab];
  const jsonCode = JSON.stringify(current.config, null, 2);

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText("npx -y skillos-cli@latest connect");
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 2000);
    } catch (e) {
      console.error(e);
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonCode);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className={styles.page}>
      {/* Hero */}
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.eyebrow}>
            <Desktop size={14} weight="fill" />
            Model Context Protocol (MCP) Integration
          </div>
          <h1 className={styles.title}>
            Connect SkillOS to your <em>IDE</em>.
          </h1>
          <p className={styles.subtitle}>
            Empower Claude Desktop, Cursor, Antigravity, Windsurf, and VS Code with 45+ deterministic
            skills, connectors, and agentic workflows.
          </p>
        </div>
      </section>

      {/* Main Content */}
      <main className="container">
        <div className={styles.content}>
          {/* Quick Install CLI Banner */}
          <div className={styles.quickInstallCard}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-3)", flexWrap: "wrap", gap: "var(--space-2)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                <Terminal size={20} color="var(--accent)" weight="bold" />
                <span style={{ fontWeight: 700, fontSize: "var(--text-base)", color: "var(--text-primary)" }}>
                  One-Line Automated Setup
                </span>
              </div>
              <span style={{ fontSize: "var(--text-xs)", color: "var(--accent)", fontWeight: 600 }}>
                Recommended for fast onboarding
              </span>
            </div>
            <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", margin: "0 0 var(--space-4) 0" }}>
              Run our interactive CLI wizard to detect installed IDEs and automatically inject the configuration.
            </p>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "var(--space-3)",
                background: "#0d0d0d",
                borderRadius: "var(--radius-md)",
                padding: "var(--space-3) var(--space-4)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <code style={{ fontFamily: "var(--font-mono)", fontSize: "clamp(0.75rem, 2.5vw, 0.875rem)", color: "#22c55e", wordBreak: "break-all", overflowWrap: "anywhere" }}>
                npx -y skillos-cli@latest connect
              </code>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={handleCopyCli}
                style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%" }}
              >
                {copiedCli ? <Check size={16} color="#22c55e" /> : <Copy size={16} />}
                {copiedCli ? "Copied!" : "Copy Command"}
              </button>
            </div>
          </div>

          {/* Manual Configuration Tabs */}
          <div className={styles.configCard}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-4)", flexWrap: "wrap", gap: "var(--space-2)" }}>
              <div>
                <h2 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(1.25rem, 4vw, 1.5rem)", color: "var(--text-primary)", margin: 0 }}>
                  Manual Configuration
                </h2>
                <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", margin: "4px 0 0 0" }}>
                  Select your editor to view configuration paths and JSON snippets.
                </p>
              </div>

              <Link
                href="/dashboard/api-keys"
                className="btn btn--secondary btn--sm"
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <Lightning size={16} color="var(--accent)" />
                Get API Key
              </Link>
            </div>

            {/* Tabs */}
            <div className={styles.tabsBar} data-lenis-prevent="true">
              {(Object.keys(IDE_CONFIGS) as IdeTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`${styles.tabBtn} ${activeTab === tab ? styles.tabBtnActive : ""}`}
                  onClick={() => setActiveTab(tab)}
                >
                  {IDE_CONFIGS[tab].name}
                </button>
              ))}
            </div>

            {/* Code Snippet Box */}
            <div>
              <div className={styles.codeBlockHeader}>
                <span>{current.filename}</span>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--text-secondary)",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: "var(--text-xs)",
                  }}
                >
                  {copiedJson ? <Check size={14} color="#22c55e" /> : <Copy size={14} />}
                  {copiedJson ? "Copied" : "Copy JSON"}
                </button>
              </div>
              <pre className={styles.codeBlock} data-lenis-prevent="true">
                <code>{jsonCode}</code>
              </pre>
            </div>

            {/* Setup Instructions */}
            <div style={{ marginBottom: "var(--space-6)" }}>
              <h3 style={{ fontSize: "var(--text-base)", fontWeight: 600, color: "var(--text-primary)", marginBottom: "var(--space-3)" }}>
                Setup Steps for {current.name}
              </h3>
              <ol style={{ paddingLeft: "var(--space-5)", margin: 0, display: "flex", flexDirection: "column", gap: "var(--space-2)", fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                {current.instructions.map((step, idx) => (
                  <li key={idx} style={{ lineHeight: 1.6 }}>
                    {step}
                  </li>
                ))}
              </ol>
            </div>

            {/* Config File Paths */}
            <div className={styles.notesCard}>
              <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 4 }}>
                Default Configuration Paths:
              </div>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", display: "flex", flexDirection: "column", gap: 4, wordBreak: "break-all" }}>
                <div><strong>macOS:</strong> {current.paths.mac}</div>
                <div><strong>Windows:</strong> {current.paths.win}</div>
                <div><strong>Linux:</strong> {current.paths.linux}</div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

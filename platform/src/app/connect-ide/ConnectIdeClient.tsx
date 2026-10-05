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
    name: "Claude Desktop",
    filename: "claude_desktop_config.json",
    paths: {
      mac: "~/Library/Application Support/Claude/claude_desktop_config.json",
      win: "%APPDATA%\\Claude\\claude_desktop_config.json",
      linux: "~/.config/Claude/claude_desktop_config.json",
    },
    config: {
      mcpServers: {
        skillos: {
          command: "npx",
          args: ["-y", "skillos-cli@latest", "serve"],
          env: {
            SKILLOS_API_KEY: "YOUR_SKILLOS_API_KEY",
          },
        },
      },
    },
    instructions: [
      "Open Claude Desktop settings and click 'Developer' or open the config file location.",
      "Paste the configuration JSON inside the existing mcpServers block.",
      "Replace YOUR_SKILLOS_API_KEY with your key from the SkillOS Dashboard.",
      "Restart Claude Desktop. The hammer/tool icon in the chat prompt will show SkillOS tools.",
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
          command: "npx",
          args: ["-y", "skillos-cli@latest", "serve"],
          env: {
            SKILLOS_API_KEY: "YOUR_SKILLOS_API_KEY",
          },
        },
      },
    },
    instructions: [
      "Open Cursor Settings > Features > MCP.",
      "Click 'Add New MCP Server' or edit the .cursor/mcp.json file.",
      "Set name to 'skillos', type to 'command', and enter 'npx -y skillos-cli@latest serve'.",
      "Cursor will detect all active tools and verify the handshake automatically.",
    ],
  },
  antigravity: {
    name: "Google DeepMind Antigravity / Gemini CLI",
    filename: "mcp_config.json",
    paths: {
      mac: "~/.gemini/antigravity-ide/mcp_config.json",
      win: "%USERPROFILE%\\.gemini\\antigravity-ide\\mcp_config.json",
      linux: "~/.gemini/antigravity-ide/mcp_config.json",
    },
    config: {
      mcpServers: {
        skillos: {
          command: "npx",
          args: ["-y", "skillos-cli@latest", "serve"],
        },
      },
    },
    instructions: [
      "Locate your Antigravity configuration directory.",
      "Add 'skillos' under the 'mcpServers' object in mcp_config.json.",
      "SkillOS skills and connectors will be automatically accessible during agentic loops.",
    ],
  },
  windsurf: {
    name: "Windsurf",
    filename: "~/.codeium/windsurf/mcp_config.json",
    paths: {
      mac: "~/.codeium/windsurf/mcp_config.json",
      win: "%USERPROFILE%\\.codeium\\windsurf\\mcp_config.json",
      linux: "~/.codeium/windsurf/mcp_config.json",
    },
    config: {
      mcpServers: {
        skillos: {
          command: "npx",
          args: ["-y", "skillos-cli@latest", "serve"],
        },
      },
    },
    instructions: [
      "Open Windsurf Cascade settings > MCP Plugins.",
      "Paste the configuration into mcp_config.json.",
      "Restart Windsurf to refresh the Cascade tool registry.",
    ],
  },
  zed: {
    name: "Zed",
    filename: "settings.json",
    paths: {
      mac: "~/.config/zed/settings.json",
      win: "%APPDATA%\\Zed\\settings.json",
      linux: "~/.config/zed/settings.json",
    },
    config: {
      context_servers: {
        skillos: {
          command: {
            path: "npx",
            args: ["-y", "skillos-cli@latest", "serve"],
          },
        },
      },
    },
    instructions: [
      "Open Zed Settings (Cmd/Ctrl + ,) to edit settings.json.",
      "Add the 'context_servers' configuration as shown above.",
      "Zed Assistant will now provide access to SkillOS context.",
    ],
  },
  vscode: {
    name: "VS Code (Claude Dev / Roo Code)",
    filename: ".vscode/settings.json",
    paths: {
      mac: "~/Library/Application Support/Code/User/globalStorage/...",
      win: "%APPDATA%\\Code\\User\\...",
      linux: "~/.config/Code/User/...",
    },
    config: {
      mcpServers: {
        skillos: {
          command: "npx",
          args: ["-y", "skillos-cli@latest", "serve"],
        },
      },
    },
    instructions: [
      "Open your extension's MCP configuration tab (e.g. Roo Code / Cline settings).",
      "Add the 'skillos' server command.",
      "Verify connected status in the extension panel.",
    ],
  },
  remote: {
    name: "Remote SSE Server",
    filename: "HTTP SSE Endpoint",
    paths: {
      mac: "https://api.skillos.org/mcp/sse",
      win: "https://api.skillos.org/mcp/sse",
      linux: "https://api.skillos.org/mcp/sse",
    },
    config: {
      mcpServers: {
        skillos: {
          url: "https://api.skillos.org/mcp/sse",
          headers: {
            Authorization: "Bearer YOUR_SKILLOS_API_KEY",
          },
        },
      },
    },
    instructions: [
      "Use this configuration if your client supports remote HTTP Server-Sent Events (SSE).",
      "Include your SkillOS Bearer API Key in the Authorization header.",
      "No local Node.js or NPX runtime required.",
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

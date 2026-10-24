import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { Plugs, ArrowLeft, Warning } from "@phosphor-icons/react/dist/ssr";
import { McpToolInventory } from "./McpToolInventory";

export const metadata: Metadata = {
  title: "MCP Integration — SkillOS Labs Inc",
  description:
    "Model Context Protocol guide for the SkillOS Labs Inc cloud gateway and local runtime, including authentication setup and client configuration.",
};

const CLIENTS: Array<{ name: string; path: string; config: string }> = [
  {
    name: "Cursor",
    path: ".cursor/mcp.json (project) or ~/.cursor/mcp.json (global)",
    config: `{
  "mcpServers": {
    "skillos": {
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer \${env:SKILLOS_API_KEY}"
      }
    }
  }
}`,
  },
  {
    name: "Claude Code",
    path: ".mcp.json (project) or ~/.claude.json (user)",
    config: `{
  "mcpServers": {
    "skillos": {
      "type": "http",
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer \${SKILLOS_API_KEY}"
      }
    }
  }
}`,
  },
  {
    name: "VS Code",
    path: ".vscode/mcp.json or user profile mcp.json",
    config: `{
  "inputs": [
    {
      "type": "promptString",
      "id": "skillos-api-key",
      "description": "SkillOS API Key",
      "password": true
    }
  ],
  "servers": {
    "skillos": {
      "type": "http",
      "url": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer \${input:skillos-api-key}"
      }
    }
  }
}`,
  },
  {
    name: "Windsurf / Devin Desktop",
    path: "mcp_config.json",
    config: `{
  "mcpServers": {
    "skillos": {
      "serverUrl": "https://founderskillos.xyz/api/mcp",
      "headers": {
        "Authorization": "Bearer \${env:SKILLOS_API_KEY}"
      }
    }
  }
}`,
  },
  {
    name: "Claude Desktop (Remote Connector)",
    path: "Settings → Connectors → Add Custom Connector",
    config: `URL: https://founderskillos.xyz/api/mcp
Authentication: Sign in when needed
Provider: SkillOS Labs Inc`,
  },
];

export default function McpIntegrationPage() {
  return (
    <div className="page-body">
      <div className="container" style={{ paddingTop: "var(--space-6)" }}>
        <Link href="/docs" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", color: "var(--text-tertiary)", textDecoration: "none" }}>
          <ArrowLeft size={14} /> Documentation
        </Link>
      </div>

      <section style={{ padding: "var(--space-14) 0 var(--space-10)", borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="container">
          <div style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" as const, color: "var(--text-tertiary)", marginBottom: "var(--space-4)" }}>Integration</div>
          <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "clamp(2rem, 4.5vw, 3.25rem)", letterSpacing: "-0.02em", lineHeight: 1.1, color: "var(--text-primary)", marginBottom: "var(--space-4)" }}>
            <Plugs size={30} weight="duotone" style={{ color: "var(--accent)", marginRight: "var(--space-3)", verticalAlign: "middle" }} />
            MCP Integration
          </h1>
          <p style={{ fontSize: "var(--text-lg)", color: "var(--text-secondary)", lineHeight: 1.7, maxWidth: "54ch", marginBottom: "var(--space-6)" }}>
            SkillOS Labs Inc exposed 49 tools through the Model Context Protocol (MCP) at the production endpoint on October 22, 2026. AI clients like Cursor, Claude Desktop, and VS Code can access skills, workflows, agents, and connectors programmatically.
          </p>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-4)", padding: "var(--space-4) var(--space-5)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)", background: "var(--bg-surface)" }}>
            <a
              href="https://mcprush.com/to/skillos-mcp?ref=badge"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="View SkillOS MCP's mcprush listing and latest published assessment (opens in a new tab)"
              style={{ display: "inline-flex", borderRadius: "var(--radius-md)" }}
            >
              {/* Publisher-hosted SVG remains dynamic; dimensions reserve layout space. */}
              <Image
                src="https://mcprush.com/badge/skillos-mcp/card.svg"
                width="380"
                height="200"
                alt="SkillOS MCP assessment badge from mcprush"
                loading="lazy"
                decoding="async"
                unoptimized
                style={{ display: "block", width: "min(380px, 100%)", height: "auto" }}
              />
            </a>
            <p style={{ flex: "1 1 280px", maxWidth: "58ch", fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65, margin: 0 }}>
              SkillOS MCP is listed on mcprush. The badge reflects the publisher's reported grade; review the listing for its assessment scope and findings. It does not certify the entire SkillOS platform or guarantee that it has no vulnerabilities.
            </p>
          </div>

          {/* Authentication warning */}
          <div style={{ padding: "var(--space-5)", background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.25)", borderRadius: "var(--radius-lg)", marginTop: "var(--space-6)" }}>
            <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "flex-start" }}>
              <Warning size={20} weight="fill" style={{ color: "#F59E0B", flexShrink: 0, marginTop: 2 }} />
              <div>
                <h3 style={{ fontWeight: 700, fontSize: "var(--text-base)", color: "var(--text-primary)", marginBottom: "var(--space-2)" }}>
                  Common Issue: HTTP 403 Forbidden
                </h3>
                <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65, marginBottom: "var(--space-3)" }}>
                  The SkillOS MCP server requires API key authentication. Most default configurations don''t include the authorization header, causing 403 errors.
                </p>
                <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65 }}>
                  📖 <strong>Complete setup guide with troubleshooting:</strong>{" "}
                  <Link
                    href="https://github.com/Joshanihub/SkillOS/blob/main/MCP-SETUP.md"
                    target="_blank"
                    style={{ color: "var(--accent)", fontWeight: 600, textDecoration: "underline" }}
                  >
                    MCP-SETUP.md
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </div>
      </section >

      <section style={{ padding: "var(--space-14) 0 var(--space-24)" }}>
        <div className="container">

          {/* Quick Setup */}
          <div style={{ marginBottom: "var(--space-16)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-5)" }}>
              Quick Setup (3 Steps)
            </h2>
            <div style={{ display: "grid", gap: "var(--space-5)", marginBottom: "var(--space-6)" }}>
              <div style={{ padding: "var(--space-5)", background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)" }}>
                <div style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: "var(--accent)", marginBottom: "var(--space-2)" }}>STEP 1</div>
                <h3 style={{ fontWeight: 700, fontSize: "var(--text-base)", color: "var(--text-primary)", marginBottom: "var(--space-3)" }}>Get Your API Key</h3>
                <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65 }}>
                  Log in to <Link href="https://founderskillos.xyz" target="_blank" style={{ color: "var(--accent)", fontWeight: 600 }}>founderskillos.xyz</Link> → Settings → API Keys → Copy your key (format: <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>sk-os_...</code>)
                </p>
              </div>

              <div style={{ padding: "var(--space-5)", background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)" }}>
                <div style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: "var(--accent)", marginBottom: "var(--space-2)" }}>STEP 2</div>
                <h3 style={{ fontWeight: 700, fontSize: "var(--text-base)", color: "var(--text-primary)", marginBottom: "var(--space-3)" }}>Set Environment Variable</h3>
                <div style={{ background: "#0F1117", borderRadius: "var(--radius-md)", overflow: "hidden", border: "1px solid rgba(255,255,255,0.07)", marginTop: "var(--space-3)" }}>
                  <pre style={{ padding: "var(--space-4)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "#E2E8F0", lineHeight: 1.7, margin: 0, overflowX: "auto" }}>{`# Windows (PowerShell)
$env:SKILLOS_API_KEY = "sk-os_YOUR_KEY_HERE"

# macOS / Linux
export SKILLOS_API_KEY="sk-os_YOUR_KEY_HERE"`}</pre>
                </div>
              </div>

              <div style={{ padding: "var(--space-5)", background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)" }}>
                <div style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: "var(--accent)", marginBottom: "var(--space-2)" }}>STEP 3</div>
                <h3 style={{ fontWeight: 700, fontSize: "var(--text-base)", color: "var(--text-primary)", marginBottom: "var(--space-3)" }}>Configure Your MCP Client</h3>
                <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65, marginBottom: "var(--space-3)" }}>
                  Add the SkillOS server configuration to your AI client''s MCP config file (see examples below).
                </p>
                <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65 }}>
                  ⚠️ <strong>Important:</strong> Each client uses different variable syntax. See the{" "}
                  <Link href="https://github.com/Joshanihub/SkillOS/blob/main/MCP-SETUP.md" target="_blank" style={{ color: "var(--accent)", fontWeight: 600 }}>
                    complete setup guide
                  </Link>{" "}
                  for client-specific instructions.
                </p>
              </div>
            </div>
          </div>

          {/* Architecture */}
          <div style={{ marginBottom: "var(--space-16)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-5)" }}>Architecture</h2>
            <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: "var(--space-6)" }}>
              The SkillOS MCP server uses the Streamable HTTP transport at <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>/api/mcp</code> on the configured site origin.
              It supports the legacy <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>2025-03-26</code> handshake protocol and the modern stateless <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>2026-07-28</code> protocol. It advertises its current tools dynamically. The live tool list below shows what this deployment exposes; it does not imply that a provider, credential, entitlement, or external integration is configured.
            </p>
            <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: "var(--space-6)" }}>
              Skill activation and user-scoped tools require an authenticated <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>Authorization: Bearer sk-os_...</code> header. Discovery calls such as <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>tools/list</code> are public.
              MCP clients reference the API key using environment variable syntax (e.g., <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>\${`{env:SKILLOS_API_KEY}`}</code> in Cursor).
            </p>

            {/* Legacy handshake sequence */}
            <h3 style={{ fontSize: "var(--text-base)", fontWeight: 700, color: "var(--text-primary)", marginBottom: "var(--space-4)" }}>Legacy JSON-RPC 2.0 Handshake (2025-03-26)</h3>
            <div style={{ background: "#0F1117", borderRadius: "var(--radius-lg)", overflow: "hidden", border: "1px solid rgba(255,255,255,0.07)", marginBottom: "var(--space-6)" }}>
              <div style={{ display: "flex", gap: 6, padding: "10px 16px", background: "rgba(255,255,255,0.04)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FF5F57", display: "inline-block" }} />
                <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FFBD2E", display: "inline-block" }} />
                <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#28C840", display: "inline-block" }} />
                <span style={{ marginLeft: "auto", fontFamily: "var(--font-mono)", fontSize: 11, color: "rgba(255,255,255,0.3)" }}>Streamable HTTP</span>
              </div>
              <pre style={{ padding: "var(--space-5) var(--space-6)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "#E2E8F0", lineHeight: 1.7, margin: 0, overflowX: "auto" }}>{`→ Client sends:   POST /api/mcp (Authorization: Bearer sk-os_...)
                  Accept: application/json, text/event-stream
                  MCP-Protocol-Version: 2025-03-26
                  { "jsonrpc": "2.0", "method": "tools/list", "id": 1 }

← Server responds: Content-Type: application/json
                  { "jsonrpc": "2.0", "id": 1,
                    "result": { "tools": [/* current tool definitions */] } }

→ Client sends:   { "jsonrpc": "2.0", "method": "tools/call",
                     "params": { "name": "activate_skill", 
                                 "arguments": { "skill_name": "software_architect" } } }

← Server responds: Full SDS system prompt + metadata

Status codes:
  200 OK       - JSON-RPC response; inspect result.isError for tool failures
  4xx/5xx      - HTTP or protocol-level rejection`}
              </pre>
            </div>
            <h3 style={{ fontSize: "var(--text-base)", fontWeight: 700, color: "var(--text-primary)", marginBottom: "var(--space-4)" }}>Modern stateless requests (2026-07-28)</h3>
            <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: "var(--space-4)" }}>
              Modern clients use <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>server/discover</code> instead of the initialize handshake. The official client SDK handles protocol discovery and required routing headers. The same authenticated tool dispatcher and entitlement checks serve both protocol versions.
            </p>
            <div style={{ background: "#0F1117", borderRadius: "var(--radius-lg)", overflow: "hidden", border: "1px solid rgba(255,255,255,0.07)", marginBottom: "var(--space-6)" }}>
              <pre style={{ padding: "var(--space-5) var(--space-6)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "#E2E8F0", lineHeight: 1.7, margin: 0, overflowX: "auto" }}>{"→ Modern client sends: POST /api/mcp\n  MCP-Protocol-Version: 2026-07-28\n  Mcp-Method: server/discover\n  { \"jsonrpc\": \"2.0\", \"method\": \"server/discover\", \"id\": 1, \"params\": { \"_meta\": { \"io.modelcontextprotocol/protocolVersion\": \"2026-07-28\", \"io.modelcontextprotocol/clientInfo\": { \"name\": \"client\", \"version\": \"1.0\" }, \"io.modelcontextprotocol/clientCapabilities\": {} } } }\n\n→ Tool calls carry the same per-request _meta envelope plus matching\n  Mcp-Method: tools/call and Mcp-Name: <tool-name> headers.\n\n← Discovery, tools/list, and tools/call use stateless JSON-RPC exchanges.\n  Authentication and tool errors follow the same policies as the legacy path."}</pre>
            </div>
          </div>

          <div style={{ marginBottom: "var(--space-16)" }}>
            <McpToolInventory />
          </div>

          {/* Client configs */}
          <div style={{ marginBottom: "var(--space-16)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-5)" }}>
              Client Configuration Examples
            </h2>
            <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", lineHeight: 1.65, marginBottom: "var(--space-6)" }}>
              Each MCP client has a slightly different configuration format. These examples show the correct syntax for popular clients.
              For complete setup instructions, including environment variable configuration and troubleshooting, see{" "}
              <Link href="https://github.com/Joshanihub/SkillOS/blob/main/MCP-SETUP.md" target="_blank" style={{ color: "var(--accent)", fontWeight: 600, textDecoration: "underline" }}>
                MCP-SETUP.md
              </Link>.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)" }}>
              {CLIENTS.map((c) => (
                <div key={c.name}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-3)" }}>
                    <h3 style={{ fontWeight: 700, fontSize: "var(--text-base)", color: "var(--text-primary)" }}>{c.name}</h3>
                    <code style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--text-tertiary)", background: "var(--surface-1)", padding: "2px 8px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}>
                      {c.path}
                    </code>
                  </div>
                  <div style={{ background: "#0F1117", borderRadius: "var(--radius-lg)", overflow: "hidden", border: "1px solid rgba(255,255,255,0.07)" }}>
                    <div style={{ display: "flex", gap: 6, padding: "10px 16px", background: "rgba(255,255,255,0.04)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                      <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FF5F57", display: "inline-block" }} />
                      <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FFBD2E", display: "inline-block" }} />
                      <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#28C840", display: "inline-block" }} />
                    </div>
                    <pre style={{ padding: "var(--space-5) var(--space-6)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "#E2E8F0", lineHeight: 1.7, margin: 0, overflowX: "auto", whiteSpace: "pre-wrap" }}>
                      {c.config}
                    </pre>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Troubleshooting link */}
          <div style={{ padding: "var(--space-6)", background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-lg)", marginBottom: "var(--space-10)" }}>
            <h3 style={{ fontWeight: 700, fontSize: "var(--text-base)", color: "var(--text-primary)", marginBottom: "var(--space-4)" }}>Troubleshooting</h3>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65, marginBottom: "var(--space-3)" }}>
              Common issues and solutions:
            </p>
            <ul style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.8, paddingLeft: "var(--space-5)" }}>
              <li><strong>403 Forbidden:</strong> API key not configured or incorrect variable syntax</li>
              <li><strong>401 Unauthorized:</strong> Invalid or expired API key</li>
              <li><strong>Variable not expanding:</strong> Environment variable not set before client started</li>
              <li><strong>Connection timeout:</strong> Firewall or corporate VPN blocking endpoint</li>
            </ul>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65, marginTop: "var(--space-4)" }}>
              📖 <strong>Complete troubleshooting guide:</strong>{" "}
              <Link href="https://github.com/Joshanihub/SkillOS/blob/main/MCP-SETUP.md#troubleshooting" target="_blank" style={{ color: "var(--accent)", fontWeight: 600, textDecoration: "underline" }}>
                MCP-SETUP.md → Troubleshooting
              </Link>
            </p>
          </div>

          {/* Nav */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "var(--space-6)", borderTop: "1px solid var(--border-subtle)" }}>
            <Link href="/docs/sds" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", fontWeight: 650, color: "var(--text-secondary)", textDecoration: "none" }}>
              <ArrowLeft size={13} /> SDS Standard
            </Link>
            <Link href="/docs/getting-started" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", fontWeight: 650, color: "var(--accent)", textDecoration: "none" }}>
              Back to tutorial →
            </Link>
          </div>
        </div>
      </section >
    </div >
  );
}

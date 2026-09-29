import type { Metadata } from "next";
import Link from "next/link";
import { Plugs, ArrowLeft } from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "MCP Integration — SkillOS Labs Inc",
  description:
    "Model Context Protocol deep-dive: the 25-tool cloud gateway, 8-tool local runtime, JSON-RPC 2.0 handshake sequence, transports, and client configuration.",
};

const TOOLS = [
  { name: "activate_skill", desc: "Retrieve the full SDS governance system prompt for a named skill. Core tool — called on every skill activation." },
  { name: "list_skills", desc: "Query the live registry with tier, domain, and text search filters. Returns slug, name, tier, vertical, and access level." },
  { name: "query_memory", desc: "Search the project memory layer by tag, tags array, or full-text. Returns structured MemoryRecord objects." },
  { name: "store_memory", desc: "Persist a new memory record with content, optional tags, and metadata. Scoped to the authenticated user." },
  { name: "test_connector", desc: "Run a live connectivity test on a named connector (github, notion, jira, slack, linear, gdrive). Returns latency and status." },
  { name: "get_decision_summary", desc: "Return real-time alignment statistics from the Decision Ledger. Requires ≥10 evidence records." },
  { name: "ingest_knowledge", desc: "Queue an async knowledge ingestion job (URL scrape or raw text). Returns a job ID immediately." },
  { name: "get_platform_health", desc: "Return current platform health: database status, skill count, rate-limit headroom. Admin-only full telemetry." },
];

const CLIENTS: Array<{ name: string; path: string; config: string }> = [
  {
    name: "Antigravity / Gemini CLI (DeepMind)",
    path: "~/.gemini/antigravity-ide/mcp_config.json",
    config: `{
  "mcpServers": {
    "SkillOS Labs Inc": {
      "command": "npx",
      "args": ["-y", "SkillOS Labs Inc-cli", "serve"]
    }
  }
}`,
  },
  {
    name: "Claude Desktop",
    path: "~/Library/Application Support/Claude/claude_desktop_config.json",
    config: `{
  "mcpServers": {
    "SkillOS Labs Inc": {
      "command": "npx",
      "args": ["-y", "SkillOS Labs Inc-cli", "serve"]
    }
  }
}`,
  },
  {
    name: "Cursor",
    path: "~/.cursor/mcp.json",
    config: `{
  "mcpServers": {
    "SkillOS Labs Inc": {
      "command": "npx",
      "args": ["-y", "SkillOS Labs Inc-cli", "serve"]
    }
  }
}`,
  },
  {
    name: "Zed Editor",
    path: "~/.config/zed/settings.json",
    config: `{
  "context_servers": {
    "SkillOS Labs Inc": {
      "command": {
        "path": "npx",
        "args": ["-y", "SkillOS Labs Inc-cli", "serve"]
      }
    }
  }
}`,
  },
  {
    name: "Windsurf",
    path: "~/.codeium/windsurf/mcp_config.json",
    config: `{
  "mcpServers": {
    "SkillOS Labs Inc": {
      "command": "npx",
      "args": ["-y", "SkillOS Labs Inc-cli", "serve"]
    }
  }
}`,
  },
  {
    name: "Claude Remote Connector (Streamable HTTP)",
    path: "Claude Desktop → Connectors → Add Custom Connector",
    config: `{
  "url": "https://founderskillos.xyz/api/mcp",
          "authentication": "Authorization: Bearer <api_key>",
  "transport": "Streamable HTTP"
}`,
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
            SkillOS Labs Inc has two MCP surfaces: the cloud gateway currently advertises 25 tools,
            while the local standalone runtime exposes 8 tools over stdio. The local runtime
            supports stdio transport and the cloud gateway supports Streamable HTTP.
          </p>
        </div>
      </section>

      <section style={{ padding: "var(--space-14) 0 var(--space-24)" }}>
        <div className="container">

          {/* Architecture */}
          <div style={{ marginBottom: "var(--space-16)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-5)" }}>Architecture</h2>
            <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: "var(--space-6)" }}>
              The MCP runtime (<code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>SkillOS Labs Inc-cli serve</code>) runs as a child
              process spawned by the AI client. It communicates over stdin/stdout using JSON-RPC 2.0.
              On first connection it fetches the skill registry from
              {" "}<code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>founderskillos.xyz/api/skills</code>{" "}
              and caches it in-process. Subsequent activations are served from the cache.
            </p>

            {/* Handshake sequence */}
            <h3 style={{ fontSize: "var(--text-base)", fontWeight: 700, color: "var(--text-primary)", marginBottom: "var(--space-4)" }}>JSON-RPC 2.0 Handshake Sequence</h3>
            <div style={{ background: "#0F1117", borderRadius: "var(--radius-lg)", overflow: "hidden", border: "1px solid rgba(255,255,255,0.07)", marginBottom: "var(--space-6)" }}>
              <div style={{ display: "flex", gap: 6, padding: "10px 16px", background: "rgba(255,255,255,0.04)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FF5F57", display: "inline-block" }} />
                <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FFBD2E", display: "inline-block" }} />
                <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#28C840", display: "inline-block" }} />
                <span style={{ marginLeft: "auto", fontFamily: "var(--font-mono)", fontSize: 11, color: "rgba(255,255,255,0.3)" }}>stdio</span>
              </div>
              <pre style={{ padding: "var(--space-5) var(--space-6)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "#E2E8F0", lineHeight: 1.7, margin: 0, overflowX: "auto" }}>{`→ Client sends:   initialize (protocolVersion, capabilities)
← Server responds: initialized + serverInfo + tool capability

→ Client sends:   notifications/initialized
← Server logs:    [SkillOS Labs Inc MCP] Connected via stdio

→ Client sends:   tools/list
← Server responds: 8 local-runtime tools with inputSchema for each

→ Client sends:   tools/call { name: "activate_skill", arguments: { skillName: "senior-rails-engineer" } }
← Server responds: { content: [{ type: "text", text: "<full SDS system prompt>" }] }

Total handshake time: ~988ms (cold, including registry fetch)
Subsequent tool calls: <50ms (warm cache)`}
              </pre>
            </div>
          </div>

          {/* Local runtime tools */}
          <div style={{ marginBottom: "var(--space-16)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-6)" }}>
              The 8 Local Runtime Tools
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
              {TOOLS.map((t, i) => (
                <div key={t.name} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "var(--space-2) var(--space-5)", padding: "var(--space-4) var(--space-5)", background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)", alignItems: "center" }}>
                  <code style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "var(--accent)", fontWeight: 600 }}>
                    {String(i + 1).padStart(2, "0")}. {t.name}
                  </code>
                  <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.6, margin: 0 }}>{t.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Client configs */}
          <div style={{ marginBottom: "var(--space-16)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-5)" }}>
              Client Configuration
            </h2>
            <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", lineHeight: 1.65, marginBottom: "var(--space-6)" }}>
              The{" "}
              <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>SkillOS Labs Inc install</code>
              {" "}command writes these automatically. For manual setup, add the following to your client&apos;s config file and restart.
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
                    <pre style={{ padding: "var(--space-5) var(--space-6)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "#E2E8F0", lineHeight: 1.7, margin: 0, overflowX: "auto" }}>
                      {c.config}
                    </pre>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Transport notes */}
          <div style={{ padding: "var(--space-6)", background: "rgba(59,130,246,0.06)", border: "1px solid rgba(59,130,246,0.2)", borderRadius: "var(--radius-lg)", marginBottom: "var(--space-10)" }}>
            <h3 style={{ fontWeight: 700, fontSize: "var(--text-base)", color: "var(--text-primary)", marginBottom: "var(--space-3)" }}>stdio vs HTTP transport</h3>
            <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.65 }}>
              <strong>stdio (default)</strong> — The runtime is spawned as a child process. No port needed.
              Antigravity, Claude Desktop, Cursor, Windsurf, Zed, and 14+ AI tools use this mode. Start with{" "}
              <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "rgba(0,0,0,0.15)", padding: "1px 5px", borderRadius: 4 }}>npx -y SkillOS Labs Inc-cli serve</code>.
              <br /><br />
              <strong>HTTP/SSE</strong> — For custom integrations or remote clients, run{" "}
              <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "rgba(0,0,0,0.15)", padding: "1px 5px", borderRadius: 4 }}>SkillOS Labs Inc serve --port 3001</code>.
              The cloud gateway at{" "}
              <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "rgba(0,0,0,0.15)", padding: "1px 5px", borderRadius: 4 }}>founderskillos.xyz/api/mcp</code>
              {" "}exposes a public HTTP endpoint (authentication required for premium tools).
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
      </section>
    </div>
  );
}

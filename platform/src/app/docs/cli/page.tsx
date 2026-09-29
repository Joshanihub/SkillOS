import type { Metadata } from "next";
import Link from "next/link";
import {
  Terminal,
  ArrowLeft,
  ArrowRight,
} from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "CLI Reference — SkillOS Labs Inc",
  description:
    "Complete reference for the SkillOS Labs Inc-cli package: every command, flag, exit code, and example.",
};

/* ── Data ─────────────────────────────────────────────────────────────────── */

const COMMANDS = [
  {
    cmd: "SkillOS Labs Inc install",
    usage: "SkillOS Labs Inc install [--client <name>] [--all] [--dry-run] [--force]",
    desc: "Auto-detects supported AI clients (Claude Desktop, Antigravity/Gemini CLI, Cursor, Windsurf, Zed, Continue, Cline, Warp, Amp, Goose) on the current machine and writes the MCP server config to each client's config file. Existing files receive timestamped backups; malformed or incompatible JSON is left unchanged.",
    flags: [
      { flag: "--client <name>", desc: "Target a specific client: claude | antigravity | cursor | cursor-global | vscode | windsurf | zed | continue | cline | warp | amp | goose" },
      { flag: "--all", desc: "Install to all supported and detected clients simultaneously" },
      { flag: "--dry-run", desc: "Preview target paths and entries without creating files, directories, or backups" },
      { flag: "--force", desc: "Replace an existing SkillOS Labs Inc or connector entry; otherwise it is preserved" },
    ],
    example: `$ SkillOS Labs Inc install
  Detected: Claude Desktop, Antigravity, Cursor
  Writing MCP config…
  ✓ Installed for Claude Desktop
  ✓ Installed for Antigravity
  ✓ Installed for Cursor`,
  },
  {
    cmd: "SkillOS Labs Inc list",
    usage: "SkillOS Labs Inc list [--tier <0-4>] [--vertical <name>] [--json]",
    desc: "Fetches the live registry from founderskillos.xyz/api/skills and prints all available skills.",
    flags: [
      { flag: "--tier <n>", desc: "Filter by SDS tier (0–4)" },
      { flag: "--vertical <name>", desc: "Filter by vertical (e.g. healthcare, fintech, legal)" },
      { flag: "--json", desc: "Output as newline-delimited JSON for scripting" },
    ],
    example: `$ SkillOS Labs Inc list --tier 2
  senior-rails-engineer    tier:2  Software Engineering
  ui-design-critic         tier:2  Design
  industry-intelligence    tier:2  Cross-vertical`,
  },
  {
    cmd: "SkillOS Labs Inc inspect",
    usage: "SkillOS Labs Inc inspect <slug>",
    desc: "Fetches the full SDS manifest for a skill by slug. Displays tier, vertical, tools, prompt template, and all 13 SDS component statuses.",
    flags: [],
    example: `$ SkillOS Labs Inc inspect senior-rails-engineer
  Name:     Senior Rails Engineer
  Tier:     2 (Technology)
  Vertical: Software Engineering
  Status:   stable
  SDS:      13/13 components present`,
  },
  {
    cmd: "SkillOS Labs Inc validate",
    usage: "SkillOS Labs Inc validate <path>",
    desc: "Validates a local SDS YAML or Markdown file against the SDS v1.1 schema and admission tests. Prints pass/fail for each of the 13 gates.",
    flags: [
      { flag: "--strict", desc: "Fail on warnings in addition to errors" },
      { flag: "--json", desc: "Output results as JSON" },
    ],
    example: `$ SkillOS Labs Inc validate my-skill.sds.yml
  ✓ schema valid
  ✓ tier requirements satisfied
  ✓ all 3 admission tests passed
  ✓ Skill is ready to submit`,
  },
  {
    cmd: "SkillOS Labs Inc serve",
    usage: "SkillOS Labs Inc serve [--port <n>] [--stdio]",
    desc: "Starts the SkillOS Labs Inc MCP runtime locally. Defaults to stdio transport (used by Antigravity, Claude Desktop, Cursor, Windsurf, Zed, and 12+ clients). Use --port for HTTP/SSE transport.",
    flags: [
      { flag: "--stdio", desc: "stdio transport (default — used by Claude, Cursor, Antigravity, & 12+ tools)" },
      { flag: "--port <n>", desc: "HTTP/SSE transport on the specified port" },
    ],
    example: `$ SkillOS Labs Inc serve
  [SkillOS Labs Inc MCP] Connected via stdio
  [SkillOS Labs Inc MCP] 8 tools registered`,
  },
  {
    cmd: "SkillOS Labs Inc doctor",
    usage: "SkillOS Labs Inc doctor",
    desc: "Runs a full diagnostic: verifies the MCP runtime is reachable, performs a JSON-RPC handshake, and lists all registered tools with their response times.",
    flags: [],
    example: `$ SkillOS Labs Inc doctor
  ✓ Runtime reachable
  ✓ JSON-RPC handshake ok (988ms)
  ✓ 8 tools discovered
    activate_skill, list_skills, query_memory …`,
  },
  {
    cmd: "SkillOS Labs Inc connectors",
    usage: "SkillOS Labs Inc connectors <list|connect|disconnect|test> [slug]",
    desc: "Manage external tool connectors (GitHub, Notion, Jira, Slack, Linear, Google Drive). Uses OAuth 2.0 — no credentials stored locally.",
    flags: [
      { flag: "list", desc: "Show all connectors and their connection status" },
      { flag: "connect <slug>", desc: "Open OAuth flow for the named connector" },
      { flag: "disconnect <slug>", desc: "Revoke and remove the connector token" },
      { flag: "test <slug>", desc: "Send a live test request to verify the connection" },
    ],
    example: `$ SkillOS Labs Inc connectors list
  github      ● connected  (repo, issues)
  notion      ○ not connected

$ SkillOS Labs Inc connectors connect notion
  Opening browser for OAuth …
  ✓ Notion connected — scope: pages, databases`,
  },
  {
    cmd: "SkillOS Labs Inc --version",
    usage: "SkillOS Labs Inc --version",
    desc: "Prints the installed CLI version.",
    flags: [],
    example: `$ SkillOS Labs Inc --version\n1.2.0`,
  },
];

/* ── Shared doc styles ────────────────────────────────────────────────────── */

const S = {
  hero: {
    padding: "var(--space-14) 0 var(--space-10)",
    borderBottom: "1px solid var(--border-subtle)",
  } as React.CSSProperties,
  eyebrow: {
    fontSize: "var(--text-xs)",
    fontWeight: 700,
    letterSpacing: "0.1em",
    textTransform: "uppercase" as const,
    color: "var(--text-tertiary)",
    marginBottom: "var(--space-4)",
  } as React.CSSProperties,
  h1: {
    fontFamily: "var(--font-display)",
    fontWeight: 400,
    fontSize: "clamp(2rem, 4.5vw, 3.25rem)",
    letterSpacing: "-0.02em",
    lineHeight: 1.1,
    color: "var(--text-primary)",
    marginBottom: "var(--space-4)",
  } as React.CSSProperties,
  lead: {
    fontSize: "var(--text-lg)",
    color: "var(--text-secondary)",
    lineHeight: 1.7,
    maxWidth: "54ch",
    marginBottom: "var(--space-6)",
  } as React.CSSProperties,
};

/* ── Page ─────────────────────────────────────────────────────────────────── */

export default function CliReferencePage() {
  return (
    <div className="page-body">
      {/* Breadcrumb */}
      <div className="container" style={{ paddingTop: "var(--space-6)" }}>
        <Link
          href="/docs"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "var(--space-2)",
            fontSize: "var(--text-sm)",
            color: "var(--text-tertiary)",
            textDecoration: "none",
          }}
        >
          <ArrowLeft size={14} />
          Documentation
        </Link>
      </div>

      {/* Hero */}
      <section style={S.hero}>
        <div className="container">
          <div style={S.eyebrow}>CLI Reference</div>
          <h1 style={S.h1}>
            <Terminal size={32} weight="duotone" style={{ color: "var(--accent)", marginRight: "var(--space-3)", verticalAlign: "middle" }} />
            SkillOS Labs Inc-cli
          </h1>
          <p style={S.lead}>
            The SkillOS Labs Inc command-line interface. Install globally with{" "}
            <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.9em", background: "var(--surface-2)", padding: "1px 6px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}>
              npm install -g SkillOS Labs Inc-cli
            </code>{" "}
            or run one-off with{" "}
            <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.9em", background: "var(--surface-2)", padding: "1px 6px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}>
              npx -y SkillOS Labs Inc-cli
            </code>.
          </p>
          <div style={{ display: "flex", gap: "var(--space-3)" }}>
            <Link href="/docs/getting-started" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-4)", background: "var(--accent)", color: "#fff", fontWeight: 650, fontSize: "var(--text-sm)", borderRadius: "var(--radius-md)", textDecoration: "none" }}>
              Interactive tutorial <ArrowRight size={13} weight="bold" />
            </Link>
            <a href="https://www.npmjs.com/package/SkillOS Labs Inc-cli" target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-4)", background: "transparent", color: "var(--text-primary)", fontWeight: 600, fontSize: "var(--text-sm)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-default)", textDecoration: "none" }}>
              npm page
            </a>
          </div>
        </div>
      </section>

      {/* Command reference */}
      <section style={{ padding: "var(--space-14) 0 var(--space-24)" }}>
        <div className="container">
          {/* TOC */}
          <div style={{ marginBottom: "var(--space-12)", display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
            {COMMANDS.map((c) => (
              <a
                key={c.cmd}
                href={`#cmd-${c.cmd.replace(/\s+/g, "-")}`}
                style={{
                  display: "inline-flex",
                  padding: "var(--space-1) var(--space-3)",
                  background: "var(--surface-1)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "999px",
                  fontFamily: "var(--font-mono)",
                  fontSize: "var(--text-xs)",
                  color: "var(--text-secondary)",
                  textDecoration: "none",
                  transition: "background 0.12s, color 0.12s",
                }}
              >
                {c.cmd}
              </a>
            ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-14)" }}>
            {COMMANDS.map((c) => (
              <div
                key={c.cmd}
                id={`cmd-${c.cmd.replace(/\s+/g, "-")}`}
                style={{ scrollMarginTop: "calc(64px + var(--space-8))" }}
              >
                {/* Cmd heading */}
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-4)" }}>
                  <h2
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: "clamp(1.2rem, 2.5vw, 1.6rem)",
                      fontWeight: 700,
                      color: "var(--accent)",
                      letterSpacing: "-0.01em",
                    }}
                  >
                    {c.cmd}
                  </h2>
                </div>

                {/* Usage */}
                <div
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "var(--text-sm)",
                    color: "var(--text-secondary)",
                    background: "var(--surface-1)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "var(--radius-md)",
                    padding: "var(--space-3) var(--space-4)",
                    marginBottom: "var(--space-4)",
                  }}
                >
                  <span style={{ color: "var(--text-tertiary)", userSelect: "none" }}>Usage: </span>
                  {c.usage}
                </div>

                {/* Desc */}
                <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", lineHeight: 1.7, marginBottom: "var(--space-5)" }}>
                  {c.desc}
                </p>

                {/* Flags */}
                {c.flags.length > 0 && (
                  <div style={{ marginBottom: "var(--space-5)" }}>
                    <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-tertiary)", marginBottom: "var(--space-3)" }}>
                      Flags
                    </p>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
                      <tbody>
                        {c.flags.map((f) => (
                          <tr key={f.flag} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                            <td style={{ padding: "var(--space-2) var(--space-4) var(--space-2) 0", whiteSpace: "nowrap", verticalAlign: "top" }}>
                              <code style={{ fontFamily: "var(--font-mono)", color: "var(--text-primary)", fontSize: "0.88em" }}>{f.flag}</code>
                            </td>
                            <td style={{ padding: "var(--space-2) 0", color: "var(--text-secondary)", lineHeight: 1.6 }}>{f.desc}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Example */}
                <div
                  style={{
                    background: "#0F1117",
                    borderRadius: "var(--radius-lg)",
                    overflow: "hidden",
                    border: "1px solid rgba(255,255,255,0.07)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "10px 16px", background: "rgba(255,255,255,0.04)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                    <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FF5F57", display: "inline-block" }} />
                    <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FFBD2E", display: "inline-block" }} />
                    <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#28C840", display: "inline-block" }} />
                  </div>
                  <pre
                    style={{
                      padding: "var(--space-5) var(--space-6)",
                      fontFamily: "var(--font-mono)",
                      fontSize: "var(--text-sm)",
                      color: "#E2E8F0",
                      lineHeight: 1.6,
                      margin: 0,
                      overflowX: "auto",
                    }}
                  >
                    {c.example}
                  </pre>
                </div>
              </div>
            ))}
          </div>

          {/* Nav */}
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "var(--space-16)", paddingTop: "var(--space-6)", borderTop: "1px solid var(--border-subtle)" }}>
            <Link
              href="/docs/sdk"
              style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", fontWeight: 650, color: "var(--accent)", textDecoration: "none" }}
            >
              SDK Guide <ArrowRight size={13} weight="bold" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

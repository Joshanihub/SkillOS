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
    "Complete reference for the skillos-cli package: every command, flag, exit code, and example.",
};

/* ── Data ─────────────────────────────────────────────────────────────────── */

const COMMANDS = [
  {
    cmd: "skillos init",
    usage: "skillos init",
    desc: "Runs the interactive first-time setup wizard for supported AI clients and optional local tools.",
    flags: [],
    example: `$ skillos init
  # Follow the prompts to configure this machine's AI client and optional local tools.`,
  },
  {
    cmd: "skillos help",
    usage: "skillos help [command]",
    desc: "Prints the CLI command guide or examples for a named command. Use --help for Commander-generated option details.",
    flags: [],
    example: "$ skillos help connectors\n  # Prints the connector command examples supported by this CLI release.",
  },
  {
    cmd: "skillos install",
    usage: "skillos install [--client <name>] [--all] [--dry-run] [--force]",
    desc: "Auto-detects supported AI clients (Claude Desktop, Antigravity/Gemini CLI, Cursor, Windsurf, Zed, Continue, Cline, Warp, Amp, Goose) on the current machine and writes the MCP server config to each client's config file. Existing files receive timestamped backups; malformed or incompatible JSON is left unchanged.",
    flags: [
      { flag: "--client <name>", desc: "Target a specific client: claude | antigravity | cursor | cursor-global | vscode | windsurf | zed | continue | cline | warp | amp | goose" },
      { flag: "--all", desc: "Install to all supported and detected clients simultaneously" },
      { flag: "--dry-run", desc: "Preview target paths and entries without creating files, directories, or backups" },
      { flag: "--force", desc: "Replace an existing SkillOS or connector entry; otherwise it is preserved" },
    ],
    example: `$ skillos install --dry-run
  # Lists only client config paths detected on this machine.
  # A dry run does not create or modify files.`,
  },
  {
    cmd: "skillos list",
    usage: "skillos list [--tier <0-4>] [--vertical <name>] [--json]",
    desc: "Fetches the live registry from founderskillos.xyz/api/skills and prints all available skills.",
    flags: [
      { flag: "--tier <n>", desc: "Filter by SDS tier (0–4)" },
      { flag: "--vertical <name>", desc: "Filter by vertical (e.g. healthcare, fintech, legal)" },
      { flag: "--json", desc: "Output as newline-delimited JSON for scripting" },
    ],
    example: `$ skillos list --tier 2
  # Prints the Tier 2 skills currently returned by the live registry.
  # Results depend on the catalog and can change over time.`,
  },
  {
    cmd: "skillos inspect",
    usage: "skillos inspect <slug>",
    desc: "Fetches the full SDS manifest for a skill by slug. Displays tier, vertical, tools, prompt template, and all 13 SDS component statuses.",
    flags: [],
    example: `$ skillos inspect <skill-slug>
  # Prints the manifest and component status returned by the registry.
  # Use a slug shown by skillos list; unavailable slugs return an error.`,
  },
  {
    cmd: "skillos validate",
    usage: "skillos validate <path>",
    desc: "Checks YAML or Markdown syntax, required metadata, each of the 13 canonical SDS components, declared-tool tier rules, and configured risk signatures. This static validation does not run model-behavior tests, prove safety, or approve publication.",
    flags: [
      { flag: "--strict", desc: "Fail on warnings in addition to errors" },
      { flag: "--json", desc: "Output results as JSON" },
    ],
    example: `$ skillos validate my-skill.sds.yml
  # Results are computed from this file and vary by its contents.
  # Add --json to emit a machine-readable validation report.`,
  },
  {
    cmd: "skillos validate-deployment",
    usage: "skillos validate-deployment <path> [--json]",
    desc: "Validates a local DCS v1 JSON or YAML document. Validation does not issue a certificate or prove that a deployment is safe or operating as declared.",
    flags: [
      { flag: "--json", desc: "Output a machine-readable validation report" },
    ],
    example: `$ skillos validate-deployment deployment.json
  # Validates the supplied local document and reports errors and warnings.`,
  },
  {
    cmd: "skillos activate",
    usage: "skillos activate <skill-name> [--local] [--transport <mode>] [--api-key <key>] [--json] [--remote <url>]",
    desc: "Fetches and prints a skill's SDS prompt through the configured MCP client. Local mode uses stdio; remote entitlement checks run only when PLATFORM_API_URL is configured.",
    flags: [
      { flag: "--local", desc: "Use the local stdio MCP runtime" },
      { flag: "--transport <mode>", desc: "Select auto, stdio, SSE, or HTTP transport" },
      { flag: "--api-key <key>", desc: "Use a bearer API key; SKILLOS_API_KEY is the environment alternative" },
      { flag: "--json", desc: "Output the activation result as JSON" },
      { flag: "--remote <url>", desc: "Override the registry or platform endpoint" },
    ],
    example: `$ skillos activate <skill-name>
  # Retrieves the selected skill through MCP; availability and entitlement checks apply.`,
  },
  {
    cmd: "skillos serve",
    usage: "skillos serve [--port <n>] [--stdio]",
    desc: "Starts the local MCP runtime using stdio by default. HTTP mode with --port requires the runtime source or built HTTP server from a SkillOS repository checkout; the published CLI package does not include that server.",
    flags: [
      { flag: "--stdio", desc: "Use stdio transport (the default)" },
      { flag: "--port <n>", desc: "Run the checkout's HTTP/SSE runtime on this port; unavailable in the published CLI package" },
    ],
    example: `$ skillos serve
  # Starts the local stdio runtime. Tool availability depends on its configuration.`,
  },
  {
    cmd: "skillos doctor",
    usage: "skillos doctor",
    desc: "Lists detected supported AI-client installations and checks the local stdio MCP handshake. It does not inspect the remote platform or report tool response times.",
    flags: [],
    example: `$ skillos doctor
  # Reports detected client config paths and the local stdio handshake result.
  # A failed handshake exits with a nonzero status.`,
  },
  {
    cmd: "skillos connectors",
    usage: "skillos connectors <list|connect|disconnect|test> [slug]",
    desc: "Reads the live connector catalog. `connect` prints the signed-in dashboard setup link; it does not launch OAuth or save credentials. `test` and `disconnect` call owner-scoped platform APIs using SKILLOS_API_KEY.",
    flags: [
      { flag: "list", desc: "Show current catalog entries; without an API key, account connection state is unknown" },
      { flag: "connect <slug>", desc: "Print the dashboard setup URL; sign in there to save a credential" },
      { flag: "disconnect <slug>", desc: "Revoke access; the encrypted credential record remains in account history" },
      { flag: "test <slug>", desc: "Request a provider check or format-only validation; output states which ran" },
    ],
    example: `$ skillos connectors list
  # Prints entries from the current platform catalog.
  # Account state is unknown unless SKILLOS_API_KEY is set.

$ skillos connectors connect <slug>
  # Prints a dashboard URL. Complete credential setup in the signed-in web app.`,
  },
  {
    cmd: "skillos --version",
    usage: "skillos --version",
    desc: "Prints the installed CLI version.",
    flags: [],
    example: `$ skillos --version
  # Prints the version bundled in the installed CLI package.`,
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
            skillos-cli
          </h1>
          <p style={S.lead}>
            The SkillOS command-line interface. Install globally with{" "}
            <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.9em", background: "var(--surface-2)", padding: "1px 6px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}>
              npm install -g skillos-cli
            </code>{" "}
            or run one-off with{" "}
            <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.9em", background: "var(--surface-2)", padding: "1px 6px", borderRadius: 4, border: "1px solid var(--border-subtle)" }}>
              npx -y skillos-cli
            </code>.
          </p>
          <div style={{ display: "flex", gap: "var(--space-3)" }}>
            <Link href="/docs/getting-started" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-4)", background: "var(--accent)", color: "#fff", fontWeight: 650, fontSize: "var(--text-sm)", borderRadius: "var(--radius-md)", textDecoration: "none" }}>
              Interactive tutorial <ArrowRight size={13} weight="bold" />
            </Link>
            <a href="https://www.npmjs.com/package/skillos-cli" target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-4)", background: "transparent", color: "var(--text-primary)", fontWeight: 600, fontSize: "var(--text-sm)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-default)", textDecoration: "none" }}>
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

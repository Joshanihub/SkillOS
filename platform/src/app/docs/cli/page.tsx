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
    "Complete reference for skillos-cli commands, aliases, flags, exit behavior, and examples.",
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
    aliases: ["skillos connect"],
    usage: "skillos install [--client <name>] [--claude] [--cursor] [--vscode] [--windsurf] [--all] [--with-connectors] [--remote <url>] [--dry-run] [--force]",
    desc: "Auto-detects supported AI clients (Claude Desktop, Antigravity/Gemini CLI, Cursor, Windsurf, Zed, Continue, Cline, Warp, Amp, Goose) on the current machine and writes the MCP server config to each client's config file. Existing files receive timestamped backups; malformed or incompatible JSON is left unchanged.",
    flags: [
      { flag: "-c, --client <name>", desc: "Target a specific client: claude | antigravity | cursor | cursor-global | vscode | windsurf | zed | continue | cline | warp | amp | goose" },
      { flag: "--claude", desc: "Configure Claude Desktop" },
      { flag: "--cursor", desc: "Configure Cursor IDE" },
      { flag: "--vscode", desc: "Configure VS Code, Cline, or Roo" },
      { flag: "--windsurf", desc: "Configure Windsurf" },
      { flag: "-a, --all", desc: "Install to all supported and detected clients simultaneously" },
      { flag: "--with-connectors", desc: "Also configure standard tool connectors (GitHub, Postgres, Filesystem, Memory)" },
      { flag: "-r, --remote <url>", desc: "Use the specified remote MCP HTTP/SSE endpoint" },
      { flag: "--dry-run", desc: "Preview target paths and entries without creating files, directories, or backups" },
      { flag: "-f, --force", desc: "Overwrite existing SkillOS configuration without prompting" },
    ],
    example: `$ skillos install --dry-run
  # Lists only client config paths detected on this machine.
  # A dry run does not create or modify files.`,
  },
  {
    cmd: "skillos list",
    usage: "skillos list [--tier <0-4>] [--vertical <name>] [--json] [--remote <url>]",
    desc: "Fetches the live registry from founderskillos.xyz/api/skills and prints all available skills.",
    flags: [
      { flag: "-t, --tier <n>", desc: "Filter by SDS tier (0–4)" },
      { flag: "-v, --vertical <name>", desc: "Filter by vertical (e.g. software, healthcare, fintech)" },
      { flag: "--json", desc: "Output as newline-delimited JSON for scripting" },
      { flag: "-r, --remote <url>", desc: "Override the registry API endpoint" },
    ],
    example: `$ skillos list --tier 2
  # Prints the Tier 2 skills currently returned by the live registry.
  # Results depend on the catalog and can change over time.`,
  },
  {
    cmd: "skillos inspect",
    usage: "skillos inspect <slug> [--json] [--remote <url>]",
    desc: "Fetches the full SDS manifest for a skill by slug. Displays tier, vertical, tools, prompt template, and all 13 SDS component statuses.",
    flags: [
      { flag: "--json", desc: "Output the manifest as JSON" },
      { flag: "-r, --remote <url>", desc: "Override the registry API endpoint" },
    ],
    example: `$ skillos inspect <skill-slug>
  # Prints the manifest and component status returned by the registry.
  # Use a slug shown by skillos list; unavailable slugs return an error.`,
  },
  {
    cmd: "skillos validate",
    usage: "skillos validate <path>",
    desc: "Checks YAML or Markdown syntax, required metadata, each of the 13 canonical SDS components, declared-tool tier rules, and configured risk signatures. This static validation does not run model-behavior tests, prove safety, or approve publication.",
    flags: [
      { flag: "-s, --strict", desc: "Fail on warnings in addition to errors" },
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
    usage: "skillos serve [--stdio | --port <1-65535>]",
    desc: "Starts the local MCP runtime using stdio by default. HTTP mode with --port requires the runtime source or built HTTP server from a SkillOS repository checkout; the published CLI package does not include that server.",
    flags: [
      { flag: "--stdio", desc: "Explicitly select stdio. This is also the default when --port is omitted; it cannot be combined with --port." },
      { flag: "-p, --port <number>", desc: "Run the checkout's HTTP/SSE runtime on this port (1–65535); unavailable in the published CLI package." },
    ],
    example: `$ skillos serve
  # Starts the local stdio runtime. Tool availability depends on its configuration.`,
  },
  {
    cmd: "skillos doctor",
    aliases: ["skillos test"],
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
    cmd: "skillos --help",
    usage: "skillos --help | skillos <command> --help",
    desc: "Prints the global command list or command-specific options. `skillos help [command]` also prints examples.",
    flags: [{ flag: "-h, --help", desc: "Display the command list or command-specific options" }],
    example: "$ skillos --help\n  # Lists commands and global options. Run `skillos serve --help` for transport-specific options.",
  },
  {
    cmd: "skillos --version",
    usage: "skillos --version",
    desc: "Prints the installed CLI version.",
    flags: [{ flag: "-V, --version", desc: "Print the installed CLI version" }],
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
          <p style={{ ...S.lead, fontSize: "var(--text-sm)", marginTop: "var(--space-3)" }}>
            The default <code>skillos serve</code> mode is stdio. Supplying <code>--port</code> selects the checkout-only HTTP/SSE server; combining it with <code>--stdio</code> is an error. Supply API keys through <code>SKILLOS_API_KEY</code> instead of saving them in shell history.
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

                {"aliases" in c && c.aliases && c.aliases.length > 0 && (
                  <p style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)", marginBottom: "var(--space-3)" }}>
                    Aliases: {c.aliases.join(", ")}
                  </p>
                )}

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

          <section aria-labelledby="cli-exit-behavior" style={{ marginTop: "var(--space-16)" }}>
            <h2 id="cli-exit-behavior" style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", marginBottom: "var(--space-4)" }}>Exit behavior</h2>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
              <tbody>
                <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                  <th scope="row" style={{ textAlign: "left", padding: "var(--space-2) var(--space-4) var(--space-2) 0" }}><code>0</code></th>
                  <td style={{ padding: "var(--space-2) 0", color: "var(--text-secondary)" }}>Command completed successfully, or help/version was displayed.</td>
                </tr>
                <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                  <th scope="row" style={{ textAlign: "left", padding: "var(--space-2) var(--space-4) var(--space-2) 0" }}><code>1</code></th>
                  <td style={{ padding: "var(--space-2) 0", color: "var(--text-secondary)" }}>A command, validation, provider, transport, or startup operation failed.</td>
                </tr>
                <tr>
                  <th scope="row" style={{ textAlign: "left", padding: "var(--space-2) var(--space-4) var(--space-2) 0" }}>serve child status</th>
                  <td style={{ padding: "var(--space-2) 0", color: "var(--text-secondary)" }}>After startup, <code>skillos serve</code> propagates the runtime&apos;s exit code; a signal or missing code becomes <code>1</code>.</td>
                </tr>
              </tbody>
            </table>
          </section>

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

"use client";

/**
 * /docs/getting-started — Interactive Tutorial
 *
 * Five chapters:
 *   1. Install the CLI
 *   2. Browse the Registry
 *   3. Activate a Skill in Antigravity / Claude / Cursor / Zed
 *   4. Connect External Tools (Connectors)
 *   5. Build Your Own Skill (Studio)
 *
 * Client component so we can track chapter completion state and drive
 * tab interactions without a full round-trip. No DB or auth needed.
 */

import React, { useState, useCallback, useRef } from "react";
import Link from "next/link";
import {
  Terminal,
  MagnifyingGlass,
  Lightning,
  Plug,
  PencilSimpleLine,
  CheckCircle,
  ArrowRight,
  Copy,
  Check,
  Info,
  Warning,
  Lightbulb,
  Package,
  Globe,
  Robot,
  Wrench,
  Star,
  CaretRight,
} from "@phosphor-icons/react";
import styles from "./GettingStarted.module.css";
import { parsePublicSkillCatalogResponse } from "@/lib/public-skill-catalog";
import { parsePublicConnectorCatalogResponse } from "@/lib/public-connector-catalog";
import { useApiCatalog } from "@/hooks/use-api-catalog";

/* ── Types ────────────────────────────────────────────────────────────────── */

interface Chapter {
  id: string;
  num: number;
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  desc: string;
}

/* ── Chapter registry ─────────────────────────────────────────────────────── */

const CHAPTERS: Chapter[] = [
  {
    id: "install",
    num: 1,
    icon: <Terminal weight="duotone" size={20} />,
    eyebrow: "Chapter 1",
    title: "Install the CLI",
    desc: "Get the SkillOS Labs Inc command-line tool globally in under 30 seconds.",
  },
  {
    id: "registry",
    num: 2,
    icon: <MagnifyingGlass weight="duotone" size={20} />,
    eyebrow: "Chapter 2",
    title: "Browse the Registry",
    desc: "Discover and preview skills across verticals without signing up.",
  },
  {
    id: "activate",
    num: 3,
    icon: <Lightning weight="duotone" size={20} />,
    eyebrow: "Chapter 3",
    title: "Activate in Your AI Client",
    desc: "One command configures Claude, Antigravity, Cursor, Windsurf, Zed, or any MCP client.",
  },
  {
    id: "connectors",
    num: 4,
    icon: <Plug weight="duotone" size={20} />,
    eyebrow: "Chapter 4",
    title: "Connect External Tools",
    desc: "Link Notion, GitHub, Jira and more so skills can act on real data.",
  },
  {
    id: "studio",
    num: 5,
    icon: <PencilSimpleLine weight="duotone" size={20} />,
    eyebrow: "Chapter 5",
    title: "Build with Skill Studio",
    desc: "Author, validate, and publish your own skill to the registry.",
  },
];

/* ── CopyButton ───────────────────────────────────────────────────────────── */

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard denied — silent */
    }
  }, [text]);

  return (
    <button
      className={styles.copyBtn}
      onClick={handleCopy}
      aria-label={copied ? "Copied!" : "Copy command"}
    >
      {copied ? (
        <Check size={11} weight="bold" />
      ) : (
        <Copy size={11} weight="bold" />
      )}
      {copied ? "copied" : "copy"}
    </button>
  );
}

/* ── Terminal Block ───────────────────────────────────────────────────────── */

interface TermLine {
  type: "cmd" | "output" | "success" | "comment";
  text: string;
}

function TerminalBlock({
  label,
  lines,
  copyText,
}: {
  label?: string;
  lines: TermLine[];
  copyText?: string;
}) {
  return (
    <div className={styles.terminal} role="region" aria-label="Terminal example">
      <div className={styles.terminalBar}>
        <span className={styles.terminalDot} />
        <span className={styles.terminalDot} />
        <span className={styles.terminalDot} />
        {label && <span className={styles.terminalLabel}>{label}</span>}
      </div>
      <div className={styles.terminalBody}>
        {lines.map((line, i) => {
          if (line.type === "cmd")
            return (
              <div key={i} className={styles.terminalLine}>
                <span className={styles.terminalPrompt}>$</span>
                <span className={styles.terminalCmd}>{line.text}</span>
              </div>
            );
          if (line.type === "output")
            return (
              <div key={i} className={styles.terminalOutput}>
                {line.text}
              </div>
            );
          if (line.type === "success")
            return (
              <div key={i} className={styles.terminalSuccess}>
                <CheckCircle size={13} weight="fill" />
                {line.text}
              </div>
            );
          if (line.type === "comment")
            return (
              <div key={i} className={styles.terminalLine}>
                <span className={styles.terminalPrompt} style={{ opacity: 0 }}>
                  $
                </span>
                <span className={styles.terminalComment}># {line.text}</span>
              </div>
            );
        })}
        {copyText && <CopyButton text={copyText} />}
      </div>
    </div>
  );
}

/* ── Callout ──────────────────────────────────────────────────────────────── */

function Callout({
  type,
  children,
}: {
  type: "tip" | "info" | "warn";
  children: React.ReactNode;
}) {
  const cls =
    type === "tip"
      ? styles.calloutTip
      : type === "info"
        ? styles.calloutInfo
        : styles.calloutWarn;

  const Icon =
    type === "tip" ? Lightbulb : type === "info" ? Info : Warning;

  return (
    <div className={`${styles.callout} ${cls}`}>
      <Icon size={18} weight="duotone" />
      <div>{children}</div>
    </div>
  );
}

/* ── ConfigBlock ──────────────────────────────────────────────────────────── */

function ConfigBlock({ json }: { json: string }) {
  return (
    <pre className={styles.configBlock}>
      <code dangerouslySetInnerHTML={{ __html: json }} />
    </pre>
  );
}

/* ── Chapter 1 — Install ──────────────────────────────────────────────────── */

function ChapterInstall({ onDone }: { onDone: () => void }) {
  return (
    <>
      <p className={styles.stepDesc} style={{ marginBottom: "var(--space-6)" }}>
        SkillOS Labs Inc ships as a single npm package. You need Node.js ≥ 18 and npm.
        One command installs the CLI and makes{" "}
        <code className={styles.inlineCode}>skillos</code> available globally.
      </p>

      <TerminalBlock
        label="shell"
        copyText="npm install -g skillos-cli"
        lines={[
          { type: "comment", text: "Install globally" },
          { type: "cmd", text: "npm install -g skillos-cli" },
          { type: "comment", text: "npm prints installation details for your environment" },
        ]}
      />

      <TerminalBlock
        label="shell"
        copyText="skillos --version"
        lines={[
          { type: "comment", text: "Prints the version of the installed CLI package" },
          { type: "cmd", text: "skillos --version" },
        ]}
      />

      <Callout type="tip">
        <strong>No global install?</strong> You can use npx for a one-off run:{" "}
        <code className={styles.inlineCode}>
          npx -y skillos-cli --version
        </code>
        . For day-to-day use, the global install is faster.
      </Callout>

      <Callout type="info">
        The MCP runtime is bundled separately. You don&apos;t need to install it
        manually — the{" "}
        <code className={styles.inlineCode}>skillos install</code> command (
        Chapter 3) handles that for you.
      </Callout>

      <div className={styles.featureGrid}>
        {[
          {
            icon: <Package size={18} />,
            title: "Single package",
            desc: "skillos-cli wraps the full CLI surface: install, serve, list, validate.",
          },
          {
            icon: <Globe size={18} />,
            title: "No registry account needed",
            desc: "Browse and activate public skills without signing up.",
          },
          {
            icon: <Robot size={18} />,
            title: "Model-agnostic",
            desc: "Works with MCP-compatible clients, including the clients shown in the setup examples.",
          },
        ].map((f) => (
          <div key={f.title} className={styles.featureCard}>
            <div className={styles.featureCardIcon}>{f.icon}</div>
            <div className={styles.featureCardTitle}>{f.title}</div>
            <div className={styles.featureCardDesc}>{f.desc}</div>
          </div>
        ))}
      </div>

      <button
        className={styles.ctaPrimary}
        onClick={onDone}
        style={{ marginTop: "var(--space-4)" }}
        id="chapter-install-done"
      >
        Mark complete &amp; continue <CaretRight size={14} weight="bold" />
      </button>
    </>
  );
}

/* ── Chapter 2 — Registry ─────────────────────────────────────────────────── */

const CLI_SKILL_SAMPLE_LIMIT = 3;
const CLI_SKILL_NAME_COLUMN_WIDTH = 26;
const CONNECTOR_SAMPLE_LIMIT = 3;
const CLI_CONNECTOR_NAME_COLUMN_WIDTH = 20;

const TIER_COLORS: Record<number, string> = {
  0: "#F59E0B",
  1: "#22C55E",
  2: "#3B82F6",
  3: "#A78BFA",
  4: "#F472B6",
};

const TIER_NAMES: Record<number, string> = {
  0: "Foundation",
  1: "Domain",
  2: "Technology",
  3: "Pattern",
  4: "Orchestration",
};

function ChapterRegistry({ onDone }: { onDone: () => void }) {
  const [query, setQuery] = useState("");
  const { state: catalogState, retry } = useApiCatalog({
    endpoint: "/api/skills",
    catalogName: "public skill catalog",
    credentials: "omit",
    parse: parsePublicSkillCatalogResponse,
  });

  const skills = catalogState.status === "loaded" ? catalogState.items : [];
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = skills.filter(
    (s) =>
      s.name.toLowerCase().includes(normalizedQuery) ||
      s.slug.toLowerCase().includes(normalizedQuery) ||
      s.vertical.toLowerCase().includes(normalizedQuery)
  );

  const terminalLines: TermLine[] = [
    { type: "cmd", text: "skillos list" },
    { type: "output", text: "Fetching skills from the public registry …" },
    { type: "output", text: "" },
  ];

  if (catalogState.status === "loading") {
    terminalLines.push({ type: "comment", text: "Loading the current public catalog…" });
  } else if (catalogState.status === "error") {
    terminalLines.push({ type: "output", text: "Unable to load the current registry response." });
  } else if (skills.length === 0) {
    terminalLines.push({ type: "output", text: "⚠️  No skills found matching filter criteria." });
  } else {
    terminalLines.push({
      type: "success",
      text: `Loaded ${skills.length} skills from the public registry`,
    });
    for (const skill of skills.slice(0, CLI_SKILL_SAMPLE_LIMIT)) {
      terminalLines.push({
        type: "output",
        text: `  ${skill.slug.padEnd(CLI_SKILL_NAME_COLUMN_WIDTH)} tier:${skill.tier}  ${skill.vertical}`,
      });
    }
    if (skills.length > CLI_SKILL_SAMPLE_LIMIT) {
      terminalLines.push({
        type: "output",
        text: `  … ${skills.length - CLI_SKILL_SAMPLE_LIMIT} more skills`,
      });
    }
    terminalLines.push({ type: "success", text: `✓ ${skills.length} skills available` });
  }

  return (
    <>
      <p
        className={styles.stepDesc}
        style={{ marginBottom: "var(--space-6)" }}
      >
        This chapter shows the current public skill list used by <code className={styles.inlineCode}>skillos list</code>.
        Search the returned entries or open one to see its registry details.
      </p>

      <TerminalBlock
        label="current public registry snapshot"
        copyText="skillos list"
        lines={terminalLines}
      />

      <p
        className={styles.stepDesc}
        style={{ marginBottom: "var(--space-4)" }}
      >
        Search the loaded public registry snapshot:
      </p>

      {catalogState.status === "loading" && (
        <p role="status" aria-live="polite" className={styles.stepDesc}>
          Loading public skills…
        </p>
      )}

      {catalogState.status === "error" && (
        <div role="alert" className={styles.callout} style={{ marginBottom: "var(--space-4)" }}>
          <Warning size={18} weight="duotone" />
          <div>
            <p>{catalogState.message}</p>
            <button
              type="button"
              className={styles.ctaSecondary}
              onClick={retry}
              style={{ marginTop: "var(--space-2)" }}
            >
              Retry loading skills
            </button>
          </div>
        </div>
      )}

      {catalogState.status === "loaded" && skills.length > 0 && (
        <p className={styles.stepDesc} aria-live="polite">
          Showing {filtered.length} of {skills.length} public skills.
        </p>
      )}

      {/* Interactive search */}
      <div
        style={{
          position: "relative",
          marginBottom: "var(--space-4)",
        }}
      >
        <input
          id="registry-search"
          type="search"
          placeholder="Search skills or verticals…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search the skill registry"
          style={{
            width: "100%",
            padding: "10px 14px 10px 40px",
            fontSize: "var(--text-sm)",
            border: "1px solid var(--border-default)",
            borderRadius: "var(--radius-md)",
            background: "var(--bg-surface)",
            color: "var(--text-primary)",
            outline: "none",
            transition: "border-color 0.15s",
          }}
          onFocus={(e) =>
            (e.currentTarget.style.borderColor = "var(--accent)")
          }
          onBlur={(e) =>
            (e.currentTarget.style.borderColor = "var(--border-default)")
          }
        />
        <MagnifyingGlass
          size={16}
          weight="bold"
          style={{
            position: "absolute",
            left: 14,
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--text-tertiary)",
            pointerEvents: "none",
          }}
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
          gap: "var(--space-3)",
          marginBottom: "var(--space-6)",
        }}
      >
        {catalogState.status === "loading" || catalogState.status === "error" ? null : skills.length === 0 ? (
          <p
            role="status"
            className={styles.stepDesc}
            style={{ gridColumn: "1/-1", textAlign: "center", padding: "var(--space-8) 0" }}
          >
            No public skills are currently available in this environment.
          </p>
        ) : filtered.length === 0 ? (
          <p
            style={{
              gridColumn: "1/-1",
              textAlign: "center",
              color: "var(--text-tertiary)",
              fontSize: "var(--text-sm)",
              padding: "var(--space-8) 0",
            }}
          >
            No skills match &ldquo;{query}&rdquo;
          </p>
        ) : (
          filtered.map((skill) => (
            <Link
              key={skill.slug}
              href={`/skills/${encodeURIComponent(skill.slug)}`}
              className={styles.featureCard}
              style={{ display: "block", textDecoration: "none" }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: "var(--space-2)",
                }}
              >
                <span
                  style={{
                    fontSize: "10px",
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: TIER_COLORS[skill.tier],
                    padding: "2px 7px",
                    background: `${TIER_COLORS[skill.tier]}15`,
                    borderRadius: "999px",
                    border: `1px solid ${TIER_COLORS[skill.tier]}30`,
                  }}
                >
                  Tier {skill.tier} · {TIER_NAMES[skill.tier]}
                </span>
              </div>
              <div className={styles.featureCardTitle}>{skill.name}</div>
              <div
                style={{
                  fontSize: "var(--text-xs)",
                  color: "var(--text-tertiary)",
                  marginBottom: "var(--space-2)",
                }}
              >
                {skill.vertical}
              </div>
              <div className={styles.featureCardDesc}>Open registry details <ArrowRight size={12} /></div>
            </Link>
          ))
        )}
      </div>

      <Callout type="tip">
        Inspect any skill in detail with{" "}
        <code className={styles.inlineCode}>
          skillos inspect &lt;slug&gt;
        </code>
        — shows the full SDS manifest, tier requirements, and tool surface
        before you activate anything.
      </Callout>

      <button
        className={styles.ctaPrimary}
        onClick={onDone}
        style={{ marginTop: "var(--space-2)" }}
        id="chapter-registry-done"
      >
        Mark complete &amp; continue <CaretRight size={14} weight="bold" />
      </button>
    </>
  );
}

/* ── Chapter 3 — Activate ─────────────────────────────────────────────────── */

type AiClient = "claude" | "antigravity" | "cursor" | "windsurf" | "zed";

const CLIENT_INFO: Record<
  AiClient,
  { label: string; config: string; configPath: string }
> = {
  claude: {
    label: "Claude Desktop",
    configPath: "Settings → Connectors → Add Custom Connector",
    config: `<span class="${styles.configKey}">URL</span>: <span class="${styles.configStr}">https://founderskillos.xyz/api/mcp</span>
<span class="${styles.configKey}">Authentication</span>: <span class="${styles.configStr}">Sign in when needed</span>
<span class="${styles.configKey}">Provider</span>: <span class="${styles.configStr}">SkillOS Labs Inc</span>`,
  },
  antigravity: {
    label: "Antigravity / Gemini",
    configPath: "~/.gemini/antigravity-ide/mcp_config.json",
    config: `{
  <span class="${styles.configKey}">"mcpServers"</span>: {
    <span class="${styles.configKey}">"skillos"</span>: {
      <span class="${styles.configKey}">"url"</span>: <span class="${styles.configStr}">"https://founderskillos.xyz/api/mcp"</span>,
      <span class="${styles.configKey}">"headers"</span>: {
        <span class="${styles.configKey}">"Authorization"</span>: <span class="${styles.configStr}">"Bearer \${env:SKILLOS_API_KEY}"</span>
      }
    }
  }
}`,
  },
  cursor: {
    label: "Cursor",
    configPath: "~/.cursor/mcp.json",
    config: `{
  <span class="${styles.configKey}">"mcpServers"</span>: {
    <span class="${styles.configKey}">"skillos"</span>: {
      <span class="${styles.configKey}">"url"</span>: <span class="${styles.configStr}">"https://founderskillos.xyz/api/mcp"</span>,
      <span class="${styles.configKey}">"headers"</span>: {
        <span class="${styles.configKey}">"Authorization"</span>: <span class="${styles.configStr}">"Bearer \${env:SKILLOS_API_KEY}"</span>
      }
    }
  }
}`,
  },
  windsurf: {
    label: "Windsurf",
    configPath: "~/.codeium/windsurf/mcp_config.json",
    config: `{
  <span class="${styles.configKey}">"mcpServers"</span>: {
    <span class="${styles.configKey}">"skillos"</span>: {
      <span class="${styles.configKey}">"serverUrl"</span>: <span class="${styles.configStr}">"https://founderskillos.xyz/api/mcp"</span>,
      <span class="${styles.configKey}">"headers"</span>: {
        <span class="${styles.configKey}">"Authorization"</span>: <span class="${styles.configStr}">"Bearer \${env:SKILLOS_API_KEY}"</span>
      }
    }
  }
}`,
  },
  zed: {
    label: "Zed Editor",
    configPath: "~/.config/zed/settings.json",
    config: `{
  <span class="${styles.configKey}">"context_servers"</span>: {
    <span class="${styles.configKey}">"skillos"</span>: {
      <span class="${styles.configKey}">"url"</span>: <span class="${styles.configStr}">"https://founderskillos.xyz/api/mcp"</span>,
      <span class="${styles.configKey}">"headers"</span>: {
        <span class="${styles.configKey}">"Authorization"</span>: <span class="${styles.configStr}">"Bearer \${env:SKILLOS_API_KEY}"</span>
      }
    }
  }
}`,
  },
};

function ChapterActivate({ onDone }: { onDone: () => void }) {
  const [client, setClient] = useState<AiClient>("claude");
  const info = CLIENT_INFO[client];

  return (
    <>
      <p
        className={styles.stepDesc}
        style={{ marginBottom: "var(--space-6)" }}
      >
        SkillOS now uses a remote API that requires authentication. First, get your API key from{" "}
        <a href="https://founderskillos.xyz/dashboard/api-keys" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)", textDecoration: "underline" }}>
          founderskillos.xyz/dashboard/api-keys
        </a>,
        then set the SKILLOS_API_KEY environment variable. Pick your client below to see the correct configuration.
      </p>

      {/* Auto-install path */}
      <TerminalBlock
        label="run in your terminal"
        copyText="skillos install"
        lines={[
          { type: "comment", text: "Run this on the device where your AI client is installed" },
          { type: "cmd", text: "skillos install" },
        ]}
      />

      <Callout type="info">
        This page does not detect or configure software on your device. The CLI prints the clients it finds
        and reports each configuration update. Prefer manual setup? Select your client below and paste the JSON
        into its config file.
      </Callout>

      {/* Tab selector */}
      <div className={styles.tabList} role="tablist" aria-label="AI client selector">
        {(["claude", "antigravity", "cursor", "windsurf", "zed"] as AiClient[]).map((c) => (
          <button
            key={c}
            role="tab"
            aria-selected={client === c}
            className={`${styles.tabBtn} ${client === c ? styles.tabActive : ""}`}
            onClick={() => setClient(c)}
            id={`tab-${c}`}
          >
            {CLIENT_INFO[c].label}
          </button>
        ))}
      </div>

      <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginBottom: "var(--space-3)" }}>
        Config file:{" "}
        <code className={styles.inlineCode}>{info.configPath}</code>
      </p>

      <ConfigBlock json={info.config} />

      <Callout type="tip">
        After pasting, fully quit and reopen your AI client. MCP servers are
        loaded at startup — a simple window close is not enough.
      </Callout>

      <div className={styles.steps} style={{ marginTop: "var(--space-6)" }}>
        {[
          {
            title: "Run skillos install",
            desc: "Or paste the JSON config manually for your chosen client.",
          },
          {
            title: "Restart the AI client",
            desc: "Antigravity, Claude Desktop, Cursor, Windsurf, and Zed all load MCP servers at startup.",
          },
          {
            title: "Open a new conversation",
            desc: 'In your AI client (e.g. Antigravity MCP config, or Claude Settings → MCP Servers), verify "SkillOS Labs Inc" is listed.',
          },
          {
            title: "Try a skill",
            desc: 'Ask: "Activate a skill from the registry" or invoke @skillos in your IDE.',
          },
        ].map((s, i) => (
          <div key={i} className={styles.step}>
            <span className={styles.stepNum}>{i + 1}</span>
            <div className={styles.stepBody}>
              <div className={styles.stepTitle}>{s.title}</div>
              <div className={styles.stepDesc}>{s.desc}</div>
            </div>
          </div>
        ))}
      </div>

      <button
        className={styles.ctaPrimary}
        onClick={onDone}
        style={{ marginTop: "var(--space-6)" }}
        id="chapter-activate-done"
      >
        Mark complete &amp; continue <CaretRight size={14} weight="bold" />
      </button>
    </>
  );
}

/* ── Chapter 4 — Connectors ───────────────────────────────────────────────── */

function ChapterConnectors({ onDone }: { onDone: () => void }) {
  const { state: connectorState, retry } = useApiCatalog({
    endpoint: "/api/connectors",
    catalogName: "connector catalog",
    credentials: "same-origin",
    parse: parsePublicConnectorCatalogResponse,
  });
  const connectors = connectorState.status === "loaded" ? connectorState.items : [];
  const terminalLines: TermLine[] = [
    { type: "cmd", text: "skillos connectors list" },
    { type: "output", text: "Fetching the live connector catalog …" },
    { type: "output", text: "" },
  ];

  if (connectorState.status === "loading") {
    terminalLines.push({ type: "comment", text: "Loading current connector metadata and account state…" });
  } else if (connectorState.status === "error") {
    terminalLines.push({ type: "output", text: "Unable to load the current connector response." });
  } else if (connectors.length === 0) {
    terminalLines.push({ type: "output", text: "No connectors are listed by this environment." });
  } else {
    terminalLines.push({
      type: "success",
      text: `Loaded ${connectors.length} connectors from the live platform catalog`,
    });
    for (const connector of connectors.slice(0, CONNECTOR_SAMPLE_LIMIT)) {
      const connectionLabel = connector.connectionStatus === "connected"
        ? "connected"
        : connector.connectionStatus === "not_connected"
          ? "not connected"
          : "status unknown";
      terminalLines.push({
        type: "output",
        text: `  ${connector.slug.padEnd(CLI_CONNECTOR_NAME_COLUMN_WIDTH)} ${connectionLabel}  (${connector.category})`,
      });
    }
    if (connectors.length > CONNECTOR_SAMPLE_LIMIT) {
      terminalLines.push({
        type: "output",
        text: `  … ${connectors.length - CONNECTOR_SAMPLE_LIMIT} more connectors`,
      });
    }
  }

  const exampleConnector = connectors.find(
    (connector) => connector.status === "active" && connector.authType.toLowerCase() !== "oauth2",
  );

  return (
    <>
      <p
        className={styles.stepDesc}
        style={{ marginBottom: "var(--space-6)" }}
      >
        Connectors give skills access to external data sources. The list and connection state below come
        from the current platform catalog and your signed-in account, when available.
      </p>

      <TerminalBlock label="live connector catalog" copyText="skillos connectors list" lines={terminalLines} />

      {connectorState.status === "loading" && (
        <p role="status" aria-live="polite" className={styles.stepDesc}>
          Loading connector catalog…
        </p>
      )}

      {connectorState.status === "error" && (
        <div role="alert" className={styles.callout} style={{ marginBottom: "var(--space-4)" }}>
          <Warning size={18} weight="duotone" />
          <div>
            <p>{connectorState.message}</p>
            <button
              type="button"
              className={styles.ctaSecondary}
              onClick={retry}
              style={{ marginTop: "var(--space-2)" }}
            >
              Retry loading connectors
            </button>
          </div>
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
          gap: "var(--space-3)",
          marginBottom: "var(--space-6)",
        }}
      >
        {connectorState.status === "loading" || connectorState.status === "error" ? null : connectors.length === 0 ? (
          <p role="status" className={styles.stepDesc} style={{ gridColumn: "1/-1", textAlign: "center" }}>
            No connectors are currently listed in this environment.
          </p>
        ) : connectors.map((connector) => (
          <Link
            key={connector.slug}
            href={`/connectors#connector-${encodeURIComponent(connector.slug)}`}
            className={styles.featureCard}
            style={{ display: "block", textDecoration: "none" }}
          >
            <div
              style={{
                fontSize: "1.75rem",
                marginBottom: "var(--space-3)",
                lineHeight: 1,
              }}
            >
              <Plug size={28} weight="duotone" style={{ color: "var(--accent)" }} />
            </div>
            <div className={styles.featureCardTitle}>{connector.name}</div>
            <div
              style={{
                fontSize: "var(--text-xs)",
                color: "var(--text-tertiary)",
                marginBottom: "var(--space-2)",
              }}
            >
              {connector.oauthScopes ? `Scopes: ${connector.oauthScopes}` : `Auth type: ${connector.authType}`}
            </div>
            <div className={styles.featureCardDesc}>
              {connector.description || "Open connector settings to review configuration details."}
              <br />
              Category: {connector.category} · Region: {connector.region}
              <br />
              Availability: {connector.status.replace(/_/g, " ")} · Connection: {connector.connectionStatus.replace(/_/g, " ")}
            </div>
          </Link>
        ))}
      </div>

      <Callout type="info">
        When credential storage is configured, SkillOS encrypts saved connector secrets before persisting them.
        A saved credential is not proof that the provider accepted it. The CLI&apos;s test command reports whether
        a provider check ran or only a format check was possible.
      </Callout>

      {exampleConnector && (
        <>
          <TerminalBlock
            label="CLI account setup"
            copyText={`skillos connectors connect ${exampleConnector.slug}`}
            lines={[
              { type: "cmd", text: `skillos connectors connect ${exampleConnector.slug}` },
              { type: "comment", text: "Prints the account setup link; it does not store or test a credential." },
            ]}
          />
          <TerminalBlock
            label="CLI credential test"
            copyText={`skillos connectors test ${exampleConnector.slug}`}
            lines={[
              { type: "cmd", text: `skillos connectors test ${exampleConnector.slug}` },
              { type: "comment", text: "Requires a saved credential and full-scope API key; output identifies the verification level." },
            ]}
          />
        </>
      )}

      <button
        className={styles.ctaPrimary}
        onClick={onDone}
        style={{ marginTop: "var(--space-4)" }}
        id="chapter-connectors-done"
      >
        Mark complete &amp; continue <CaretRight size={14} weight="bold" />
      </button>
    </>
  );
}

/* ── Chapter 5 — Studio ───────────────────────────────────────────────────── */

function ChapterStudio({ onDone }: { onDone: () => void }) {
  return (
    <>
      <p
        className={styles.stepDesc}
        style={{ marginBottom: "var(--space-6)" }}
      >
        Skill Studio is the browser-based authoring environment. Skills are
        described in the Skill Definition Standard (SDS). The CLI checks the
        local file structure, required metadata, component content, declared
        tier boundaries, and configured risk signatures before submission.
      </p>

      <div className={styles.steps} style={{ marginBottom: "var(--space-8)" }}>
        {[
          {
            title: "Open Studio",
            desc: "Navigate to /studio and sign in. Existing contributors see their draft queue.",
          },
          {
            title: "Create a new skill",
            desc: 'Click "New Skill". Choose a vertical and tier. The editor pre-fills the SDS scaffold.',
          },
          {
            title: "Fill in the SDS fields",
            desc: "Name, slug, description, tier (0–4), tools, prompt template, and test assertions.",
          },
          {
            title: "Run validation",
            desc: 'Run `skillos validate <file>`. It checks YAML/frontmatter syntax, required metadata, the 13 SDS components, declared-tool tier rules, and known risk signatures. It does not run model-behavior tests or certify safety.',
          },
          {
            title: "Submit for review",
            desc: "Submissions enter the human review queue. Review status and notes are recorded; publication depends on the artifact type and the completed review path.",
          },
        ].map((s, i) => (
          <div key={i} className={styles.step}>
            <span className={styles.stepNum}>{i + 1}</span>
            <div className={styles.stepBody}>
              <div className={styles.stepTitle}>{s.title}</div>
              <div className={styles.stepDesc}>{s.desc}</div>
            </div>
          </div>
        ))}
      </div>

      <TerminalBlock
        label="shell — CLI alternative"
        copyText="skillos validate my-skill.sds.yml"
        lines={[
          { type: "comment", text: "Run local structural and static checks; the report is generated from this file" },
          { type: "cmd", text: "skillos validate my-skill.sds.yml" },
          { type: "comment", text: "Use --json for a machine-readable report. Passing local checks is not publication approval." },
        ]}
      />

      <Callout type="info">
        Skill visibility and access depend on the current submission and account configuration.
        The platform license parameters are pending legal approval; check the component license files before relying on licensing terms.
      </Callout>

      <div className={styles.featureGrid} style={{ marginBottom: "var(--space-6)" }}>
        {[
          {
            icon: <Wrench size={18} />,
            title: "SDS Validator",
            desc: "Local structure and declared-tier checks catch missing, duplicate, hollow, or invalid fields. Human review remains required.",
          },
          {
            icon: <Star size={18} />,
            title: "Tier rubric",
            desc: "Clear criteria for Tier 0–4. Reviewers apply the same rubric publicly.",
          },
          {
            icon: <Globe size={18} />,
            title: "Instant publish for eligible submissions",
            desc: "After human approval, eligible new database-backed skills appear in the registry without a redeploy. Updates to packaged registry skills still require a reviewed source change and deployment.",
          },
        ].map((f) => (
          <div key={f.title} className={styles.featureCard}>
            <div className={styles.featureCardIcon}>{f.icon}</div>
            <div className={styles.featureCardTitle}>{f.title}</div>
            <div className={styles.featureCardDesc}>{f.desc}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
        <Link href="/studio" className={styles.ctaPrimary} id="open-studio-cta">
          Open Skill Studio <ArrowRight size={14} weight="bold" />
        </Link>
        <button
          className={styles.ctaSecondary}
          onClick={onDone}
          id="chapter-studio-done"
        >
          Mark tutorial complete <CheckCircle size={14} weight="bold" />
        </button>
      </div>
    </>
  );
}

/* ── Completion Banner ────────────────────────────────────────────────────── */

function CompletionBanner() {
  return (
    <div
      style={{
        padding: "var(--space-10) var(--space-8)",
        background:
          "linear-gradient(135deg, rgba(232,96,31,0.08) 0%, rgba(232,96,31,0.03) 100%)",
        border: "1px solid var(--accent-border)",
        borderRadius: "var(--radius-xl)",
        textAlign: "center",
        marginTop: "var(--space-12)",
      }}
      role="status"
      aria-live="polite"
    >
      <div
        style={{
          width: 60,
          height: 60,
          borderRadius: "50%",
          background: "var(--accent-muted)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          margin: "0 auto var(--space-5)",
        }}
      >
        <CheckCircle size={30} weight="duotone" color="var(--accent)" />
      </div>
      <h2
        style={{
          fontFamily: "var(--font-display)",
          fontWeight: 400,
          fontSize: "clamp(1.6rem, 3vw, 2.2rem)",
          letterSpacing: "-0.02em",
          color: "var(--text-primary)",
          marginBottom: "var(--space-3)",
        }}
      >
        Tutorial complete
      </h2>
      <p
        style={{
          color: "var(--text-secondary)",
          fontSize: "var(--text-base)",
          lineHeight: 1.7,
          maxWidth: "46ch",
          margin: "0 auto var(--space-7)",
        }}
      >
        You&apos;ve installed the CLI, explored the registry, wired up your AI
        client, connected tools, and learned how to contribute. SkillOS Labs Inc is
        ready.
      </p>
      <div
        style={{
          display: "flex",
          gap: "var(--space-3)",
          justifyContent: "center",
          flexWrap: "wrap",
        }}
      >
        <Link href="/marketplace" className={styles.ctaPrimary} id="completion-marketplace">
          Browse Marketplace <ArrowRight size={14} weight="bold" />
        </Link>
        <Link href="/studio" className={styles.ctaSecondary} id="completion-studio">
          Open Studio
        </Link>
      </div>
    </div>
  );
}

/* ── Page ─────────────────────────────────────────────────────────────────── */

const CHAPTER_CONTENT: Record<
  string,
  React.ComponentType<{ onDone: () => void }>
> = {
  install: ChapterInstall,
  registry: ChapterRegistry,
  activate: ChapterActivate,
  connectors: ChapterConnectors,
  studio: ChapterStudio,
};

export default function GettingStartedPage() {
  const [done, setDone] = useState<Set<string>>(new Set());
  const chapterRefs = useRef<Record<string, HTMLElement | null>>({});

  const markDone = useCallback(
    (id: string) => {
      setDone((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      // Scroll to the next chapter
      const idx = CHAPTERS.findIndex((c) => c.id === id);
      if (idx < CHAPTERS.length - 1) {
        const nextId = CHAPTERS[idx + 1].id;
        setTimeout(() => {
          chapterRefs.current[nextId]?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 150);
      }
    },
    []
  );

  const progress = Math.round((done.size / CHAPTERS.length) * 100);
  const allDone = done.size === CHAPTERS.length;

  return (
    <div className="page-body">
      {/* ── Hero ── */}
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.heroEyebrow}>
            <Terminal size={12} weight="bold" />
            Interactive Tutorial
          </div>
          <h1 className={styles.heroTitle}>
            Get started with <em>SkillOS Labs Inc</em>
          </h1>
          <p className={styles.heroSub}>
            Five chapters. Thirty minutes. Go from a fresh machine to running
            domain-expert AI skills in Antigravity, Claude, Cursor, Windsurf, or Zed — with your
            own data sources connected.
          </p>
          <div className={styles.heroCtas}>
            <a href="#chapter-install" className={styles.ctaPrimary} id="hero-start">
              Start tutorial <ArrowRight size={14} weight="bold" />
            </a>
            <Link href="/marketplace" className={styles.ctaSecondary} id="hero-browse">
              Browse skills first
            </Link>
          </div>
        </div>
      </section>

      {/* ── Body ── */}
      <section style={{ padding: "var(--space-12) 0 var(--space-24)" }}>
        <div className="container">
          <div className={styles.docBody}>
            {/* ── Sidebar ── */}
            <aside className={styles.sidebar} aria-label="Tutorial chapters">
              <p className={styles.sidebarLabel}>Chapters</p>
              <ol className={styles.sidebarList}>
                {CHAPTERS.map((c) => (
                  <li
                    key={c.id}
                    className={`${styles.sidebarItem} ${done.has(c.id) ? styles.done : ""}`}
                  >
                    <a href={`#chapter-${c.id}`}>
                      <span className={styles.sidebarStep}>
                        {done.has(c.id) ? (
                          <Check size={10} weight="bold" />
                        ) : (
                          c.num
                        )}
                      </span>
                      {c.title}
                    </a>
                  </li>
                ))}
              </ol>
            </aside>

            {/* ── Main ── */}
            <div className={styles.main}>
              {/* Mobile TOC */}
              <nav className={styles.mobileToc} aria-label="Tutorial chapters (mobile)">
                {CHAPTERS.map((c) => (
                  <a key={c.id} href={`#chapter-${c.id}`} className={styles.mobileTocItem}>
                    {done.has(c.id) ? <Check size={11} weight="bold" /> : c.icon}
                    {c.title}
                  </a>
                ))}
              </nav>

              {/* Progress */}
              <div
                style={{ marginBottom: "var(--space-8)" }}
                aria-label={`Tutorial progress: ${progress}%`}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "var(--text-xs)",
                    color: "var(--text-tertiary)",
                    marginBottom: "var(--space-2)",
                    fontWeight: 600,
                  }}
                >
                  <span>Progress</span>
                  <span>{done.size}/{CHAPTERS.length} chapters complete</span>
                </div>
                <div className={styles.progressBar}>
                  <div
                    className={styles.progressFill}
                    style={{ width: `${progress}%` }}
                    role="progressbar"
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  />
                </div>
              </div>

              {/* Chapter list */}
              {CHAPTERS.map((chapter, idx) => {
                const ChapterBody = CHAPTER_CONTENT[chapter.id];
                return (
                  <React.Fragment key={chapter.id}>
                    <article
                      id={`chapter-${chapter.id}`}
                      className={styles.chapter}
                      ref={(el) => {
                        chapterRefs.current[chapter.id] = el;
                      }}
                    >
                      <header className={styles.chapterHeader}>
                        <div className={styles.chapterNum}>{chapter.num}</div>
                        <div className={styles.chapterMeta}>
                          <div className={styles.chapterEyebrow}>
                            {chapter.eyebrow}
                          </div>
                          <h2 className={styles.chapterTitle}>
                            {chapter.title}
                          </h2>
                          <p className={styles.chapterDesc}>{chapter.desc}</p>
                        </div>
                        {done.has(chapter.id) && (
                          <div className={styles.doneBadge}>
                            <Check size={11} weight="bold" />
                            Done
                          </div>
                        )}
                      </header>

                      <ChapterBody onDone={() => markDone(chapter.id)} />
                    </article>

                    {/* Connector between chapters */}
                    {idx < CHAPTERS.length - 1 && (
                      <div className={styles.connector}>
                        <div className={styles.connectorLine} />
                        <div className={styles.connectorDot} />
                        <div className={styles.connectorLine} />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}

              {/* Completion banner */}
              {allDone && <CompletionBanner />}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

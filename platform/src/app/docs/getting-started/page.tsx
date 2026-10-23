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

import React, { useState, useCallback, useRef, useEffect } from "react";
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
  GitMerge,
  NotionLogo,
  Kanban,
  SlackLogo,
  CheckSquareOffset,
  GoogleDriveLogo,
} from "@phosphor-icons/react";
import styles from "./GettingStarted.module.css";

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
        <code className={styles.inlineCode}>SkillOS Labs Inc</code> available globally.
      </p>

      <TerminalBlock
        label="shell"
        copyText="npm install -g skillos-cli"
        lines={[
          { type: "comment", text: "Install globally" },
          { type: "cmd", text: "npm install -g skillos-cli" },
          { type: "output", text: "" },
          { type: "output", text: "added 1 package in 3s" },
          { type: "success", text: "skillos-cli installed" },
        ]}
      />

      <TerminalBlock
        label="shell"
        copyText="SkillOS Labs Inc --version"
        lines={[
          { type: "comment", text: "Verify" },
          { type: "cmd", text: "SkillOS Labs Inc --version" },
          { type: "output", text: "1.2.0" },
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
            desc: "Works with Antigravity, Claude Desktop, Cursor, Windsurf, Zed, and 14+ MCP clients.",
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

const REGISTRY_SKILLS = [
  {
    slug: "senior-rails-engineer",
    name: "Senior Rails Engineer",
    tier: 2,
    vertical: "Software Engineering",
    desc: "Full Rails 7 expertise — generators, Hotwire, ActionCable, and deployment.",
  },
  {
    slug: "medical-triage-nurse",
    name: "Medical Triage Nurse",
    tier: 1,
    vertical: "Healthcare",
    desc: "Structured clinical reasoning for patient prioritisation workflows.",
  },
  {
    slug: "fintech-compliance",
    name: "Fintech Compliance Analyst",
    tier: 3,
    vertical: "Fintech",
    desc: "AML, KYC, GDPR, and PSD2 policy analysis with traceable citations.",
  },
  {
    slug: "ui-design-critic",
    name: "UI Design Critic",
    tier: 2,
    vertical: "Design",
    desc: "Heuristic evaluation, accessibility audits, and design system review.",
  },
  {
    slug: "devops-sre",
    name: "DevOps / SRE",
    tier: 3,
    vertical: "Software Engineering",
    desc: "Incident response playbooks, runbooks, and reliability engineering.",
  },
  {
    slug: "legal-contract",
    name: "Contract Analyst",
    tier: 1,
    vertical: "Legal",
    desc: "Clause extraction, risk scoring, and jurisdiction-aware summarisation.",
  },
];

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
  const filtered = REGISTRY_SKILLS.filter(
    (s) =>
      s.name.toLowerCase().includes(query.toLowerCase()) ||
      s.vertical.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <>
      <p
        className={styles.stepDesc}
        style={{ marginBottom: "var(--space-6)" }}
      >
        The SkillOS Labs Inc Registry is public. You can browse, search, and preview any
        skill without an account. Use the CLI or the web UI below.
      </p>

      <TerminalBlock
        label="shell"
        copyText="skillos list"
        lines={[
          { type: "cmd", text: "skillos list" },
          { type: "output", text: "Fetching registry from founderskillos.xyz …" },
          { type: "output", text: "" },
          { type: "output", text: "  senior-rails-engineer    tier:2  Software Engineering" },
          { type: "output", text: "  medical-triage-nurse     tier:1  Healthcare" },
          { type: "output", text: "  fintech-compliance       tier:3  Fintech" },
          { type: "output", text: "  … 51 more skills" },
          { type: "output", text: "" },
          { type: "success", text: "54 skills available" },
        ]}
      />

      <p
        className={styles.stepDesc}
        style={{ marginBottom: "var(--space-4)" }}
      >
        Or search interactively below — this mirrors the live registry:
      </p>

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
        {filtered.length === 0 ? (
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
              href={`/skills/${skill.slug}`}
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
              <div className={styles.featureCardDesc}>{skill.desc}</div>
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
        label="shell"
        copyText="skillos install"
        lines={[
          { type: "comment", text: "One command — auto-detects Claude, Antigravity, Cursor, Zed, Windsurf" },
          { type: "cmd", text: "skillos install" },
          { type: "output", text: "" },
          { type: "output", text: "  Detected: Claude Desktop, Antigravity, Cursor" },
          { type: "output", text: "  Writing MCP config…" },
          { type: "output", text: "" },
          { type: "success", text: "Installed for Claude Desktop" },
          { type: "success", text: "Installed for Antigravity" },
          { type: "success", text: "Installed for Cursor" },
          { type: "output", text: "" },
          { type: "output", text: "  Restart your AI client to load SkillOS Labs Inc tools." },
        ]}
      />

      <Callout type="info">
        Prefer manual config? Select your client below and paste the JSON
        directly into your config file.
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
            desc: 'Ask: "Activate the senior-rails-engineer skill" or invoke @skillos in your IDE.',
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

const CONNECTORS: Array<{ name: string; icon: React.ReactNode; scope: string; use: string }> = [
  {
    name: "GitHub",
    icon: <GitMerge size={28} weight="duotone" style={{ color: "var(--accent)" }} />,
    scope: "repo, issues, pull requests",
    use: "Code review, PR summaries, issue triage",
  },
  {
    name: "Notion",
    icon: <NotionLogo size={28} weight="duotone" style={{ color: "var(--accent)" }} />,
    scope: "pages, databases",
    use: "Knowledge search, page drafting, database queries",
  },
  {
    name: "Jira",
    icon: <Kanban size={28} weight="duotone" style={{ color: "var(--accent)" }} />,
    scope: "projects, issues, sprints",
    use: "Sprint planning, ticket creation, velocity tracking",
  },
  {
    name: "Slack",
    icon: <SlackLogo size={28} weight="duotone" style={{ color: "var(--accent)" }} />,
    scope: "channels, messages (read)",
    use: "Thread summarisation, decision archaeology",
  },
  {
    name: "Linear",
    icon: <CheckSquareOffset size={28} weight="duotone" style={{ color: "var(--accent)" }} />,
    scope: "issues, teams, cycles",
    use: "Issue management, roadmap queries",
  },
  {
    name: "Google Drive",
    icon: <GoogleDriveLogo size={28} weight="duotone" style={{ color: "var(--accent)" }} />,
    scope: "files, sheets (read/write)",
    use: "Document retrieval, spreadsheet analysis",
  },
];

function ChapterConnectors({ onDone }: { onDone: () => void }) {
  return (
    <>
      <p
        className={styles.stepDesc}
        style={{ marginBottom: "var(--space-6)" }}
      >
        Connectors give skills access to your real-world data sources. They use
        OAuth 2.0 — SkillOS Labs Inc never stores your credentials. Authorization is
        scoped to exactly what each skill needs.
      </p>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
          gap: "var(--space-3)",
          marginBottom: "var(--space-6)",
        }}
      >
        {CONNECTORS.map((c) => (
          <Link
            key={c.name}
            href="/connectors"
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
              {c.icon}
            </div>
            <div className={styles.featureCardTitle}>{c.name}</div>
            <div
              style={{
                fontSize: "var(--text-xs)",
                color: "var(--text-tertiary)",
                marginBottom: "var(--space-2)",
              }}
            >
              Scope: {c.scope}
            </div>
            <div className={styles.featureCardDesc}>{c.use}</div>
          </Link>
        ))}
      </div>

      <Callout type="warn">
        Connector access tokens are stored encrypted per-user in the SkillOS Labs Inc
        vault. They are never written to your local filesystem or sent to any
        third party other than the connector&apos;s own API.
      </Callout>

      <TerminalBlock
        label="shell"
        copyText="skillos connectors list"
        lines={[
          { type: "cmd", text: "skillos connectors list" },
          { type: "output", text: "" },
          { type: "output", text: "  github      ● connected  (repo, issues)" },
          { type: "output", text: "  notion      ○ not connected" },
          { type: "output", text: "  jira        ○ not connected" },
        ]}
      />

      <TerminalBlock
        label="shell"
        copyText="skillos connectors connect notion"
        lines={[
          { type: "cmd", text: "skillos connectors connect notion" },
          { type: "output", text: "  Opening browser for OAuth …" },
          { type: "output", text: "  Waiting for authorization …" },
          { type: "success", text: "Notion connected — scope: pages, databases" },
        ]}
      />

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
        described in the Skill Definition Schema (SDS) — a structured YAML
        format that encodes tier, tools, prompt templates, and admission tests.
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
            desc: 'Hit "Validate". The SDS validator checks schema, admission tests, and tier compliance.',
          },
          {
            title: "Submit for review",
            desc: "Governance picks it up. You&apos;ll receive feedback within 48 h. Approved skills go live immediately.",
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
          { type: "comment", text: "Validate a local SDS file before submitting" },
          { type: "cmd", text: "skillos validate my-skill.sds.yml" },
          { type: "output", text: "" },
          { type: "output", text: "  ✓ schema valid" },
          { type: "output", text: "  ✓ tier requirements satisfied" },
          { type: "output", text: "  ✓ all 3 admission tests passed" },
          { type: "output", text: "" },
          { type: "success", text: "Skill is ready to submit" },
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
            desc: "Schema + semantic validation catches errors before submission.",
          },
          {
            icon: <Star size={18} />,
            title: "Tier rubric",
            desc: "Clear criteria for Tier 0–4. Reviewers apply the same rubric publicly.",
          },
          {
            icon: <Globe size={18} />,
            title: "Instant publish",
            desc: "Approved skills appear in the registry within minutes — no redeploy needed.",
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

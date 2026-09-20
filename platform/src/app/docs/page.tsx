import type { Metadata } from "next";
import Link from "next/link";
import {
  Terminal,
  Package,
  BookOpen,
  Plugs,
  ArrowRight,
  Clock,
  CheckCircle,
  GraduationCap,
  Code,
  TreeStructure,
  Lightning,
} from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "Documentation — SkillOS",
  description:
    "Complete reference for the SkillOS platform: CLI, SDK, Skill Definition Standard, MCP integration, and getting started guides.",
  openGraph: {
    title: "SkillOS Documentation",
    description:
      "Everything you need to install, integrate, build, and publish with SkillOS.",
    type: "website",
  },
};

/* ── Doc sections ─────────────────────────────────────────────────────────── */

const DOCS = [
  {
    href: "/docs/getting-started",
    icon: <GraduationCap size={24} weight="duotone" />,
    badge: "Interactive",
    badgeColor: "#22C55E",
    title: "Getting Started",
    desc: "Five-chapter interactive tutorial. Install the CLI, browse the registry, activate skills in Claude or Cursor, connect your tools, and publish your first skill. ~30 min.",
    time: "30 min",
    id: "doc-getting-started",
  },
  {
    href: "/docs/cli",
    icon: <Terminal size={24} weight="duotone" />,
    badge: "Reference",
    badgeColor: "#3B82F6",
    title: "CLI Reference",
    desc: "Every command in the skillos-cli package: install, list, inspect, validate, serve, doctor, connectors. Flags, exit codes, and examples.",
    time: "Reference",
    id: "doc-cli",
  },
  {
    href: "/docs/sdk",
    icon: <Code size={24} weight="duotone" />,
    badge: "Reference",
    badgeColor: "#3B82F6",
    title: "SDK Guide",
    desc: "The SkillOSClient TypeScript SDK — all 8 methods: activateSkill, listSkills, createWorkflow, runWorkflow, getProjectMemory, ingestKnowledge, getDecisionSummary, checkEntitlement.",
    time: "Reference",
    id: "doc-sdk",
  },
  {
    href: "/docs/sds",
    icon: <TreeStructure size={24} weight="duotone" />,
    badge: "Standard",
    badgeColor: "#A78BFA",
    title: "Skill Definition Standard",
    desc: "The 13-component SDS v1.1 specification that governs every skill in the registry. Tier rubric, admission gates, frontmatter schema, validation records.",
    time: "Spec",
    id: "doc-sds",
  },
  {
    href: "/docs/mcp",
    icon: <Plugs size={24} weight="duotone" />,
    badge: "Integration",
    badgeColor: "#F59E0B",
    title: "MCP Integration",
    desc: "Model Context Protocol deep-dive: runtime architecture, tool surface (8 tools), JSON-RPC 2.0 handshake, stdio vs HTTP transport, and client config examples.",
    time: "Reference",
    id: "doc-mcp",
  },
];

const QUICK_LINKS = [
  { label: "npx -y skillos-mcp-server", desc: "Run the MCP runtime", href: "/docs/mcp" },
  { label: "npm install -g skillos-cli", desc: "Install the CLI globally", href: "/docs/cli" },
  { label: "skillos install", desc: "Auto-configure your AI client", href: "/docs/getting-started#chapter-activate" },
  { label: "skillos validate skill.sds.yml", desc: "Validate an SDS file locally", href: "/docs/sds" },
];

/* ── Page ─────────────────────────────────────────────────────────────────── */

export default function DocsIndexPage() {
  return (
    <div className="page-body">
      {/* ── Hero ── */}
      <section
        style={{
          padding: "var(--space-16) 0 var(--space-12)",
          borderBottom: "1px solid var(--border-subtle)",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse 60% 50% at 50% 0%, rgba(232,96,31,0.07) 0%, transparent 70%)",
            pointerEvents: "none",
          }}
          aria-hidden="true"
        />
        <div className="container">
          <span className="overline">Documentation</span>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 400,
              fontSize: "clamp(2.4rem, 5.5vw, 4rem)",
              letterSpacing: "-0.02em",
              lineHeight: 1.08,
              color: "var(--text-primary)",
              marginTop: "var(--space-4)",
              marginBottom: "var(--space-5)",
              maxWidth: "20ch",
            }}
          >
            Everything you need to build with{" "}
            <em style={{ color: "var(--accent)", fontStyle: "italic" }}>
              SkillOS
            </em>
          </h1>
          <p
            style={{
              fontSize: "var(--text-lg)",
              color: "var(--text-secondary)",
              lineHeight: 1.72,
              maxWidth: "54ch",
              marginBottom: "var(--space-8)",
            }}
          >
            Reference docs, integration guides, and interactive tutorials for the
            CLI, SDK, MCP runtime, and Skill Definition Standard.
          </p>

          {/* Quick commands */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
              gap: "var(--space-3)",
            }}
          >
            {QUICK_LINKS.map((q) => (
              <Link
                key={q.label}
                href={q.href}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "var(--space-1)",
                  padding: "var(--space-3) var(--space-4)",
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderLeft: "3px solid var(--accent)",
                  borderRadius: "var(--radius-md)",
                  textDecoration: "none",
                  transition: "box-shadow 0.15s, border-color 0.15s",
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLElement).style.boxShadow =
                    "0 2px 12px rgba(232,96,31,0.1)";
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLElement).style.boxShadow = "none";
                }}
              >
                <code
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "var(--text-sm)",
                    color: "var(--accent)",
                    fontWeight: 600,
                  }}
                >
                  {q.label}
                </code>
                <span
                  style={{
                    fontSize: "var(--text-xs)",
                    color: "var(--text-tertiary)",
                  }}
                >
                  {q.desc}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── Doc cards ── */}
      <section style={{ padding: "var(--space-14) 0 var(--space-24)" }}>
        <div className="container">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
              gap: "var(--space-5)",
            }}
          >
            {DOCS.map((doc) => (
              <Link
                key={doc.href}
                href={doc.href}
                id={doc.id}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "var(--space-4)",
                  padding: "var(--space-6)",
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--radius-xl)",
                  textDecoration: "none",
                  transition:
                    "border-color 0.18s, box-shadow 0.18s, transform 0.18s",
                  position: "relative",
                  overflow: "hidden",
                }}
                onMouseEnter={(e) => {
                  const el = e.currentTarget as HTMLElement;
                  el.style.borderColor = "var(--accent-border)";
                  el.style.boxShadow = "0 4px 24px rgba(232,96,31,0.09)";
                  el.style.transform = "translateY(-2px)";
                }}
                onMouseLeave={(e) => {
                  const el = e.currentTarget as HTMLElement;
                  el.style.borderColor = "var(--border-subtle)";
                  el.style.boxShadow = "none";
                  el.style.transform = "translateY(0)";
                }}
              >
                {/* Icon + badge row */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                  }}
                >
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: "var(--radius-lg)",
                      background: "var(--accent-muted)",
                      color: "var(--accent)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {doc.icon}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "var(--space-3)",
                    }}
                  >
                    <span
                      style={{
                        fontSize: "10px",
                        fontWeight: 700,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: doc.badgeColor,
                        padding: "2px 8px",
                        background: `${doc.badgeColor}15`,
                        borderRadius: "999px",
                        border: `1px solid ${doc.badgeColor}30`,
                      }}
                    >
                      {doc.badge}
                    </span>
                  </div>
                </div>

                {/* Title + desc */}
                <div style={{ flex: 1 }}>
                  <h2
                    style={{
                      fontFamily: "var(--font-display)",
                      fontWeight: 400,
                      fontSize: "var(--text-xl)",
                      letterSpacing: "-0.01em",
                      color: "var(--text-primary)",
                      marginBottom: "var(--space-2)",
                    }}
                  >
                    {doc.title}
                  </h2>
                  <p
                    style={{
                      fontSize: "var(--text-sm)",
                      color: "var(--text-secondary)",
                      lineHeight: 1.65,
                    }}
                  >
                    {doc.desc}
                  </p>
                </div>

                {/* Footer */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingTop: "var(--space-3)",
                    borderTop: "1px solid var(--border-subtle)",
                  }}
                >
                  <span
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "var(--space-1)",
                      fontSize: "var(--text-xs)",
                      color: "var(--text-tertiary)",
                    }}
                  >
                    <Clock size={12} />
                    {doc.time}
                  </span>
                  <span
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "var(--space-1)",
                      fontSize: "var(--text-xs)",
                      fontWeight: 650,
                      color: "var(--accent)",
                    }}
                  >
                    Read <ArrowRight size={12} weight="bold" />
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {/* Bottom CTA */}
          <div
            style={{
              marginTop: "var(--space-16)",
              padding: "var(--space-8) var(--space-8)",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderTop: "3px solid var(--accent)",
              borderRadius: "var(--radius-xl)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "var(--space-6)",
              flexWrap: "wrap",
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  marginBottom: "var(--space-2)",
                  fontSize: "var(--text-xs)",
                  fontWeight: 700,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: "var(--text-tertiary)",
                }}
              >
                <CheckCircle size={13} weight="fill" color="var(--accent)" />
                Open Standard
              </div>
              <p
                style={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 400,
                  fontSize: "var(--text-xl)",
                  letterSpacing: "-0.01em",
                  color: "var(--text-primary)",
                  marginBottom: "var(--space-2)",
                }}
              >
                Missing something? Contribute to the docs.
              </p>
              <p
                style={{
                  fontSize: "var(--text-sm)",
                  color: "var(--text-secondary)",
                }}
              >
                Documentation improvements are welcome via GitHub pull requests.
              </p>
            </div>
            <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
              <Link
                href="https://github.com/Joshanihub/SkillOS"
                id="docs-github-link"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  padding: "var(--space-3) var(--space-5)",
                  background: "var(--accent)",
                  color: "#fff",
                  fontWeight: 650,
                  fontSize: "var(--text-sm)",
                  borderRadius: "var(--radius-md)",
                  textDecoration: "none",
                  transition: "background 0.15s",
                }}
              >
                <Package size={14} weight="bold" />
                View on GitHub
              </Link>
              <Link
                href="/docs/getting-started"
                id="docs-tutorial-link"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  padding: "var(--space-3) var(--space-5)",
                  background: "transparent",
                  color: "var(--text-primary)",
                  fontWeight: 600,
                  fontSize: "var(--text-sm)",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-default)",
                  textDecoration: "none",
                  transition: "border-color 0.15s, background 0.15s",
                }}
              >
                <BookOpen size={14} weight="duotone" />
                Start Tutorial
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

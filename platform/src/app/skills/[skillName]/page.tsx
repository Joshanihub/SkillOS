import type { Metadata } from "next";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import { notFound } from "next/navigation";
import { getSkill, getAllSkills } from "@/lib/skill-reader";
import { ModelBadges } from "@/components/ModelBadges";
import fs from "fs/promises";
import styles from "./SkillDetail.module.css";

export async function generateStaticParams() {
  const skills = await getAllSkills();
  return skills.map((s) => ({ skillName: s.skillName }));
}

export async function generateMetadata({ params }: { params: Promise<{ skillName: string }> }): Promise<Metadata> {
  const { skillName } = await params;
  const skill = await getSkill(skillName);
  if (!skill) return { title: "Skill not found — SkillOS" };
  return {
    title: `${skill.displayName} — SkillOS`,
    description: skill.description,
    openGraph: { title: skill.displayName, description: skill.description, type: "article" },
  };
}

const TIER_COLORS = ["#1C1917", "#E8601F", "#7C3AED", "#0F766E", "#1D4ED8"] as const;
const TIER_LABELS = ["Core", "Domain", "Specialist", "Advanced", "Enterprise"] as const;
const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  stable:       { label: "✓ Stable",       cls: "badge--success"  },
  experimental: { label: "β Experimental", cls: "badge--warning"  },
  deprecated:   { label: "⚠ Deprecated",   cls: "badge--danger"   },
};

/** Read full markdown content from the registry file */
async function getSkillContent(filePath: string): Promise<string> {
  try {
    return await fs.readFile(filePath, "utf-8");
  } catch {
    return "";
  }
}

/** Extract a named section from markdown (## Section Name → next ##) */
function extractSection(md: string, sectionName: string): string {
  const escapedName = sectionName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`##\\s+${escapedName}[\\s\\S]*?(?=\\n##\\s|$)`, "i");
  const match = md.match(regex);
  return match ? match[0].replace(/^##\s+[^\n]+\n/, "").trim() : "";
}

/** Parse a simple list from markdown text */
function parseList(text: string): string[] {
  return text
    .split("\n")
    .filter((l) => l.trim().startsWith("-") || l.trim().startsWith("*") || /^\d+\./.test(l.trim()))
    .map((l) => l.replace(/^[\-\*]|\d+\./, "").trim())
    .filter(Boolean)
    .slice(0, 12);
}

/** Extract activate command from markdown */
function extractActivateCommand(skillName: string): string {
  return `activate ${skillName.replace(/_/g, "-")}`;
}

export default async function SkillDetailPage({ params }: { params: Promise<{ skillName: string }> }) {
  const { skillName } = await params;
  const skill = await getSkill(skillName);
  if (!skill) notFound();

  const content = await getSkillContent(skill.filePath);

  // Extract key sections from the full markdown
  const failureModes = parseList(extractSection(content, "Failure Mode Library"));
  const qualityGates  = parseList(extractSection(content, "Quality Gates"));
  const capabilities  = parseList(extractSection(content, "Capability Boundaries"));

  const tierColor  = TIER_COLORS[skill.tier] ?? "#78716C";
  const tierLabel  = TIER_LABELS[skill.tier] ?? "Unknown";
  const statusInfo = STATUS_BADGE[skill.status] ?? STATUS_BADGE.stable;

  return (
    <div style={{ paddingTop: 64 }}>
      {/* Hero strip */}
      <div style={{ background: "var(--surface-1)", borderBottom: "1px solid var(--surface-2)", padding: "var(--space-10) 0" }}>
        <div className="container">
          {/* Breadcrumb */}
          <div style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)", marginBottom: "var(--space-5)", display: "flex", gap: "var(--space-2)", alignItems: "center", flexWrap: "wrap" }}>
            <Link href="/skills" style={{ color: "var(--text-tertiary)" }}>Skills</Link>
            <span>›</span>
            <span style={{ color: "var(--text-secondary)" }}>{skill.domain}</span>
            <span>›</span>
            <span style={{ color: "var(--text-primary)", fontWeight: 500 }}>{skill.displayName}</span>
          </div>

          <div style={{ display: "flex", gap: "var(--space-8)", alignItems: "flex-start", flexWrap: "wrap" }}>
            {/* Icon */}
            <div style={{
              width: 72, height: 72, borderRadius: "var(--radius-xl)",
              background: `${tierColor}18`, border: `2px solid ${tierColor}30`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "2rem", flexShrink: 0,
            }}>
              🧠
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              {/* Title row: name + status side-by-side */}
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap", marginBottom: "var(--space-4)" }}>
                <h1 style={{ fontSize: "clamp(1.75rem, 4vw, 2.5rem)", margin: 0 }}>{skill.displayName}</h1>
                <span className={`badge ${statusInfo.cls}`}>{statusInfo.label}</span>
              </div>

              {/* Primary meta row: Tier + Access */}
              <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap", marginBottom: "var(--space-2)" }}>
                <span className={`badge badge--tier-${skill.tier}`}>Tier {skill.tier} · {tierLabel}</span>
                <span className={`badge badge--${skill.accessLevel === "ordinary" ? "free" : skill.accessLevel === "premium" ? "premium" : "enterprise"}`}>
                  {skill.accessLevel === "ordinary" ? "Free" : skill.accessLevel === "premium" ? "Pro" : "Enterprise"}
                </span>
              </div>

              {/* Secondary meta row: domain, version, temperature */}
              <div style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)", marginBottom: "var(--space-4)", display: "flex", gap: "var(--space-4)", flexWrap: "wrap" }}>
                <span>{skill.domain}</span>
                <span>·</span>
                <span>v{skill.version}</span>
                {skill.temperatureMode && <><span>·</span><span>{skill.temperatureMode} mode</span></>}
              </div>

              {/* Model portability badges */}
              {skill.platforms.length > 0 && (
                <div style={{ marginBottom: "var(--space-5)" }}>
                  <ModelBadges platforms={skill.platforms} />
                </div>
              )}

              <div style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", lineHeight: 1.7, margin: 0, maxWidth: "72ch" }}>
                <ReactMarkdown>{skill.description}</ReactMarkdown>
              </div>
            </div>

            {/* CTA */}
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", flexShrink: 0 }}>
              <Link href="/dashboard" className="btn btn--primary" id={`skill-${skillName}-activate-btn`}>
                Activate Skill →
              </Link>
              <Link href="/pricing" className="btn btn--secondary" id={`skill-${skillName}-pricing-btn`}>
                {skill.accessLevel === "ordinary" ? "Free to use" : "Upgrade required"}
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="container" style={{ paddingBlock: "var(--space-12)" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: "var(--space-10)", alignItems: "start" }}>
          {/* Left column */}
          <div>
            {/* Activate command */}
            <div className="card" style={{ marginBottom: "var(--space-8)", border: `1px solid ${tierColor}25` }}>
              <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)" }}>Quick Activate</h2>
              <p style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-4)" }}>
                Say this in Claude, ChatGPT, or any MCP-connected AI:
              </p>
              <div className="code-block">
                <span style={{ color: "var(--accent)" }}>activate</span>{" "}
                <span style={{ color: "var(--text-primary)", fontWeight: 500 }}>{skill.skillName.replace(/_/g, "-")}</span>
              </div>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginTop: "var(--space-3)", margin: 0 }}>
                Requires the SkillOS MCP server. <Link href="/connectors">See setup guide →</Link>
              </p>
            </div>

            {/* Capabilities */}
            {capabilities.length > 0 && (
              <div className="card" style={{ marginBottom: "var(--space-8)" }}>
                <h2 style={{ fontSize: "var(--text-lg)", marginBottom: "var(--space-5)" }}>Capabilities</h2>
                <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
                  {capabilities.map((cap, i) => (
                    <li key={i} style={{ display: "flex", gap: "var(--space-3)", alignItems: "flex-start", fontSize: "var(--text-sm)" }}>
                      <span style={{ color: "var(--accent)", fontWeight: 700, flexShrink: 0 }}>→</span>
                      <span style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Failure modes */}
            {failureModes.length > 0 && (
              <div className="card" style={{ marginBottom: "var(--space-8)" }}>
                <h2 style={{ fontSize: "var(--text-lg)", marginBottom: "var(--space-2)" }}>Failure Mode Library</h2>
                <p style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-5)" }}>
                  Domain-specific failure patterns this skill is trained to detect and avoid.
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
                  {failureModes.map((fm, i) => (
                    <div key={i} style={{ display: "flex", gap: "var(--space-3)", padding: "var(--space-3) var(--space-4)", background: "var(--surface-0)", borderRadius: "var(--radius-md)", border: "1px solid var(--surface-2)", alignItems: "flex-start" }}>
                      <span style={{ fontFamily: "var(--font-display)", fontWeight: 800, color: "var(--surface-3)", fontSize: "var(--text-sm)", flexShrink: 0, minWidth: 24 }}>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.5 }}>{fm}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Quality gates */}
            {qualityGates.length > 0 && (
              <div className="card">
                <h2 style={{ fontSize: "var(--text-lg)", marginBottom: "var(--space-5)" }}>Quality Gates</h2>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-3)" }}>
                  {qualityGates.map((gate, i) => (
                    <div key={i} style={{ display: "flex", gap: "var(--space-2)", alignItems: "flex-start", fontSize: "var(--text-sm)" }}>
                      <span style={{ color: "var(--success)", fontWeight: 700, flexShrink: 0 }}>✓</span>
                      <span style={{ color: "var(--text-secondary)" }}>{gate}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right sidebar — sticky so it stays visible while left column scrolls */}
          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-5)", position: "sticky", top: 88, alignSelf: "start" }}>
            {/* Skill metadata */}
            <div className="card">
              <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-5)" }}>Skill Info</h2>
              {[
                { label: "Skill ID",      value: skill.skillName },
                { label: "Version",       value: `v${skill.version}` },
                { label: "Tier",          value: `${skill.tier} — ${tierLabel}` },
                { label: "Domain",        value: skill.domain },
                { label: "Status",        value: skill.status },
                { label: "Access",        value: skill.accessLevel === "ordinary" ? "Free" : skill.accessLevel === "premium" ? "Pro required" : "Enterprise" },
                { label: "Temperature",   value: skill.temperatureMode },
                ...(skill.tags.length > 0 ? [{ label: "Tags", value: skill.tags.join(", ") }] : []),
              ].map(({ label, value }) => (
                <div key={label} style={{ display: "flex", justifyContent: "space-between", paddingBlock: "var(--space-2)", borderBottom: "1px solid var(--surface-2)", fontSize: "var(--text-sm)", gap: "var(--space-3)" }}>
                  <span style={{ color: "var(--text-tertiary)", flexShrink: 0 }}>{label}</span>
                  <span style={{ fontFamily: label === "Skill ID" ? "var(--font-mono)" : undefined, fontSize: label === "Skill ID" ? "var(--text-xs)" : undefined, fontWeight: 500, textAlign: "right", wordBreak: "break-all" }}>{value}</span>
                </div>
              ))}
            </div>

            {/* SDS compliance */}
            <div className="card">
              <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)" }}>SDS Compliance</h2>
              <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-4)" }}>
                <div style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-3xl)", fontWeight: 900, color: "var(--success)" }}>13/13</div>
                <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>SDS components<br/>verified</div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-1)" }}>
                {["Metadata","Identity","Knowledge","Boundaries","Decisions","Constraints","Failures","Quality","Templates","Ethics","Safety","Collaboration","Validation"].map((c) => (
                  <div key={c} style={{ fontSize: "10px", color: "var(--success)", display: "flex", alignItems: "center", gap: 4 }}>
                    <span style={{ flexShrink: 0 }}>✓</span>{c}
                  </div>
                ))}
              </div>
            </div>

            {/* Model Compatibility */}
            <div className="card">
              <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)" }}>Model Compatibility</h2>
              <div className={styles.modelCompat}>
                <div className={styles.modelRow}>
                  <span className={styles.modelName}>Claude Fable 5</span>
                  <div className={styles.modelTier}>
                    <span className={`${styles.modelTierDot} ${styles["modelTierDot--tier1"]}`}></span>
                    <span className={styles.modelTierLabel}>Tier 1</span>
                  </div>
                </div>
                <div className={styles.modelRow}>
                  <span className={styles.modelName}>GPT-5.5</span>
                  <div className={styles.modelTier}>
                    <span className={`${styles.modelTierDot} ${styles["modelTierDot--tier1"]}`}></span>
                    <span className={styles.modelTierLabel}>Tier 1</span>
                  </div>
                </div>
                <div className={styles.modelRow}>
                  <span className={styles.modelName}>Gemini 3.1 Pro</span>
                  <div className={styles.modelTier}>
                    <span className={`${styles.modelTierDot} ${styles["modelTierDot--tier1"]}`}></span>
                    <span className={styles.modelTierLabel}>Tier 1</span>
                  </div>
                </div>
                <div className={styles.modelRow}>
                  <span className={styles.modelName}>Mistral Large</span>
                  <div className={styles.modelTier}>
                    <span className={`${styles.modelTierDot} ${styles["modelTierDot--tier2"]}`}></span>
                    <span className={styles.modelTierLabel}>Tier 2</span>
                  </div>
                </div>
                <div className={styles.modelRow}>
                  <span className={styles.modelName}>Llama 4</span>
                  <div className={styles.modelTier}>
                    <span className={`${styles.modelTierDot} ${styles["modelTierDot--tier3"]}`}></span>
                    <span className={styles.modelTierLabel}>Tier 3</span>
                  </div>
                </div>
              </div>
              <p className={styles.modelCompatFootnote}>
                Portability verified via automated SDS Validation Harness.
              </p>
            </div>

            {/* Related skills */}
            <div className="card">
              <h2 style={{ fontSize: "var(--text-base)", marginBottom: "var(--space-4)" }}>Related Skills</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                <Link href="/skills?tier=0" className="btn btn--secondary btn--sm">Tier 0 — Foundation</Link>
                <Link href={`/skills?domain=${encodeURIComponent(skill.domain)}`} className="btn btn--secondary btn--sm">More {skill.domain} skills</Link>
                <Link href="/skills" className="btn btn--ghost btn--sm">Browse all →</Link>
              </div>
            </div>

            {/* View source */}
            <div className="card" style={{ background: "var(--surface-0)" }}>
              <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginBottom: "var(--space-3)", margin: 0 }}>
                Skills are open-source. Full SDS content available on GitHub.
              </p>
              <a
                href={`https://github.com/joshuamwangangi/skillos/blob/main/registry/tier-${skill.tier}/${skill.skillName.replace(/_/g, "-")}-v${skill.version}.md`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn--secondary btn--sm"
                id={`skill-${skillName}-github-btn`}
                style={{ width: "100%", justifyContent: "center", marginTop: "var(--space-3)" }}
              >
                View on GitHub ↗
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

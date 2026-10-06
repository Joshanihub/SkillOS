import type { Metadata } from "next";
import Link from "next/link";
import { TreeStructure, ArrowLeft, ArrowRight, CheckCircle } from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "Skill Definition Standard — SkillOS Labs Inc",
  description:
    "The SDS v1.1 specification: 13 mandatory components, tier rubric (0–4), frontmatter schema, and admission gates for every skill in the SkillOS Labs Inc registry.",
};

const COMPONENTS = [
  { num: 1, name: "Skill Metadata", desc: "YAML frontmatter: skill_name, version (semver), tier (0–4), domain, status, access_level, vertical_tags, platforms, license." },
  { num: 2, name: "Professional Identity", desc: "First-person professional declaration. Persona, core competencies, and confidence calibration thresholds." },
  { num: 3, name: "Knowledge Taxonomy", desc: "Structured ontology: core concepts, modern best practices, deprecated anti-patterns, and ecosystem landscape." },
  { num: 4, name: "Capability Boundaries", desc: "Explicit in-scope and out-of-scope definitions with deterministic routing table to other specialist skills." },
  { num: 5, name: "Decision Engine", desc: "Multi-phase cognitive reasoning process: Ethics check → Classification → Assessment → Deterministic generation." },
  { num: 6, name: "Constraint Matrix", desc: "Non-negotiable operational boundaries across performance, security, data sovereignty, reversibility, and accessibility." },
  { num: 7, name: "Failure Mode Library", desc: "Exactly 15 named production failure modes: trigger conditions, symptoms, and concrete recovery procedures." },
  { num: 8, name: "Quality Gates", desc: "Verifiable pre-delivery verification checklist ensuring zero unresolved syntax, security, or domain hallucinations." },
  { num: 9, name: "Output Templates", desc: "3+ deterministic, structured output modes with typed fields and reusable execution schemas." },
  { num: 10, name: "Ethical Constraint Layer", desc: "Hard invariants: absolute refusals, anti-manipulation, transparency, and regulatory compliance anchors." },
  { num: 11, name: "Safety Layer", desc: "Reversibility classification (LOW/MEDIUM/HIGH/CRITICAL), blast radius containment, and data minimalism." },
  { num: 12, name: "Collaboration Contract", desc: "Typed I/O specification: upstream inputs (receives_from) and downstream outputs (outputs_to) with other skills." },
  { num: 13, name: "Validation Record", desc: "3 empirical test scenarios (simple, ambiguous, edge-case) run against frontier LLMs with explicit verdicts." },
];

const TIERS = [
  { tier: 0, name: "Foundation", color: "#F59E0B", desc: "Meta-governance and process skills. Apply across all domains. E.g. alignment-guardian, codebase-audit-before-build." },
  { tier: 1, name: "Domain", color: "#22C55E", desc: "Deep vertical specialists. Healthcare, fintech, legal, agriculture, etc. Broad within one domain." },
  { tier: 2, name: "Technology", color: "#3B82F6", desc: "Technology-specific expertise within a domain. E.g. senior-rails-engineer, industry-intelligence." },
  { tier: 3, name: "Pattern", color: "#A78BFA", desc: "Cross-cutting design patterns applied to a domain. E.g. design-token-architecture, prompt-quality-evaluator." },
  { tier: 4, name: "Orchestration", color: "#F472B6", desc: "Multi-skill orchestration and workflow coordination. Depends on ≥2 lower-tier skills." },
];

export default function SdsReferencePage() {
  return (
    <div className="page-body">
      <div className="container" style={{ paddingTop: "var(--space-6)" }}>
        <Link href="/docs" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", color: "var(--text-tertiary)", textDecoration: "none" }}>
          <ArrowLeft size={14} /> Documentation
        </Link>
      </div>

      <section style={{ padding: "var(--space-14) 0 var(--space-10)", borderBottom: "1px solid var(--border-subtle)" }}>
        <div className="container">
          <div style={{ fontSize: "var(--text-xs)", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" as const, color: "var(--text-tertiary)", marginBottom: "var(--space-4)" }}>Standard</div>
          <h1 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "clamp(2rem, 4.5vw, 3.25rem)", letterSpacing: "-0.02em", lineHeight: 1.1, color: "var(--text-primary)", marginBottom: "var(--space-4)" }}>
            <TreeStructure size={30} weight="duotone" style={{ color: "var(--accent)", marginRight: "var(--space-3)", verticalAlign: "middle" }} />
            Skill Definition Standard v1.1
          </h1>
          <p style={{ fontSize: "var(--text-lg)", color: "var(--text-secondary)", lineHeight: 1.7, maxWidth: "54ch", marginBottom: "var(--space-6)" }}>
            Every skill in the SkillOS Labs Inc registry must satisfy all 13 SDS components.
            The standard is machine-verifiable: <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>skillos validate</code> runs
            the admission gates locally before submission.
          </p>
          <div style={{ display: "flex", gap: "var(--space-3)" }}>
            <Link href="/contribute" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-4)", background: "var(--accent)", color: "#fff", fontWeight: 650, fontSize: "var(--text-sm)", borderRadius: "var(--radius-md)", textDecoration: "none" }}>
              Submit a skill <ArrowRight size={13} weight="bold" />
            </Link>
            <Link href="/studio" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-4)", background: "transparent", color: "var(--text-primary)", fontWeight: 600, fontSize: "var(--text-sm)", borderRadius: "var(--radius-md)", border: "1px solid var(--border-default)", textDecoration: "none" }}>
              Open Studio
            </Link>
          </div>
        </div>
      </section>

      <section style={{ padding: "var(--space-14) 0 var(--space-24)" }}>
        <div className="container">

          {/* Tier rubric */}
          <div style={{ marginBottom: "var(--space-16)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-6)" }}>
              Tier Rubric
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: "var(--space-4)" }}>
              {TIERS.map((t) => (
                <div key={t.tier} style={{ padding: "var(--space-5)", background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderLeft: `3px solid ${t.color}`, borderRadius: "var(--radius-lg)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-3)" }}>
                    <span style={{ width: 28, height: 28, borderRadius: "50%", background: `${t.color}18`, border: `1.5px solid ${t.color}40`, color: t.color, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "var(--text-sm)" }}>{t.tier}</span>
                    <span style={{ fontWeight: 650, fontSize: "var(--text-sm)", color: t.color }}>{t.name}</span>
                  </div>
                  <p style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.6 }}>{t.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 13 Components */}
          <div style={{ marginBottom: "var(--space-16)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-2)" }}>
              The 13 Mandatory Components
            </h2>
            <p style={{ fontSize: "var(--text-base)", color: "var(--text-secondary)", lineHeight: 1.65, marginBottom: "var(--space-8)" }}>
              Every component must be present and non-empty. <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.88em", background: "var(--surface-2)", padding: "1px 5px", borderRadius: 4 }}>skillos validate</code> checks structural compliance;
              governance review checks semantic quality.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-1)" }}>
              {COMPONENTS.map((c) => (
                <div key={c.num} style={{ display: "grid", gridTemplateColumns: "32px 1fr", gap: "var(--space-4)", padding: "var(--space-4) var(--space-5)", background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)", alignItems: "flex-start" }}>
                  <div style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--accent-muted)", color: "var(--accent)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "var(--text-xs)", flexShrink: 0, marginTop: 2 }}>
                    {c.num}
                  </div>
                  <div>
                    <div style={{ fontWeight: 650, fontSize: "var(--text-sm)", color: "var(--text-primary)", marginBottom: "var(--space-1)" }}>{c.name}</div>
                    <div style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.6 }}>{c.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Frontmatter schema */}
          <div style={{ marginBottom: "var(--space-16)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-2xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-6)" }}>
              Frontmatter Schema
            </h2>
            <div style={{ background: "#0F1117", borderRadius: "var(--radius-lg)", overflow: "hidden", border: "1px solid rgba(255,255,255,0.07)" }}>
              <div style={{ display: "flex", gap: 6, padding: "10px 16px", background: "rgba(255,255,255,0.04)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FF5F57", display: "inline-block" }} />
                <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#FFBD2E", display: "inline-block" }} />
                <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#28C840", display: "inline-block" }} />
                <span style={{ marginLeft: "auto", fontSize: 11, color: "rgba(255,255,255,0.3)", fontFamily: "var(--font-mono)" }}>skill.sds.md</span>
              </div>
              <pre style={{ padding: "var(--space-5) var(--space-6)", fontFamily: "var(--font-mono)", fontSize: "var(--text-sm)", color: "#E2E8F0", lineHeight: 1.7, margin: 0, overflowX: "auto" }}>{`---
skill_name: my-skill-slug          # kebab-case, unique in registry
version: 1.0.0                     # semver
tier: 2                            # 0–4
vertical: Software Engineering     # canonical vertical name
status: draft                      # draft | provisional | stable
license: Apache-2.0               # Apache-2.0 | BSL-1.1
depends_on:                        # lower-tier skill slugs
  - senior-developer               # must exist in registry
---

## Component 1: Identity & Classification
…

## Component 13: Validation Record
| Scenario  | Input Summary | Expected Output Summary | Verdict      |
|-----------|--------------|------------------------|--------------|
| Simple    | …            | …                      | PASS         |
| Ambiguous | …            | …                      | PASS         |
| Edge-case | …            | …                      | INCONCLUSIVE |`}
              </pre>
            </div>
          </div>

          {/* Admission gates */}
          <div style={{ marginBottom: "var(--space-14)", padding: "var(--space-7)", background: "var(--bg-surface)", border: "1px solid var(--border-subtle)", borderTop: "3px solid var(--accent)", borderRadius: "var(--radius-xl)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontWeight: 400, fontSize: "var(--text-xl)", letterSpacing: "-0.01em", color: "var(--text-primary)", marginBottom: "var(--space-5)" }}>
              Admission Gates
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
              {[
                "All 13 components present and non-empty",
                "Frontmatter parses without errors",
                "skill_name is globally unique in the registry",
                "version follows semver (MAJOR.MINOR.PATCH)",
                "tier is 0–4 and matches content complexity",
                "All depends_on skills exist in registry at current tier – 1",
                "Failure Mode Library contains exactly 15 named failure modes",
                "Output Templates section contains exactly 4 named templates",
                "Validation Record contains exactly 3 scenarios with valid verdicts",
                "Ethics Layer declares at least one hard invariant",
              ].map((gate, i) => (
                <div key={i} style={{ display: "flex", gap: "var(--space-3)", alignItems: "flex-start" }}>
                  <CheckCircle size={16} weight="fill" style={{ color: "var(--accent)", flexShrink: 0, marginTop: 2 }} />
                  <span style={{ fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 1.6 }}>{gate}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Nav */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "var(--space-6)", borderTop: "1px solid var(--border-subtle)" }}>
            <Link href="/docs/sdk" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", fontWeight: 650, color: "var(--text-secondary)", textDecoration: "none" }}>
              <ArrowLeft size={13} /> SDK Guide
            </Link>
            <Link href="/docs/mcp" style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--text-sm)", fontWeight: 650, color: "var(--accent)", textDecoration: "none" }}>
              MCP Integration <ArrowRight size={13} weight="bold" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

import Link from "next/link";
import { Metadata } from "next";
import { CheckCircle, Lightning } from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: "Contribute a Skill — SkillOS Labs Inc",
  description:
    "Submit a new skill to the SkillOS Labs Inc registry. Every skill must follow the 13-component Skill Definition Standard (SDS). Learn what's required, how to write each component, and how to get your skill validated.",
};

const SDS_COMPONENTS = [
  {
    number: 1,
    name: "Skill Metadata",
    required: true,
    description:
      "YAML frontmatter: skill_name, display_name, version, tier, domain, status, temperature_mode, access_level, tags.",
    example: "skill_name: react_expert\ntier: 2\nstatus: stable",
  },
  {
    number: 2,
    name: "Professional Identity",
    required: true,
    description:
      "First-person professional declaration. Who this skill is, what it does, and its confidence calibration thresholds.",
    example: "I am a React Expert with 6+ years of production experience...",
  },
  {
    number: 3,
    name: "Knowledge Taxonomy",
    required: true,
    description:
      "Structured breakdown of the skill's domain knowledge: core concepts, current best practices, deprecated patterns, tool landscape.",
    example: "### Hooks [CORE]\n- useState, useReducer, useEffect...",
  },
  {
    number: 4,
    name: "Capability Boundaries",
    required: true,
    description:
      "Explicit in-scope and out-of-scope definitions. Routing table: what to escalate to which skill.",
    example: "### Out of Scope\n- Backend API design → Backend Specialist",
  },
  {
    number: 5,
    name: "Decision Engine",
    required: true,
    description:
      "4-phase reasoning process: Ethics check → Classification → Assessment → Generation. How the skill thinks before answering.",
    example: "Phase 1 — Ethics: check for dark patterns...\nPhase 2 — Classification...",
  },
  {
    number: 6,
    name: "Constraint Matrix",
    required: true,
    description:
      "Table of non-negotiable constraints: Performance, Safety, Security, Global, Reversibility, Accessibility, etc.",
    example: "| Performance | Core Web Vitals: LCP < 2.5s |",
  },
  {
    number: 7,
    name: "Failure Mode Library",
    required: true,
    description:
      "Exactly 15 documented failure modes: what breaks, why it breaks, how to fix it. Must be real production failure modes.",
    example: "1. **N+1 query problem** — Fix: use DataLoader or include...",
  },
  {
    number: 8,
    name: "Quality Gates",
    required: true,
    description:
      "Checklist of minimum standards before any output is delivered. Must be verifiable and specific.",
    example: "- [ ] All useEffect have explicit dependency arrays\n- [ ] No console.log in production",
  },
  {
    number: 9,
    name: "Output Templates",
    required: true,
    description:
      "3+ structured output modes for different request types. Each template is a reusable pattern.",
    example: "### Mode 1: Component Architecture\n```tsx\nconst Component: React.FC = () => {...}\n```",
  },
  {
    number: 10,
    name: "Ethical Constraint Layer",
    required: true,
    description:
      "Explicit ethics rules that override all other instructions. Anti-manipulation, transparency, harm surface audit.",
    example: "Never implement dark UX patterns regardless of client request.",
  },
  {
    number: 11,
    name: "Safety Layer",
    required: true,
    description:
      "Reversibility classification (LOW/MEDIUM/HIGH/CRITICAL), blast radius assessment, data minimalism, dependency safety.",
    example: "Reversibility: Schema migrations are HIGH risk...",
  },
  {
    number: 12,
    name: "Collaboration Contract",
    required: true,
    description:
      "Typed I/O specification: what this skill receives_from and outputs_to other skills. Portability statement.",
    example: "receives_from:\n  software_architect:\n    type: 'System context'",
  },
  {
    number: 13,
    name: "Validation Record",
    required: true,
    description:
      "3 test cases (simple, ambiguous, edge case) each with a prompt, PASS/FAIL result, and notes. Run against a real LLM.",
    example: "test_1_simple:\n  prompt: '...'\n  result: PASS\n  notes: '...'",
  },
];

const TIERS = [
  { tier: 0, label: "Foundational", description: "Cross-cutting principles (Security, Architecture, Systems Thinking, Safety)", color: "tier-0" },
  { tier: 1, label: "Domain Specialist", description: "Full engineering domains (Backend, Frontend, DevOps, Mobile, ML/AI)", color: "tier-1" },
  { tier: 2, label: "Technology Expert", description: "Specific tech stacks (React, Next.js, PostgreSQL, Python, Node.js)", color: "tier-2" },
  { tier: 3, label: "Pattern Specialist", description: "Cross-cutting patterns (Auth, Testing, CI/CD, API Design)", color: "tier-3" },
  { tier: 4, label: "Orchestration", description: "Multi-skill workflows and system-level automation", color: "tier-4" },
];

const SUBMISSION_STEPS = [
  {
    step: 1,
    title: "Read the existing skills",
    description: "Study at least 2 skills in the same tier as your proposal. Understand the depth and format expected.",
    action: { label: "Browse Skills", href: "/skills" },
  },
  {
    step: 2,
    title: "Choose the right tier",
    description: "Tier 0 = foundational principle. Tier 1 = full engineering domain. Tier 2 = specific tech. Tier 3 = cross-cutting pattern. Tier 4 = orchestration.",
    action: null,
  },
  {
    step: 3,
    title: "Write all 13 SDS components",
    description: "All 13 components are required once and must contain non-placeholder text. The current gate checks structure and presence; 15 failure modes and 3 validation scenarios are reported as recommendations, while semantic SDS and security review remain human gates.",
    action: null,
  },
  {
    step: 4,
    title: "Run 3 validation tests",
    description: "Test with a real LLM: one simple prompt, one ambiguous prompt, one edge case. Document results in Component 13.",
    action: null,
  },
  {
    step: 5,
    title: "Choose your submission pathway",
    description: "Submit through Skill Studio for a server-side 13-component presence and substance check followed by admin review, or open a manual GitHub PR to Joshanihub/SkillOS. The automated check does not approve publication.",
    action: { label: "Launch Skill Studio", href: "/studio", external: false },
    secondaryAction: { label: "Open GitHub ↗", href: "https://github.com/Joshanihub/SkillOS", external: true },
  },
];

export default function ContributePage() {
  return (
    <div className="contribute-page">
      {/* ── Hero ── */}
      <section className="contribute-hero section--sm">
        <div className="container">
          <div className="contribute-hero__eyebrow">
            <span className="badge badge--tier-1">Open Contribution</span>
          </div>
          <h1 className="contribute-hero__title">
            Contribute a Skill to
            <span className="text-gradient"> SkillOS Labs Inc</span>
          </h1>
          <p className="contribute-hero__subtitle">
            Registry skills are governed by the 13-component Skill Definition Standard (SDS).
            Contributions pass structural and security admission checks, then remain unavailable for execution until human review and publication gates are complete.
          </p>
          <div className="contribute-hero__stats">
            <div className="contribute-stat">
              <span className="contribute-stat__value">13</span>
              <span className="contribute-stat__label">Required components</span>
            </div>
            <div className="contribute-stat">
              <span className="contribute-stat__value">15</span>
              <span className="contribute-stat__label">Min. failure modes</span>
            </div>
            <div className="contribute-stat">
              <span className="contribute-stat__value">3</span>
              <span className="contribute-stat__label">Validation tests required</span>
            </div>
            <div className="contribute-stat" title="See the repository scope notice and component license files. The platform license parameters are pending legal approval.">
              <span className="contribute-stat__value">See</span>
              <span className="contribute-stat__label">Component-specific license files</span>
            </div>
          </div>
          <div style={{ display: "flex", gap: "var(--space-3)", marginTop: "var(--space-6)", flexWrap: "wrap" }}>
            <Link href="/studio" className="btn btn--primary">
              Launch Skill Studio
            </Link>
            <a
              href="https://github.com/Joshanihub/SkillOS"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--secondary"
            >
              Manual GitHub PR ↗
            </a>
          </div>
        </div>
      </section>

      {/* ── Tier Selection ── */}
      <section className="section--sm">
        <div className="container">
          <h2 className="section-title">Step 1: Choose Your Tier</h2>
          <p className="section-subtitle">
            The tier determines how deep and broad your skill must be. Higher tiers require more domain coverage.
          </p>
          <div className="tier-grid">
            {TIERS.map((t) => (
              <div key={t.tier} className={`tier-card tier-card--${t.color}`} id={`tier-${t.tier}`}>
                <div className="tier-card__header">
                  <span className={`badge badge--${t.color}`}>Tier {t.tier}</span>
                  <span className="tier-card__label">{t.label}</span>
                </div>
                <p className="tier-card__description">{t.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── SDS Checklist ── */}
      <section className="section--sm">
        <div className="container">
          <h2 className="section-title">Step 2: Complete All 13 SDS Components</h2>
          <p className="section-subtitle">
            All 13 components are required once and must contain substantive text. Missing, duplicated, or hollow sections are rejected; the automated structure check is not a semantic quality or publication approval.
          </p>
          <div className="sds-checklist" id="sds-checklist">
            {SDS_COMPONENTS.map((c) => (
              <div className="sds-item" key={c.number} id={`sds-${c.number}`}>
                <div className="sds-item__header">
                  <div className="sds-item__number">{String(c.number).padStart(2, "0")}</div>
                  <div className="sds-item__meta">
                    <h3 className="sds-item__name">{c.name}</h3>
                    <span className="badge badge--tier-1">Required</span>
                  </div>
                </div>
                <p className="sds-item__description">{c.description}</p>
                <div className="sds-item__example">
                  <pre>{c.example}</pre>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Submission Steps ── */}
      <section className="section--sm">
        <div className="container">
          <h2 className="section-title">Step 3: Submit Your Skill</h2>
          <div className="submission-steps">
            {SUBMISSION_STEPS.map((s) => (
              <div className="submission-step" key={s.step} id={`submit-step-${s.step}`}>
                <div className="submission-step__num">{s.step}</div>
                <div className="submission-step__body">
                  <h3 className="submission-step__title">{s.title}</h3>
                  <p className="submission-step__description">{s.description}</p>
                  <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap", marginTop: "var(--space-2)" }}>
                    {s.action && (
                      s.action.external ? (
                        <a
                          href={s.action.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn--secondary btn--sm"
                        >
                          {s.action.label}
                        </a>
                      ) : (
                        <Link href={s.action.href} className="btn btn--primary btn--sm">
                          {s.action.label}
                        </Link>
                      )
                    )}
                    {"secondaryAction" in s && s.secondaryAction && (
                      <a
                        href={(s.secondaryAction as { href: string }).href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn--secondary btn--sm"
                      >
                        {(s.secondaryAction as { label: string }).label}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Quality Bar ── */}
      <section className="section--sm">
        <div className="container">
          <div className="contribute-quality card card--elevated">
            <div className="contribute-quality__icon"><Lightning size={30} weight="duotone" aria-hidden="true" /></div>
            <div className="contribute-quality__body">
              <h2 className="contribute-quality__title">The Quality Bar</h2>
              <p className="contribute-quality__text">
                SkillOS Labs Inc skills are activated in production AI systems. They need to handle edge cases,
                failure modes, and global context — not just the happy path. If your skill only covers
                the easy cases, it will be sent back for revision. The 15-failure-mode requirement
                exists because the hard cases are where skills earn their place.
              </p>
              <div className="contribute-quality__checks">
                {[
                  "Global-first: no US-only or EU-only defaults",
                  "15 real production failure modes minimum",
                  "3 validation tests with actual LLM results",
                  "Explicit confidence calibration rules",
                  "Ethics and safety layers completed",
                  "Collaboration contract with typed I/O",
                ].map((check) => (
                  <div className="quality-check" key={check}>
                    <span className="quality-check__icon"><CheckCircle size={18} weight="fill" aria-hidden="true" /></span>
                    <span>{check}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA ── */}
      <section className="section--sm">
        <div className="container contribute-cta">
          <h2>Ready to contribute?</h2>
          <p>Read an existing Tier 1 skill to calibrate your expectations, then open a GitHub PR.</p>
          <div className="contribute-cta__actions">
            <Link href="/studio" className="btn btn--primary">
              Launch Skill Studio
            </Link>
            <a
              href="https://github.com/Joshanihub/SkillOS"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--secondary"
            >
              Open GitHub ↗
            </a>
            <Link href="/skills" className="btn btn--secondary">
              Browse Existing Skills
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

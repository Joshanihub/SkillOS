import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import styles from "./Templates.module.css";

export const metadata: Metadata = {
  title: "Workflow Templates — SkillOS",
  description:
    "Pre-built multi-agent workflow templates. Compose triggers, specialist skills, and verified outcomes into production-ready pipelines.",
};

type AccessLevel = "ordinary" | "premium" | "enterprise_only";

interface WorkflowTemplate {
  id: string;
  emoji: string;
  title: string;
  description: string;
  trigger: string;
  skills: string[];
  outcome: string;
  estimatedRuntime: string;
  access: AccessLevel;
  domain: string;
}

// Static template data — DB-backed in v5.1 when templates become user-editable
const TEMPLATES: WorkflowTemplate[] = [
  {
    id: "research-pipeline",
    emoji: "🔬",
    title: "Research Pipeline",
    description:
      "Transform a research brief into a fully cited report. The skill chain grounds every assertion, flags hallucination risk, and delivers a structured deliverable with source provenance.",
    trigger: "Research request",
    skills: ["fact_checker", "hallucination_guard", "software_architect"],
    outcome: "Cited report → Notion",
    estimatedRuntime: "2–4 min",
    access: "ordinary",
    domain: "Research",
  },
  {
    id: "code-review-chain",
    emoji: "👁️",
    title: "Code Review Chain",
    description:
      "A pull request opens and triggers an automated review: architecture critique, security scan, performance analysis, and a risk-ranked summary posted back to the PR.",
    trigger: "Pull request opened",
    skills: ["software_architect", "hallucination_guard"],
    outcome: "Risk-ranked review → PR comment",
    estimatedRuntime: "1–3 min",
    access: "ordinary",
    domain: "Software Engineering",
  },
  {
    id: "healthcare-documentation",
    emoji: "🏥",
    title: "Healthcare Documentation",
    description:
      "Converts a clinical session transcript into structured, HIPAA-compliant documentation. Flags missing elements, codes diagnoses, and routes for physician review before finalisation.",
    trigger: "Session transcript upload",
    skills: ["healthcare_specialist"],
    outcome: "Structured SOAP note → EHR draft",
    estimatedRuntime: "30–90 sec",
    access: "premium",
    domain: "Healthcare",
  },
  {
    id: "security-audit",
    emoji: "🔐",
    title: "Security Audit",
    description:
      "Scans a repository or architecture diagram for OWASP Top 10, secrets leakage, and dependency vulnerabilities. Outputs a severity-ranked finding report with remediation paths.",
    trigger: "Repository push / architecture doc",
    skills: ["cybersecurity_specialist"],
    outcome: "Severity-ranked findings → Slack",
    estimatedRuntime: "3–6 min",
    access: "premium",
    domain: "Cybersecurity",
  },
  {
    id: "financial-analysis",
    emoji: "💳",
    title: "Financial Analysis",
    description:
      "Processes financial statements or market data to produce a structured analysis: key ratios, risk flags, regulatory compliance notes, and an executive brief with cited sources.",
    trigger: "Financial data ingestion",
    skills: ["fintech_specialist", "fact_checker"],
    outcome: "Structured analysis → Report",
    estimatedRuntime: "2–5 min",
    access: "enterprise_only",
    domain: "Fintech",
  },
  {
    id: "legal-review",
    emoji: "⚖️",
    title: "Contract Review",
    description:
      "Analyses a contract against a configurable risk matrix. Flags unfavourable clauses, missing standard protections, and jurisdiction-specific regulatory issues. Requires legal practitioner sign-off before acting on output.",
    trigger: "Contract document upload",
    skills: ["legal_specialist"],
    outcome: "Annotated contract + risk summary",
    estimatedRuntime: "1–4 min",
    access: "enterprise_only",
    domain: "Legal",
  },
];

const ACCESS_LABELS: Record<AccessLevel, { label: string; cls: string }> = {
  ordinary:        { label: "Free",       cls: "badge--free" },
  premium:         { label: "Pro",        cls: "badge--pro" },
  enterprise_only: { label: "Enterprise", cls: "badge--enterprise" },
};

export default function TemplatesPage() {
  return (
    <div className="page-body">
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className={styles.hero}>
        <div className="container">
          <div className={styles.breadcrumb}>
            <Link href="/marketplace">Marketplace</Link>
            <span>›</span>
            <span>Workflow Templates</span>
          </div>
          <h1 className={styles.heroTitle}>
            Agents that do the <em>follow-through.</em>
          </h1>
          <p className={styles.heroSub}>
            Pre-built multi-agent pipelines. Each template wires a trigger to specialist
            skills and a verified, auditable outcome — with human approval before
            any external action runs.
          </p>
        </div>
      </section>

      {/* ── Templates Grid ───────────────────────────────────────────────── */}
      <section className={styles.gridSection}>
        <div className="container">
          <div className={styles.grid}>
            {TEMPLATES.map((template) => {
              const access = ACCESS_LABELS[template.access];
              return (
                <article
                  key={template.id}
                  className={styles.card}
                  id={`template-${template.id}`}
                >
                  {/* Card header: emoji + badge */}
                  <div className={styles.cardTop}>
                    <div className={styles.cardEmoji}>{template.emoji}</div>
                    <span className={`badge ${access.cls}`}>{access.label}</span>
                  </div>

                  <h2 className={styles.cardTitle}>{template.title}</h2>
                  <p className={styles.cardDesc}>{template.description}</p>

                  {/* Pipeline: scrolls horizontally on small cards — never wraps */}
                  <div className={styles.pipeline} aria-label={`${template.title} pipeline`}>

                    {/* Trigger */}
                    <div className={styles.pipelineNode}>
                      <span className={styles.pipelineNodeLabel}>Trigger</span>
                      <span className={styles.pipelineNodeValue}>{template.trigger}</span>
                    </div>

                    {/* Skills */}
                    {template.skills.map((skill, i) => (
                      <Fragment key={skill}>
                        <span className={styles.pipelineArrow} aria-hidden="true">→</span>
                        <div className={styles.pipelineNode}>
                          <span className={styles.pipelineNodeLabel}>Skill</span>
                          <Link
                            href={`/skills/${skill}`}
                            className={`${styles.pipelineNodeValue} ${styles["pipelineNodeValue--skill"]}`}
                            id={`template-${template.id}-skill-${skill}`}
                          >
                            {skill.replace(/_/g, " ")}
                          </Link>
                        </div>
                      </Fragment>
                    ))}

                    {/* Outcome */}
                    <span className={styles.pipelineArrow} aria-hidden="true">→</span>
                    <div className={styles.pipelineNode}>
                      <span className={styles.pipelineNodeLabel}>Outcome</span>
                      <span className={styles.pipelineNodeValue}>{template.outcome}</span>
                    </div>

                  </div>

                  {/* Footer */}
                  <div className={styles.cardFooter}>
                    <div className={styles.cardMeta}>
                      <span className={styles.cardDomain}>{template.domain}</span>
                      <span className={styles.cardRuntime}>⏱ Est. {template.estimatedRuntime}</span>
                    </div>
                    <Link
                      href={`/dashboard/workflows?template=${template.id}`}
                      className="btn btn--primary btn--sm"
                      id={`template-${template.id}-use-btn`}
                    >
                      Use template →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

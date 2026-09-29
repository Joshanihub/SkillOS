import { PrismaClient } from "@prisma/client";
import { INITIAL_MEMORIES } from "../src/lib/memory";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding INITIAL_MEMORIES...");

  for (const memory of INITIAL_MEMORIES) {
    await prisma.memoryRecord.upsert({
      where: { id: memory.id },
      update: {
        title: memory.title,
        category: memory.category,
        content: memory.content,
        tags: memory.tags,
        isSeeded: true,
        authorSkill: memory.authorSkill,
        timestamp: new Date(memory.timestamp)
      },
      create: {
        id: memory.id,
        title: memory.title,
        category: memory.category,
        content: memory.content,
        tags: memory.tags,
        isSeeded: true,
        authorSkill: memory.authorSkill,
        timestamp: new Date(memory.timestamp)
      }
    });
  }

  // ── Workflow Templates ─────────────────────────────────────────────────────
  console.log("Seeding WorkflowTemplates...");
  const TEMPLATES = [
    {
      id: "tmpl-research-pipeline",
      name: "Research Pipeline",
      description: "Transform a research brief into a fully cited report. The skill chain grounds every assertion, flags hallucination risk, and delivers a structured deliverable with source provenance.",
      emoji: "research",
      triggerType: "research_request",
      skills: JSON.stringify(["fact-checker", "hallucination_guard", "software_architect"]),
      outcome: "Cited report → Notion",
      vertical: null,
      tier: "starter",
      featured: true,
    },
    {
      id: "tmpl-code-review-chain",
      name: "Code Review Chain",
      description: "A pull request opens and triggers an automated review: architecture critique, security scan, performance analysis, and a risk-ranked summary posted back to the PR.",
      emoji: "review",
      triggerType: "pull_request",
      skills: JSON.stringify(["software_architect", "hallucination_guard"]),
      outcome: "Risk-ranked review → PR comment",
      vertical: null,
      tier: "starter",
      featured: true,
    },
    {
      id: "tmpl-healthcare-documentation",
      name: "Healthcare Documentation",
      description: "Converts a clinical session transcript into structured, HIPAA-compliant documentation. Flags missing elements, codes diagnoses, and routes for physician review before finalisation.",
      emoji: "healthcare",
      triggerType: "manual",
      skills: JSON.stringify(["healthcare-specialist"]),
      outcome: "Structured SOAP note → EHR draft",
      vertical: "healthcare",
      tier: "professional",
      featured: false,
    },
    {
      id: "tmpl-security-audit",
      name: "Security Audit",
      description: "Scans a repository or architecture diagram for OWASP Top 10, secrets leakage, and dependency vulnerabilities. Outputs a severity-ranked finding report with remediation paths.",
      emoji: "security",
      triggerType: "manual",
      skills: JSON.stringify(["cybersecurity-specialist"]),
      outcome: "Severity-ranked findings → Slack",
      vertical: null,
      tier: "professional",
      featured: false,
    },
    {
      id: "tmpl-financial-analysis",
      name: "Financial Analysis",
      description: "Processes financial statements or market data to produce a structured analysis: key ratios, risk flags, regulatory compliance notes, and an executive brief with cited sources.",
      emoji: "fintech",
      triggerType: "manual",
      skills: JSON.stringify(["fintech-specialist", "fact-checker"]),
      outcome: "Structured analysis → Report",
      vertical: "fintech",
      tier: "enterprise",
      featured: false,
    },
  ];

  for (const t of TEMPLATES) {
    await prisma.workflowTemplate.upsert({
      where: { id: t.id },
      update: t,
      create: t,
    });
  }

  console.log(`Seeded ${TEMPLATES.length} workflow templates.`);

  if (process.env.NODE_ENV === "production" || process.env.SEED_DEMO_DATA !== "true") {
    console.log("Skipping investor demo seed data; opt in only for a non-production database.");
    return;
  }

  console.log("Seeding demo data for Investor Demo...");

  // 1. Create a demo user
  const user = await prisma.user.upsert({
    where: { email: "demo@skillos.dev" },
    update: {},
    create: {
      email: "demo@skillos.dev",
      name: "Demo Investor",
      githubId: "demo-github-id",
      githubHandle: "demo-investor",
      role: "admin",
    },
  });

  // 2. Create demo API keys
  await prisma.apiKey.upsert({
    where: { keyHash: "demo-key-hash-123" },
    update: {},
    create: {
      userId: user.id,
      name: "Production Agent Access",
      keyHash: "demo-key-hash-123",
      keyPrefix: "sk-os_prod987...",
      scope: "full",
      lastUsedAt: new Date(Date.now() - 1000 * 60 * 15), // 15 mins ago
    },
  });

  // 3. Create a demo Workflow
  const workflow = await prisma.workflow.upsert({
    where: { id: "demo-workflow-1" },
    update: {},
    create: {
      id: "demo-workflow-1",
      userId: user.id,
      name: "Research Pipeline",
      description: "Transforms a research brief into a fully cited report.",
      status: "ready",
      triggerType: "manual",
      definition: JSON.stringify({
        trigger: "Research request",
        skills: ["fact-checker", "hallucination_guard", "software_architect"],
        outcome: "Cited report"
      }),
      requiresApproval: false,
    },
  });

  // 4. Create demo Workflow Runs
  await prisma.workflowRun.createMany({
    data: [
      {
        workflowId: workflow.id,
        initiatedBy: user.id,
        status: "succeeded",
        input: JSON.stringify({ topic: "AI Regulatory Compliance" }),
        startedAt: new Date(Date.now() - 1000 * 60 * 60 * 2), // 2 hours ago
        finishedAt: new Date(Date.now() - 1000 * 60 * 55 * 2),
      },
      {
        workflowId: workflow.id,
        initiatedBy: user.id,
        status: "running",
        input: JSON.stringify({ topic: "Next.js 15 Server Actions Architecture" }),
        startedAt: new Date(),
      }
    ]
  });

  console.log(`Seeded ${INITIAL_MEMORIES.length} memory records and demo user data successfully.`);

  // 5. Seed Decision Records for Decision Accountability Demo
  console.log("Seeding realistic DecisionRecords...");
  const decisionsToSeed = [
    {
      idempotencyKey: "demo-decision-fin-underwrite-001",
      type: "BOARDROOM_VERDICT",
      context: "Algorithmic underwriting authorization for Series B tech venture loan facility ($4.2M).",
      aiModel: "skillos-grounding-sds-v1",
      aiRecommendation: "APPROVE",
      aiReasoning: "Historical debt service coverage ratio (DSCR) is 2.4x. Cash runway exceeds 22 months with positive operating margin.",
      aiConfidence: "HIGH",
      aiEvidenceCited: JSON.stringify(["Audited Financials FY2025", "SEC Form 10-K", "Dun & Bradstreet Comprehensive Risk Assessment"]),
      aiWarningsIssued: JSON.stringify(["Floating interest rate exposure requires mandatory macro-stress hedging."]),
      humanDecision: "APPROVED",
      humanDecisionConfidence: "HIGH",
      humanStatedReason: "Credit committee reviewed audited evidence and concurred with model recommendation subject to rate cap covenant.",
      humanOutcomePrediction: "Facility remains performing with zero covenant defaults over 36-month maturity.",
      alignedWithAi: true,
      humanDecidedById: user.id,
      outcomeRecordedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 30),
      outcomeAiWasCorrect: true,
      outcomeHumanWasCorrect: true,
      outcomeDescription: "Borrower met all quarterly financial covenants through fiscal year audit.",
      outcomeLearned: "Automated underwriting heuristics properly accounted for burn reduction trajectory.",
      aiAccountabilityTriggered: false,
      humanAccountabilityTriggered: false,
      reviewed: false,
    },
    {
      idempotencyKey: "demo-decision-clinical-protocol-002",
      type: "OVERRIDE",
      context: "High-stakes protocol triage: Patient presenting refractory hypertension with atypical renal biomarker elevation.",
      aiModel: "skillos-grounding-sds-v1",
      aiRecommendation: "REJECT",
      aiReasoning: "Biomarker profile flagged eGFR < 45 mL/min, which falls outside standard clinical inclusion protocol thresholds.",
      aiConfidence: "MEDIUM",
      aiEvidenceCited: JSON.stringify(["KDIGO Clinical Practice Guideline", "EHR Lab Panel #90214"]),
      aiWarningsIssued: JSON.stringify(["Potential contrast-induced nephropathy risk if escalated without hydration."]),
      humanDecision: "APPROVED",
      humanDecisionConfidence: "HIGH",
      humanStatedReason: "Attending physician overrode model guidance following bedside ultrasound confirming acute pre-renal etiology amenable to aggressive volume resuscitation.",
      humanOutcomePrediction: "Renal function recovers to baseline within 72 hours; averted invasive dialysis.",
      alignedWithAi: false,
      humanDecidedById: user.id,
      outcomeRecordedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 14),
      outcomeAiWasCorrect: false,
      outcomeHumanWasCorrect: true,
      outcomeDescription: "Patient renal panel normalized within 48 hours post-hydration; patient safely discharged.",
      outcomeLearned: "Point-of-care ultrasound hemodynamics should be an explicit input parameter in automated clinical triage.",
      aiAccountabilityTriggered: true,
      humanAccountabilityTriggered: false,
      reviewed: true,
      reviewNotes: "Peer review committee validated attending override. Model prompt rules updated to ingest bedside point-of-care ultrasound findings.",
    },
    {
      idempotencyKey: "demo-decision-gdpr-rollout-003",
      type: "CONSTITUTIONAL_AMENDMENT",
      context: "Production deployment authorization for EU AI Act synthetic media watermarking and Article 83 provenance logging.",
      aiModel: "skillos-grounding-sds-v1",
      aiRecommendation: "APPROVE",
      aiReasoning: "Cryptographic signature pipeline conforms to C2PA metadata standards and satisfies EDPB transparency mandate.",
      aiConfidence: "HIGH",
      aiEvidenceCited: JSON.stringify(["EDPB Guidelines 01/2026", "EU AI Act Transparency Specifications", "SkillOS Labs Inc SDS Verification Suite"]),
      aiWarningsIssued: JSON.stringify(["Third-party scrapers may strip EXIF metadata unless sidecar JSON manifests are served."]),
      humanDecision: "APPROVED",
      humanDecisionConfidence: "HIGH",
      humanStatedReason: "Compliance counsel and chief security officer signed off on dual sidecar manifest architecture.",
      humanOutcomePrediction: "Clean regulatory compliance audit with zero statutory sanctions.",
      alignedWithAi: true,
      humanDecidedById: user.id,
      outcomeRecordedAt: null,
      outcomeAiWasCorrect: null,
      outcomeHumanWasCorrect: null,
      aiAccountabilityTriggered: false,
      humanAccountabilityTriggered: false,
      reviewed: false,
    },
  ];

  for (const dec of decisionsToSeed) {
    await prisma.decisionRecord.upsert({
      where: { idempotencyKey: dec.idempotencyKey },
      update: dec,
      create: dec,
    });
  }
  console.log(`Seeded ${decisionsToSeed.length} DecisionRecords.`);

  // 6. Seed Project Intelligence Record
  console.log("Seeding ProjectIntelligenceRecord...");
  await prisma.projectIntelligenceRecord.upsert({
    where: { idempotencyKey: "demo-pid-snapshot-001" },
    update: {},
    create: {
      idempotencyKey: "demo-pid-snapshot-001",
      userId: user.id,
      content: `# SkillOS Labs Inc Project Intelligence Document (PID)

## System Overview
SkillOS Labs Inc is operating as an auditable operating system for consequential AI agent workflows.

### Architectural Core
1. **Cryptographic Workflow Signatures:** Every skill execution payload is signed with SHA-256 HMAC provenance.
2. **Decision Accountability Ledger:** Consequential human decisions require minimum 50-character rationales when overriding AI guidance.
3. **Resilient Grounding Engine:** Dual-provider fallback guarantees zero-fail demonstration across mission-critical inquiries.

### Current Metrics
- Active Skills: 28 canonical definitions
- Decision Records: 3 calibrated cases
- Model Concurrence Rate: 67%`,
      sources: JSON.stringify([
        { type: "decision_record", id: "demo-decision-fin-underwrite-001" },
        { type: "decision_record", id: "demo-decision-clinical-protocol-002" },
      ]),
    },
  });
  console.log("Seeded ProjectIntelligenceRecord snapshot.");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });

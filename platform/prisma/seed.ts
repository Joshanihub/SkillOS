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
        tags: JSON.stringify(memory.tags),
        isSeeded: true,
        authorSkill: memory.authorSkill,
        timestamp: new Date(memory.timestamp)
      },
      create: {
        id: memory.id,
        title: memory.title,
        category: memory.category,
        content: memory.content,
        tags: JSON.stringify(memory.tags),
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
      emoji: "🔬",
      triggerType: "research_request",
      skills: JSON.stringify(["fact_checker", "hallucination_guard", "software_architect"]),
      outcome: "Cited report → Notion",
      vertical: null,
      tier: "starter",
      featured: true,
    },
    {
      id: "tmpl-code-review-chain",
      name: "Code Review Chain",
      description: "A pull request opens and triggers an automated review: architecture critique, security scan, performance analysis, and a risk-ranked summary posted back to the PR.",
      emoji: "👁️",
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
      emoji: "🏥",
      triggerType: "manual",
      skills: JSON.stringify(["healthcare_specialist"]),
      outcome: "Structured SOAP note → EHR draft",
      vertical: "healthcare",
      tier: "professional",
      featured: false,
    },
    {
      id: "tmpl-security-audit",
      name: "Security Audit",
      description: "Scans a repository or architecture diagram for OWASP Top 10, secrets leakage, and dependency vulnerabilities. Outputs a severity-ranked finding report with remediation paths.",
      emoji: "🔐",
      triggerType: "manual",
      skills: JSON.stringify(["cybersecurity_specialist"]),
      outcome: "Severity-ranked findings → Slack",
      vertical: null,
      tier: "professional",
      featured: false,
    },
    {
      id: "tmpl-financial-analysis",
      name: "Financial Analysis",
      description: "Processes financial statements or market data to produce a structured analysis: key ratios, risk flags, regulatory compliance notes, and an executive brief with cited sources.",
      emoji: "💳",
      triggerType: "manual",
      skills: JSON.stringify(["fintech_specialist", "fact_checker"]),
      outcome: "Structured analysis → Report",
      vertical: "fintech",
      tier: "enterprise",
      featured: false,
    },
    {
      id: "tmpl-legal-review",
      name: "Contract Review",
      description: "Analyses a contract against a configurable risk matrix. Flags unfavourable clauses, missing standard protections, and jurisdiction-specific regulatory issues. Requires legal practitioner sign-off.",
      emoji: "⚖️",
      triggerType: "manual",
      skills: JSON.stringify(["legal_specialist"]),
      outcome: "Annotated contract + risk summary",
      vertical: "legal",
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
        skills: ["fact_checker", "hallucination_guard", "software_architect"],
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

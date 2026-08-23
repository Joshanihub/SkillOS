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
        tags: JSON.stringify(memory.tags), // TODO: migrate to native array when switching to PostgreSQL
        isSeeded: true,
        authorSkill: memory.authorSkill,
        timestamp: new Date(memory.timestamp)
      },
      create: {
        id: memory.id,
        title: memory.title,
        category: memory.category,
        content: memory.content,
        tags: JSON.stringify(memory.tags), // TODO: migrate to native array when switching to PostgreSQL
        isSeeded: true,
        authorSkill: memory.authorSkill,
        timestamp: new Date(memory.timestamp)
      }
    });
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

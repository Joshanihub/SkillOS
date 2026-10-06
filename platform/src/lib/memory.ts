/**
 * SkillOS Labs Inc Platform — Memory Layer Service
 *
 * Provides persistent project knowledge, Architectural Decision Records (ADRs),
 * skill execution memories, and agent working context across sessions.
 */
import { prisma } from "./prisma";

export type MemoryCategory = "adr" | "standard" | "execution_pattern" | "agent_context";

export interface MemoryRecordData {
  id: string;
  title: string;
  category: MemoryCategory;
  content: string;
  tags: string[];
  isSeeded?: boolean;
  authorSkill?: string;
  timestamp: string;
}

export type MemoryRecord = MemoryRecordData;

export const INITIAL_MEMORIES: MemoryRecordData[] = [
  {
    id: "mem_01",
    title: "ADR-001: PostgreSQL with Prisma ORM for Data Layer",
    category: "adr",
    content: "Decision: Standardize on PostgreSQL with Prisma ORM for all relational data. Raw SQL queries without ORM bindings are strictly forbidden.",
    tags: ["architecture", "database", "orm"],
    authorSkill: "software-architect",
    timestamp: "2026-08-01T10:00:00Z"
  },
  {
    id: "mem_02",
    title: "Project Standard: Next.js 16 App Router & Server Components",
    category: "standard",
    content: "Standard: All web UI features must use Next.js App Router. Server components used by default; 'use client' reserved only for interactive leaf components.",
    tags: ["frontend", "nextjs", "standards"],
    authorSkill: "frontend-specialist",
    timestamp: "2026-08-03T14:20:00Z"
  },
  {
    id: "mem_03",
    title: "Execution Pattern: Payment Webhook Idempotency (M-Pesa, Stripe, Razorpay)",
    category: "execution_pattern",
    content: "Pattern: All payment webhooks must validate provider signatures then check provider_transaction_id against the transactions table before triggering credit updates. M-Pesa: check checkoutRequestID. Stripe: check event.id. Razorpay: check razorpay_payment_id. Prevents double-crediting across all rails.",
    tags: ["fintech", "payments", "idempotency", "security", "global"],
    authorSkill: "backend-specialist",
    timestamp: "2026-08-05T09:15:00Z"
  },
  {
    id: "mem_04",
    title: "Agent Context: Healthcare HIPAA Encryption Policy",
    category: "agent_context",
    content: "Context: Patient records must be encrypted using AES-256-GCM. Unmasked PII must never appear in application logs or external API payloads.",
    tags: ["compliance", "hipaa", "security"],
    authorSkill: "security-principles",
    timestamp: "2026-08-07T11:45:00Z"
  }
];

export function exportMemoryContext(records: MemoryRecordData[]): string {
  const lines: string[] = [
    `# SkillOS Labs Inc Project Memory Context Export`,
    `# Exported: ${new Date().toISOString()}`,
    ``,
  ];

  records.forEach(r => {
    lines.push(`## [${r.category.toUpperCase()}] ${r.title}`);
    lines.push(`**Author Skill:** ${r.authorSkill ?? "User"} | **Date:** ${new Date(r.timestamp).toLocaleDateString()}`);
    lines.push(`**Tags:** ${r.tags.join(", ")}`);
    lines.push(``);
    lines.push(r.content);
    lines.push(``);
    lines.push(`---`);
    lines.push(``);
  });

  return lines.join("\n");
}

export async function getProjectMemories(userId?: string, category?: MemoryCategory): Promise<MemoryRecordData[]> {
  const where: any = {};
  if (category) where.category = category;
  if (userId) {
    where.OR = [
      { userId },
      { userId: null, isSeeded: true },
    ];
  } else {
    where.OR = [
      { userId: null, isSeeded: true },
    ];
  }

  const records = await prisma.memoryRecord.findMany({
    where,
    orderBy: { timestamp: "desc" },
  });

  return records.map((r) => ({
    id: r.id,
    title: r.title,
    category: r.category as MemoryCategory,
    content: r.content,
    tags: Array.isArray(r.tags) ? r.tags : [],
    isSeeded: r.isSeeded,
    authorSkill: r.authorSkill ?? undefined,
    timestamp: r.timestamp.toISOString(),
  }));
}

export async function addProjectMemory(record: Partial<MemoryRecordData> & { title: string; category: MemoryCategory; content: string; userId?: string | null }): Promise<void> {
  const newRecord = await prisma.memoryRecord.create({
    data: {
      id: record.id, // optional in Prisma schema (has default cuid)
      title: record.title,
      category: record.category,
      content: record.content,
      tags: record.tags ?? [],
      isSeeded: record.isSeeded ?? false,
      authorSkill: record.authorSkill,
      userId: record.userId ?? null,
      timestamp: record.timestamp ? new Date(record.timestamp) : new Date(),
    },
  });
  console.log(`[Memory Layer] Persisted new memory: [${newRecord.category}] ${newRecord.title}`);
}

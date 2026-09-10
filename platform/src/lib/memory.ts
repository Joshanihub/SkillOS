/**
 * SkillOS Platform — Memory Layer Service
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
    title: "Execution Pattern: M-Pesa Daraja STK Push Idempotency",
    category: "execution_pattern",
    content: "Pattern: M-Pesa webhooks must check checkoutRequestID against database transactions table before triggering credit updates to prevent double-crediting.",
    tags: ["fintech", "payments", "mpesa", "security"],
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
    `# SkillOS Project Memory Context Export`,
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

export async function getProjectMemories(category?: MemoryCategory): Promise<MemoryRecordData[]> {
  const records = await prisma.memoryRecord.findMany({
    where: category ? { category } : undefined,
    orderBy: { timestamp: "desc" }
  });
  
  return records.map((r: any) => ({
    id: r.id,
    title: r.title,
    category: r.category as MemoryCategory,
    content: r.content,
    tags: (() => {
      try {
        const parsed = JSON.parse(r.tags);
        return Array.isArray(parsed) ? parsed : [String(parsed)];
      } catch {
        return r.tags ? r.tags.split(",").map((t: string) => t.trim()).filter(Boolean) : [];
      }
    })(),
    isSeeded: r.isSeeded,
    authorSkill: r.authorSkill ?? undefined,
    timestamp: r.timestamp.toISOString()
  }));
}

export async function addProjectMemory(record: Partial<MemoryRecordData> & { title: string, category: MemoryCategory, content: string }): Promise<void> {
  const newRecord = await prisma.memoryRecord.create({
    data: {
      id: record.id, // optional in Prisma schema (has default cuid)
      title: record.title,
      category: record.category,
      content: record.content,
      tags: JSON.stringify(record.tags ?? []), // TODO: migrate to native array when switching to PostgreSQL
      isSeeded: record.isSeeded ?? false,
      authorSkill: record.authorSkill,
      timestamp: record.timestamp ? new Date(record.timestamp) : new Date(),
    }
  });
  console.log(`[Memory Layer] Persisted new memory: [${newRecord.category}] ${newRecord.title}`);
}

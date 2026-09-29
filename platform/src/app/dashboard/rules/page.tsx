import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RulesEditor, InitialRulesData } from "./RulesEditor";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Project Rules | SkillOS Labs Inc",
  description: "Configure workspace constraints and guidelines automatically injected into MCP skill executions.",
};

const DEFAULT_RULES_YAML = `# SkillOS Labs Inc Global Workspace Rules
# File: SkillOS Labs Inc.rules.yaml (or .SkillOS Labs Incrules)
# These constraints are automatically injected into every activate_skill execution.

version: "1.0"
workspace:
  name: "SkillOS Labs Inc Project"
  environment: "production"

engineering_standards:
  language: "typescript"
  framework: "nextjs-app-router"
  database: "postgresql-with-prisma"
  principles:
    - "Server components by default; reserve 'use client' only for interactive leaves."
    - "Zero unvalidated input: all network and user inputs must pass strict Zod schemas."
    - "No raw SQL: all relational data queries must use Prisma ORM bindings."
    - "Every external service failure must be handled explicitly with structured errors."

security_and_privacy:
  pii_policy: "strict_redaction"
  prohibited:
    - "Never log tokens, passwords, credentials, or customer PII in console or traces."
    - "Never commit raw secrets, .env files, or private keys to source control."
  cryptography:
    algorithm: "AES-256-GCM"
    key_derivation: "PBKDF2-SHA256"

agent_behavior:
  autonomy_level: "semi_autonomous"
  quality_gates:
    pre_execution: "verify_dependencies_and_syntax"
    pre_presentation: "run_pre_mortem_and_3am_test"
`;

export default async function RulesPage(): Promise<React.JSX.Element> {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?from=/dashboard/rules");
  }

  let initialRules: InitialRulesData = {
    id: null,
    title: "SkillOS Labs Inc.rules.yaml",
    content: DEFAULT_RULES_YAML,
    timestamp: null,
    isDefault: true,
  };

  try {
    const existing = await prisma.memoryRecord.findFirst({
      where: {
        userId: session.user.id,
        category: "standard",
        OR: [
          { title: "SkillOS Labs Inc.rules.yaml" },
          { tags: { has: "project_rules" } },
        ],
      },
      orderBy: { timestamp: "desc" },
      select: {
        id: true,
        title: true,
        content: true,
        timestamp: true,
      },
    });

    if (existing) {
      initialRules = {
        id: existing.id,
        title: existing.title,
        content: existing.content,
        timestamp: existing.timestamp.toISOString(),
        isDefault: false,
      };
    }
  } catch (error) {
    console.error("[rules-page] Failed to pre-fetch user rules:", error instanceof Error ? error.message : "unknown");
    // Graceful fallback to default rules
  }

  return <RulesEditor initialRules={initialRules} />;
}

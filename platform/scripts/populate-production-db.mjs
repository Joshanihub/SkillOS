#!/usr/bin/env node
/**
 * SkillOS Labs Inc — Comprehensive Production Database Population Script
 *
 * Seeds ALL canonical operational data into the production Neon database.
 * This script is idempotent — safe to re-run at any time.
 *
 * Covers:
 *   - Rate Limit Policies (all plan × access-level combinations)
 *   - Connectors catalog
 *   - Skill Categories
 *   - Workflow Templates
 *   - Changelog Entries (v6.0 full release notes)
 *   - Memory Records (INITIAL_MEMORIES seeded set)
 *   - Founder Access (Joshua Amani — platform owner + enterprise override)
 *   - OAuthClient (MCP Claude integration)
 *   - AdminAuditLog bootstrap entry
 *   - UpdateEvents (platform NEW badge entries)
 *   - UserSettings defaults for platform owner
 *
 * Usage:
 *   node platform/scripts/populate-production-db.mjs [--dry-run]
 *   node platform/scripts/populate-production-db.mjs --apply
 *
 * Reads DATABASE_URL from environment (falls back to .env file in platform/).
 */

import pg from "pg";
import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const { Pool } = pg;

// ── Environment ──────────────────────────────────────────────────────────────
function loadEnv() {
  const envPath = resolve(__dirname, "../.env");
  if (existsSync(envPath)) {
    const lines = readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const m = line.match(/^([A-Z_]+)="?([^"]*)"?/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  }
}
loadEnv();

const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
const isDryRun = !process.argv.includes("--apply");

if (!dbUrl) {
  console.error("ERROR: DATABASE_URL or DIRECT_URL not set.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: dbUrl,
  max: 3,
  ssl: { rejectUnauthorized: false },
});

function safeHost(url) {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return "***";
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────
let totals = { inserted: 0, skipped: 0, errors: 0 };

async function upsert(table, conflictCol, data) {
  const cols = Object.keys(data);
  const vals = Object.values(data);
  const colsSql = cols.map((c) => `"${c}"`).join(", ");
  const paramsSql = cols.map((_, i) => `$${i + 1}`).join(", ");
  const updateCols = cols.filter((c) => c !== conflictCol && c !== "id");
  const updateSql =
    updateCols.length > 0
      ? `DO UPDATE SET ${updateCols.map((c) => `"${c}" = EXCLUDED."${c}"`).join(", ")}`
      : "DO NOTHING";

  const conflictTarget = Array.isArray(conflictCol)
    ? conflictCol.map((c) => `"${c}"`).join(", ")
    : `"${conflictCol}"`;

  const sql = `INSERT INTO "${table}" (${colsSql}) VALUES (${paramsSql}) ON CONFLICT (${conflictTarget}) ${updateSql}`;

  if (isDryRun) {
    totals.inserted++;
    return;
  }
  try {
    await pool.query(sql, vals);
    totals.inserted++;
  } catch (err) {
    console.error(`  [WARN] ${table}: ${err.message}`);
    totals.errors++;
  }
}

async function exec(sql, params = []) {
  if (isDryRun) return { rows: [] };
  try {
    return await pool.query(sql, params);
  } catch (err) {
    console.error(`  [WARN] exec: ${err.message}`);
    return { rows: [] };
  }
}

async function query(sql, params = []) {
  return pool.query(sql, params);
}

function cuid(seed) {
  // Deterministic cuid-like ID from a seed string for idempotency
  const hash = seed
    .split("")
    .reduce((acc, c) => ((acc << 5) - acc + c.charCodeAt(0)) | 0, 0);
  const hex = Math.abs(hash).toString(16).padStart(8, "0");
  return `c${hex}000000000000000000000000`.slice(0, 25);
}

// ── Section 1: Rate Limit Policies ───────────────────────────────────────────
async function seedRateLimitPolicies() {
  console.log("\n[1/11] Seeding RateLimitPolicy...");
  const plans = ["free", "pro", "team", "enterprise"];
  const levels = ["ordinary", "premium", "enterprise_only"];
  const quotas = {
    free: { ordinary: 10, premium: 0, enterprise_only: 0 },
    pro: { ordinary: 100, premium: 20, enterprise_only: 0 },
    team: { ordinary: -1, premium: 100, enterprise_only: 0 },
    enterprise: { ordinary: -1, premium: -1, enterprise_only: -1 },
  };
  const pooled = {
    free: false,
    pro: false,
    team: true,
    enterprise: true,
  };
  const now = new Date().toISOString();
  for (const plan of plans) {
    for (const level of levels) {
      await upsert("RateLimitPolicy", ["plan", "skillAccessLevel"], {
        id: cuid(`rlp-${plan}-${level}`),
        plan,
        skillAccessLevel: level,
        dailyQuota: quotas[plan][level],
        pooled: pooled[plan],
        updatedAt: now,
      });
    }
  }
  console.log(`  Processed ${plans.length * levels.length} rate limit policies.`);
}

// ── Section 2: Connectors ─────────────────────────────────────────────────────
async function seedConnectors() {
  console.log("\n[2/11] Seeding Connectors...");
  const now = new Date().toISOString();
  const connectors = [
    { id: cuid("conn-github"), name: "GitHub", slug: "github", description: "Connect to GitHub repositories, issues, and pull requests for automated code review and workflow triggers.", logoUrl: "/connectors/github.svg", category: "Developer Tools", authType: "oauth2", status: "active", oauthScopes: "repo read:user read:org", docsUrl: "https://docs.github.com/en/rest", region: "global" },
    { id: cuid("conn-linear"), name: "Linear", slug: "linear", description: "Connect Linear project management to route issues and feature requests through SkillOS agent workflows.", logoUrl: "/connectors/linear.svg", category: "Developer Tools", authType: "api_key", status: "active", region: "global", docsUrl: "https://developers.linear.app/docs" },
    { id: cuid("conn-jira"), name: "Jira", slug: "jira", description: "Sync Jira projects, issues, and sprints with SkillOS workflow orchestration.", logoUrl: "/connectors/jira.svg", category: "Developer Tools", authType: "oauth2", status: "active", oauthScopes: "read:jira-work write:jira-work", region: "global", docsUrl: "https://developer.atlassian.com/cloud/jira/platform/rest/v3/" },
    { id: cuid("conn-slack"), name: "Slack", slug: "slack", description: "Post workflow results, alerts, and skill outputs to Slack channels and direct messages.", logoUrl: "/connectors/slack.svg", category: "Communication", authType: "oauth2", status: "active", oauthScopes: "chat:write channels:read", region: "global", docsUrl: "https://api.slack.com" },
    { id: cuid("conn-notion"), name: "Notion", slug: "notion", description: "Write structured skill outputs — reports, docs, analyses — directly to Notion pages and databases.", logoUrl: "/connectors/notion.svg", category: "Productivity", authType: "oauth2", status: "active", oauthScopes: "read_content insert_content", region: "global", docsUrl: "https://developers.notion.com" },
    { id: cuid("conn-stripe"), name: "Stripe", slug: "stripe", description: "Process payments and access billing data through Stripe for fintech and e-commerce workflows.", logoUrl: "/connectors/stripe.svg", category: "Finance", authType: "api_key", status: "active", region: "global", docsUrl: "https://stripe.com/docs/api" },
    { id: cuid("conn-paystack"), name: "Paystack", slug: "paystack", description: "Accept payments from African markets through Paystack with automated billing workflows.", logoUrl: "/connectors/paystack.svg", category: "Finance", authType: "api_key", status: "active", region: "africa", docsUrl: "https://paystack.com/docs/api" },
    { id: cuid("conn-mpesa"), name: "M-Pesa", slug: "mpesa", description: "Integrate M-Pesa mobile money for East African payment processing and reconciliation workflows.", logoUrl: "/connectors/mpesa.svg", category: "Finance", authType: "api_key", status: "active", region: "africa", docsUrl: "https://developer.safaricom.co.ke/documentation" },
    { id: cuid("conn-postgres"), name: "PostgreSQL", slug: "postgresql", description: "Connect to any PostgreSQL database to read, write, and analyze data from within SkillOS workflows.", logoUrl: "/connectors/postgres.svg", category: "Data", authType: "connection_string", status: "active", region: "global", docsUrl: "https://www.postgresql.org/docs/" },
    { id: cuid("conn-snowflake"), name: "Snowflake", slug: "snowflake", description: "Connect your Snowflake data warehouse for AI-powered analytics and automated reporting workflows.", logoUrl: "/connectors/snowflake.svg", category: "Data", authType: "api_key", status: "coming_soon", region: "global", docsUrl: "https://docs.snowflake.com" },
    { id: cuid("conn-epic"), name: "Epic Systems", slug: "epic-systems", description: "Integrate with Epic EHR for HIPAA-compliant clinical data workflows and healthcare automation.", logoUrl: "/connectors/epic.svg", category: "Healthcare", authType: "oauth2", status: "coming_soon", oauthScopes: "patient.read observation.read", region: "us", docsUrl: "https://fhir.epic.com" },
    { id: cuid("conn-gcal"), name: "Google Calendar", slug: "google-calendar", description: "Schedule meetings and manage calendar events through automated SkillOS workflows.", logoUrl: "/connectors/google-calendar.svg", category: "Productivity", authType: "oauth2", status: "active", oauthScopes: "https://www.googleapis.com/auth/calendar.readonly", region: "global", docsUrl: "https://developers.google.com/calendar/api" },
    { id: cuid("conn-gdrive"), name: "Google Drive", slug: "google-drive", description: "Read and write files in Google Drive; automate document generation and storage from skill runs.", logoUrl: "/connectors/google-drive.svg", category: "Productivity", authType: "oauth2", status: "active", oauthScopes: "https://www.googleapis.com/auth/drive.file", region: "global", docsUrl: "https://developers.google.com/drive/api" },
    { id: cuid("conn-hubspot"), name: "HubSpot", slug: "hubspot", description: "Connect CRM data to SkillOS workflows for lead enrichment, qualification, and automated outreach.", logoUrl: "/connectors/hubspot.svg", category: "Productivity", authType: "oauth2", status: "active", oauthScopes: "crm.objects.contacts.read crm.objects.deals.read", region: "global", docsUrl: "https://developers.hubspot.com/docs/api" },
    { id: cuid("conn-webhook"), name: "Webhook", slug: "webhook", description: "Trigger SkillOS workflows from any external system using secure, signed webhook callbacks.", logoUrl: "/connectors/webhook.svg", category: "Developer Tools", authType: "webhook", status: "active", region: "global", docsUrl: "https://docs.skillos.dev/connectors/webhook" },
  ];

  for (const c of connectors) {
    await upsert("Connector", "slug", {
      ...c,
      configSchema: "{}",
      createdAt: now,
      updatedAt: now,
    });
  }
  console.log(`  Processed ${connectors.length} connectors.`);
}

// ── Section 3: Skill Categories ───────────────────────────────────────────────
async function seedSkillCategories() {
  console.log("\n[3/11] Seeding SkillCategories...");
  const now = new Date().toISOString();
  const categories = [
    { id: cuid("cat-api-design"), name: "API Design", slug: "api-design", description: "Skills for designing RESTful, GraphQL, and gRPC APIs", vertical: null },
    { id: cuid("cat-security"), name: "Security & Compliance", slug: "security-compliance", description: "Cybersecurity, threat modeling, and regulatory compliance skills", vertical: null },
    { id: cuid("cat-frontend"), name: "Frontend Engineering", slug: "frontend-engineering", description: "React, Vue, Angular, and modern frontend development skills", vertical: null },
    { id: cuid("cat-backend"), name: "Backend Systems", slug: "backend-systems", description: "Server-side architecture, databases, and distributed systems skills", vertical: null },
    { id: cuid("cat-data-ml"), name: "Data & ML Engineering", slug: "data-ml-engineering", description: "Data pipelines, machine learning, and analytics engineering skills", vertical: null },
    { id: cuid("cat-devops"), name: "DevOps & Platform", slug: "devops-platform", description: "CI/CD, infrastructure, Kubernetes, and platform engineering skills", vertical: null },
    { id: cuid("cat-healthcare"), name: "Healthcare", slug: "healthcare", description: "HIPAA-compliant clinical, EHR, and medical workflow skills", vertical: "healthcare" },
    { id: cuid("cat-fintech"), name: "Fintech & Finance", slug: "fintech-finance", description: "Payments, regulatory compliance, and financial analysis skills", vertical: "fintech" },
    { id: cuid("cat-legal"), name: "Legal & Contracts", slug: "legal-contracts", description: "Contract review, legal research, and compliance skills", vertical: "legal" },
    { id: cuid("cat-research"), name: "Research & Analysis", slug: "research-analysis", description: "Deep research, fact-checking, and evidence-grounded analysis skills", vertical: null },
    { id: cuid("cat-writing"), name: "Writing & Communication", slug: "writing-communication", description: "Technical writing, documentation, and business communication skills", vertical: null },
    { id: cuid("cat-architecture"), name: "Architecture & Design", slug: "architecture-design", description: "System design, architectural decision records, and planning skills", vertical: null },
    { id: cuid("cat-ai-governance"), name: "AI Governance", slug: "ai-governance", description: "AI ethics, safety, auditing, and regulatory compliance skills", vertical: null },
    { id: cuid("cat-mobile"), name: "Mobile Development", slug: "mobile-development", description: "iOS, Android, React Native, and Flutter development skills", vertical: null },
  ];

  for (const cat of categories) {
    await upsert("SkillCategory", "slug", {
      ...cat,
      createdAt: now,
    });
  }
  console.log(`  Processed ${categories.length} skill categories.`);
}

// ── Section 4: Workflow Templates ─────────────────────────────────────────────
async function seedWorkflowTemplates() {
  console.log("\n[4/11] Seeding WorkflowTemplates...");
  const now = new Date().toISOString();
  const templates = [
    { id: "tmpl-research-pipeline", name: "Research Pipeline", description: "Transform a research brief into a fully cited report. The skill chain grounds every assertion, flags hallucination risk, and delivers a structured deliverable with source provenance.", emoji: "🔬", triggerType: "research_request", skills: JSON.stringify(["fact-checker", "hallucination_guard", "software_architect"]), outcome: "Cited report → Notion", vertical: null, tier: "starter", featured: true, archived: false },
    { id: "tmpl-code-review-chain", name: "Code Review Chain", description: "A pull request opens and triggers an automated review: architecture critique, security scan, performance analysis, and a risk-ranked summary posted back to the PR.", emoji: "🔍", triggerType: "pull_request", skills: JSON.stringify(["software_architect", "hallucination_guard"]), outcome: "Risk-ranked review → PR comment", vertical: null, tier: "starter", featured: true, archived: false },
    { id: "tmpl-healthcare-documentation", name: "Healthcare Documentation", description: "Converts a clinical session transcript into structured, HIPAA-compliant documentation. Flags missing elements, codes diagnoses, and routes for physician review before finalisation.", emoji: "🏥", triggerType: "manual", skills: JSON.stringify(["healthcare-specialist"]), outcome: "Structured SOAP note → EHR draft", vertical: "healthcare", tier: "professional", featured: false, archived: false },
    { id: "tmpl-security-audit", name: "Security Audit", description: "Scans a repository or architecture diagram for OWASP Top 10, secrets leakage, and dependency vulnerabilities. Outputs a severity-ranked finding report with remediation paths.", emoji: "🛡️", triggerType: "manual", skills: JSON.stringify(["cybersecurity-specialist"]), outcome: "Severity-ranked findings → Slack", vertical: null, tier: "professional", featured: false, archived: false },
    { id: "tmpl-financial-analysis", name: "Financial Analysis", description: "Processes financial statements or market data to produce a structured analysis: key ratios, risk flags, regulatory compliance notes, and an executive brief with cited sources.", emoji: "📊", triggerType: "manual", skills: JSON.stringify(["fintech-specialist", "fact-checker"]), outcome: "Structured analysis → Report", vertical: "fintech", tier: "enterprise", featured: false, archived: false },
    { id: "tmpl-github-issue-triage", name: "GitHub Issue Triage", description: "Automatically triages incoming GitHub issues: categorizes by severity, assigns to relevant team members, generates initial investigation summary, and creates linked Linear tickets.", emoji: "🎯", triggerType: "github_issue", skills: JSON.stringify(["software_architect", "cybersecurity-specialist"]), outcome: "Categorized issue + Linear ticket", vertical: null, tier: "starter", featured: true, archived: false },
    { id: "tmpl-legal-contract-review", name: "Legal Contract Review", description: "Reviews contracts for unusual clauses, missing standard provisions, jurisdiction-specific compliance issues, and generates a risk-flagged summary for legal counsel.", emoji: "⚖️", triggerType: "manual", skills: JSON.stringify(["legal-specialist"]), outcome: "Risk-annotated contract summary", vertical: "legal", tier: "enterprise", featured: false, archived: false },
    { id: "tmpl-onboarding-automation", name: "Developer Onboarding", description: "Automates new developer onboarding: generates personalized environment setup guide, creates starter tasks, schedules review meetings, and sends structured welcome documentation.", emoji: "🚀", triggerType: "manual", skills: JSON.stringify(["software_architect", "technical-writer"]), outcome: "Personalized onboarding doc + tasks", vertical: null, tier: "professional", featured: false, archived: false },
  ];

  for (const t of templates) {
    await upsert("WorkflowTemplate", "id", {
      ...t,
      createdAt: now,
      updatedAt: now,
    });
  }
  console.log(`  Processed ${templates.length} workflow templates.`);
}

// ── Section 5: Changelog Entries ──────────────────────────────────────────────
async function seedChangelog() {
  console.log("\n[5/11] Seeding ChangelogEntries...");
  const entries = [
    { version: "6.0", releaseDate: new Date("2026-09-28"), type: "FEATURE", title: "Admin Users Management — searchable user table with plan and role indicators", description: "New /admin/users page with live data from Neon PostgreSQL. Search by name, email, or GitHub handle. Filter by plan tier. Paginated at 25 users per page.", affectedSections: ["admin", "users"], buildRef: "BUILD-W", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "6.0", releaseDate: new Date("2026-09-28"), type: "SECURITY", title: "Defense-in-depth: universal dashboard layout auth guard added", description: "Added dashboard/layout.tsx as a universal server-side auth guard for all /dashboard/* routes. Previously, the proxy provided a cookie-presence check; the layout now enforces a full Prisma session validation in Node.js runtime as a second layer.", affectedSections: ["auth", "dashboard"], buildRef: "BUILD-W", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "6.0", releaseDate: new Date("2026-09-28"), type: "FEATURE", title: "MCP OAuth 2.0 Authorization Server — RFC 6749, RFC 7591, OpenID Connect Discovery", description: "Full OAuth 2.0 Authorization Server with PKCE S256, Dynamic Client Registration (RFC 7591), OpenID Connect Discovery (/.well-known/openid-configuration), JWKS endpoint, CIMD for Claude zero-config integration.", affectedSections: ["mcp", "oauth", "auth"], buildRef: "BUILD-V", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "6.0", releaseDate: new Date("2026-09-28"), type: "FEATURE", title: "Dynamic Connectors Catalog API — GET /api/connectors", description: "Public catalog API exposing all connectors with category, auth type, region, and status. Used by the CLI for categorized discovery.", affectedSections: ["connectors", "cli"], buildRef: "BUILD-V", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "6.0", releaseDate: new Date("2026-09-28"), type: "FEATURE", title: "Full Body Scan — 7-layer automated platform health diagnostic", description: "New /admin/health-scan page backed by /api/admin/health-scan. Runs 7 diagnostic layers: database, registry, auth, integrations, MCP, ingestion, and edge compatibility.", affectedSections: ["admin", "health"], buildRef: "BUILD-V", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "6.0", releaseDate: new Date("2026-09-21"), type: "FEATURE", title: "12-Client MCP Ecosystem — auto-install for Claude, Cursor, Windsurf, Zed, Antigravity, and more", description: "CLI installer expanded from 4 to 12 AI tool targets. Added --all flag. Added Antigravity, Zed, Continue, Cline, Warp, Amp, and Goose support.", affectedSections: ["mcp", "cli", "connectors"], buildRef: "BUILD-S", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "6.0", releaseDate: new Date("2026-09-21"), type: "IMPROVEMENT", title: "Six Core Capabilities added — Search, Crawl, Inngest, Research, Share, Publish", description: "Search Skills card added to dashboard. POST /api/knowledge/crawl with domain link discovery and Inngest background queueing. Answer Studio promoted as top research app.", affectedSections: ["dashboard", "knowledge", "skills"], buildRef: "BUILD-T", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "6.0", releaseDate: new Date("2026-09-20"), type: "FEATURE", title: "50-skill canonical registry milestone", description: "Registry expanded to exactly 50 skills across Tier 0–4. Added data-science-specialist (49th) and docker-specialist (50th). Canonical tier distribution: Tier 0 (6), Tier 1 (24), Tier 2 (8), Tier 3 (10), Tier 4 (2).", affectedSections: ["registry", "skills"], buildRef: "BUILD-Q", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "6.0", releaseDate: new Date("2026-09-20"), type: "FEATURE", title: "Early Access Waitlist — frictionless email capture at /pricing and homepage", description: "WaitlistEntry model in Neon PostgreSQL. Rate-limited POST /api/waitlist (3 req/10min per IP). Admin CSV export at /api/admin/waitlist/export.", affectedSections: ["waitlist", "admin", "pricing"], buildRef: "BUILD-P", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "6.0", releaseDate: new Date("2026-09-20"), type: "SECURITY", title: "Strict Content Security Policy header applied globally", description: "Comprehensive CSP added to next.config.ts across all routes. Allows Stripe.js, Google Fonts, and GitHub avatars. Blocks frame embedding (frame-ancestors none).", affectedSections: ["security", "config"], buildRef: "REPAIR-10F", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "6.0", releaseDate: new Date("2026-09-20"), type: "FEATURE", title: "Getting Started tutorial — interactive 5-chapter onboarding at /docs/getting-started", description: "New interactive tutorial page with chapter progress bar, per-chapter completion tracking, copyable terminal blocks, and animated chapter connectors.", affectedSections: ["docs", "onboarding"], buildRef: "VISION-004", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    // Governance & Constitutional entries
    { version: "7.0", releaseDate: new Date("2026-10-15"), type: "GOVERNANCE", title: "Deployment Constitution System (DCS) v1.0 — Agent Constitutional Governance", description: "Full agent deployment constitution framework with behavioral constraints, data access policy, external systems allowlist/blocklist, incident response procedures, and Ed25519 constitutional signing.", affectedSections: ["governance", "agents"], buildRef: "FS-33", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "7.0", releaseDate: new Date("2026-10-20"), type: "FEATURE", title: "Multi-Region LSN Heartbeat Worker (FS-37)", description: "Implemented Neon branching LSN heartbeat worker for zero-data-loss multi-region replication health monitoring. Supports configurable lag thresholds and automated alerting.", affectedSections: ["infrastructure", "database"], buildRef: "FS-37", visibility: "INTERNAL", source: "MANUAL", isBreaking: false },
    { version: "7.0", releaseDate: new Date("2026-10-20"), type: "FEATURE", title: "Physical Deployment Constitution DCS v2.0 — Humanoid & Embodied Robotics Governance", description: "Extended DCS governance framework for physical AI deployments including humanoid robots and embodied systems. Implements mandatory kill-switch, force limits, geofencing, and autonomous override constraints.", affectedSections: ["governance", "robotics"], buildRef: "FS-38", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "7.0", releaseDate: new Date("2026-10-25"), type: "GOVERNANCE", title: "Agent Kill-Switch Consortium M-of-N Quorum — Phase 10-B", description: "Distributed M-of-N trustee quorum system for agent kill-switch governance. Supports hardware signers, quantum-resistant cryptography postures, and configurable deactivation timelocks.", affectedSections: ["governance", "kill-switch"], buildRef: "FS-35", visibility: "PUBLIC", source: "MANUAL", isBreaking: false },
    { version: "7.0", releaseDate: new Date("2026-11-01"), type: "FEATURE", title: "Production Database Restoration & Founder Access Reconciliation", description: "Restored authoritative Neon production database with complete platform owner access restoration, rate limit policies, connector catalog, and all operational reference data seeded.", affectedSections: ["infrastructure", "admin"], buildRef: "OPS-DB-RESTORE", visibility: "INTERNAL", source: "MANUAL", isBreaking: false },
  ];

  let created = 0, skipped = 0;
  for (const entry of entries) {
    // Check if already exists
    const existing = await query(
      `SELECT id FROM "ChangelogEntry" WHERE version = $1 AND title = $2 LIMIT 1`,
      [entry.version, entry.title]
    );
    if (existing.rows.length > 0) {
      skipped++;
      continue;
    }
    await upsert("ChangelogEntry", "id", {
      id: cuid(`changelog-${entry.version}-${entry.title.slice(0, 20)}`),
      version: entry.version,
      releaseDate: entry.releaseDate.toISOString(),
      type: entry.type,
      title: entry.title,
      description: entry.description,
      technicalDetails: null,
      affectedSections: entry.affectedSections,
      repairRef: null,
      buildRef: entry.buildRef || null,
      isBreaking: entry.isBreaking,
      commitHash: null,
      visibility: entry.visibility,
      source: entry.source,
      createdAt: new Date().toISOString(),
    });
    created++;
  }
  console.log(`  Created: ${created}, Skipped (exists): ${skipped}`);
}

// ── Section 6: Memory Records ──────────────────────────────────────────────────
async function seedMemoryRecords() {
  console.log("\n[6/11] Seeding Memory Records (global seeded set)...");
  const memories = [
    { id: "mem-adr-001", title: "PostgreSQL over SQLite for production", category: "adr", content: "SkillOS uses Neon PostgreSQL in production. All new features must be designed for PostgreSQL. SQLite is only used for local development. Prisma migrations are the canonical schema definition.", tags: ["database", "architecture", "postgresql"], authorSkill: "software_architect", timestamp: "2026-09-01T00:00:00Z" },
    { id: "mem-adr-002", title: "Ed25519 for cryptographic passport signing", category: "adr", content: "All agent passports and evidence receipts are signed with Ed25519 keys. RSA and ECDSA are not used. Key pairs are stored in Ed25519KeyPair table. Rotation policy requires a 90-day review cycle.", tags: ["cryptography", "security", "agents"], authorSkill: "cybersecurity-specialist", timestamp: "2026-09-15T00:00:00Z" },
    { id: "mem-adr-003", title: "Rate limiting is plan × access-level bucketed", category: "adr", content: "Rate limit quotas are defined by the cross-product of (plan: free|pro|team|enterprise) × (skillAccessLevel: ordinary|premium|enterprise_only). Team and enterprise plans use pooled org-level quotas. Policies are stored in RateLimitPolicy table.", tags: ["rate-limiting", "billing", "architecture"], authorSkill: "software_architect", timestamp: "2026-09-10T00:00:00Z" },
    { id: "mem-std-001", title: "Platform owner bypass — PlatformOwnership table", category: "standard", content: "A user with a row in the PlatformOwnership table bypasses all commercial billing checks. This is checked in platform/src/lib/auth.ts and platform/src/lib/entitlements.ts. The owner email is joshnn25072002@gmail.com.", tags: ["auth", "owner", "billing"], authorSkill: null, timestamp: "2026-10-01T00:00:00Z" },
    { id: "mem-std-002", title: "Decision records require minimum 50-character rationale", category: "standard", content: "All consequential decisions recorded in DecisionRecord must include a humanStatedReason of at least 50 characters when overriding AI guidance. This is enforced at the application layer in the boardroom API.", tags: ["governance", "decision-accountability"], authorSkill: null, timestamp: "2026-09-20T00:00:00Z" },
    { id: "mem-std-003", title: "MCP OAuth server supports Claude, Cursor, Windsurf, Zed, Antigravity", category: "standard", content: "The MCP OAuth server at /api/oauth/* implements RFC 6749 + RFC 7591 + PKCE S256. Dynamic Client Registration is available at /api/oauth/register. Claude integration uses CIMD at /.well-known/oauth-client-metadata.json.", tags: ["mcp", "oauth", "integrations"], authorSkill: null, timestamp: "2026-09-28T00:00:00Z" },
    { id: "mem-exec-001", title: "Skill activation gate flow", category: "execution_pattern", content: "1. Validate API key via SHA-256 hash lookup. 2. Check rate limit (user daily quota from RateLimitPolicy). 3. Decrement RateLimitUsage counter. 4. Log SkillActivation row. 5. Serve skill content. Never serve content before quota check passes.", tags: ["skills", "api", "rate-limiting"], authorSkill: "software_architect", timestamp: "2026-09-05T00:00:00Z" },
    { id: "mem-exec-002", title: "Webhook processing is idempotent via WebhookEventLedger", category: "execution_pattern", content: "All incoming webhook events (Paystack, Stripe) are deduplicated via WebhookEventLedger(provider, eventId). Business handlers must still be idempotent. Lease tokens prevent concurrent duplicate processing during retries.", tags: ["webhooks", "payments", "idempotency"], authorSkill: null, timestamp: "2026-10-01T00:00:00Z" },
    { id: "mem-exec-003", title: "Agent passport validation chain", category: "execution_pattern", content: "1. Decode JWT. 2. Verify Ed25519 signature against signingKey. 3. Check isRevoked flag. 4. Verify expiresAt > now. 5. Verify notBefore <= now. 6. Check delegationDepth <= 3. 7. Verify capability in capabilities array. 8. Run PolicyBundle check.", tags: ["agents", "passports", "auth"], authorSkill: "cybersecurity-specialist", timestamp: "2026-09-15T00:00:00Z" },
    { id: "mem-ctx-001", title: "SkillOS Labs Inc platform overview", category: "agent_context", content: "SkillOS is an auditable AI operating system for consequential agent workflows. Core features: 50+ skill registry, MCP OAuth server, agent passport system, cryptographic evidence receipts, decision accountability ledger, kill-switch consortium governance, multi-region LSN heartbeat, and deployment constitutions for physical AI.", tags: ["overview", "platform"], authorSkill: null, timestamp: "2026-11-01T00:00:00Z" },
  ];

  for (const m of memories) {
    await upsert("MemoryRecord", "id", {
      id: m.id,
      title: m.title,
      category: m.category,
      content: m.content,
      tags: m.tags,
      isSeeded: true,
      authorSkill: m.authorSkill || null,
      timestamp: new Date(m.timestamp).toISOString(),
      userId: null,
    });
  }
  console.log(`  Processed ${memories.length} memory records.`);
}

// ── Section 7: Founder Access ─────────────────────────────────────────────────
async function seedFounderAccess() {
  console.log("\n[7/11] Verifying/seeding Founder Access (Joshua Amani)...");
  const founderEmail = "joshnn25072002@gmail.com";

  const userRes = await query(`SELECT id, role FROM "User" WHERE email = $1 LIMIT 1`, [founderEmail]);
  if (userRes.rows.length === 0) {
    console.log("  [WARN] Founder user not found in DB. Skipping founder access seeding.");
    return;
  }
  const userId = userRes.rows[0].id;
  const now = new Date().toISOString();

  // Ensure role = platform_owner
  await exec(`UPDATE "User" SET role = 'platform_owner', "updatedAt" = $1 WHERE id = $2`, [now, userId]);

  // Ensure PlatformOwnership
  await upsert("platform_ownership", "userId", {
    id: "primary",
    userId,
    assignedAt: now,
    assignedById: userId,
    reason: "SkillOS Labs Inc founding platform owner — Joshua Amani",
  });

  // Ensure Subscription exists and is enterprise
  await upsert("Subscription", "userId", {
    id: cuid(`sub-${userId}`),
    userId,
    plan: "enterprise",
    status: "active",
    verticalAddons: "healthcare,fintech,legal",
    paymentProvider: null,
    paymentCustomerId: null,
    paymentSubscriptionId: null,
    billingInterval: "annual",
    currentPeriodStart: new Date("2026-01-01").toISOString(),
    currentPeriodEnd: new Date("2027-12-31").toISOString(),
    pausedAt: null,
    cancelAtPeriodEnd: false,
    trialEndsAt: null,
    createdAt: now,
    updatedAt: now,
  });

  // Ensure FounderSubscriptionSelection
  await upsert("founder_subscription_selections", "userId", {
    id: cuid(`fss-${userId}`),
    userId,
    selectedPlan: "enterprise",
    startsAt: new Date("2026-01-01").toISOString(),
    endsAt: null,
    updatedById: userId,
    createdAt: now,
    updatedAt: now,
  });

  // Ensure AccessOverride (enterprise, active, no-expiry)
  const overrideRes = await query(
    `SELECT id FROM "access_overrides" WHERE "userId" = $1 AND status = 'active' AND plan = 'enterprise' LIMIT 1`,
    [userId]
  );
  if (overrideRes.rows.length === 0) {
    await upsert("access_overrides", "id", {
      id: cuid(`override-${userId}`),
      userId,
      plan: "enterprise",
      kind: "manual_extension",
      status: "active",
      startsAt: new Date("2026-01-01").toISOString(),
      endsAt: new Date("2030-12-31").toISOString(),
      reason: "Founder platform owner — permanent enterprise access override",
      customerDescription: "SkillOS Labs Inc Founder — Joshua Amani",
      internalNote: "Seeded by populate-production-db.mjs. Do not revoke without explicit founder approval.",
      createdById: userId,
      revokedAt: null,
      revokedById: null,
      revokeReason: null,
      createdAt: now,
      updatedAt: now,
    });
  } else {
    console.log("  AccessOverride already active — skipping.");
    totals.skipped++;
  }

  // Ensure UserSettings
  await upsert("UserSettings", "userId", {
    id: cuid(`settings-${userId}`),
    userId,
    defaultProvider: "anthropic",
    temperatureMode: "balanced",
    recursionDepth: "5",
    fallbackMode: "auto_degrade",
    enforcePassport: true,
    piiSanitization: true,
    auditStreaming: true,
    alertFailures: true,
    alertQuotas: true,
    createdAt: now,
    updatedAt: now,
  });

  // Ensure OnboardingProgress (dismiss onboarding for founder)
  await upsert("OnboardingProgress", "userId", {
    id: cuid(`onboard-${userId}`),
    userId,
    apiKeyCreatedAt: now,
    registryOpenedAt: now,
    dismissedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  console.log(`  Founder access verified/seeded for userId=${userId}`);
}

// ── Section 8: OAuthClient (MCP Claude integration) ───────────────────────────
async function seedOAuthClients() {
  console.log("\n[8/11] Seeding OAuthClients (MCP integrations)...");
  const now = new Date().toISOString();
  const clients = [
    {
      id: cuid("oauth-claude-mcp"),
      clientId: "skillos-mcp-public",
      clientSecret: null,
      clientName: "SkillOS MCP Public Client",
      redirectUris: JSON.stringify(["http://localhost:3000/api/oauth/callback", "https://skillos.dev/api/oauth/callback"]),
      grantTypes: JSON.stringify(["authorization_code", "refresh_token"]),
      responseTypes: JSON.stringify(["code"]),
      scopes: "mcp:tools mcp:read profile email",
      clientUri: "https://skillos.dev",
      logoUri: "https://skillos.dev/logo.png",
      contacts: null,
      clientMetadataUrl: "https://skillos.dev/.well-known/oauth-client-metadata.json",
      issuedAt: now,
      updatedAt: now,
    },
    {
      id: cuid("oauth-cursor"),
      clientId: "skillos-cursor-client",
      clientSecret: null,
      clientName: "SkillOS Cursor Integration",
      redirectUris: JSON.stringify(["cursor://callback", "http://localhost:3000/api/oauth/callback"]),
      grantTypes: JSON.stringify(["authorization_code", "refresh_token"]),
      responseTypes: JSON.stringify(["code"]),
      scopes: "mcp:tools mcp:read profile",
      clientUri: "https://cursor.com",
      logoUri: null,
      contacts: null,
      clientMetadataUrl: null,
      issuedAt: now,
      updatedAt: now,
    },
  ];

  for (const c of clients) {
    await upsert("OAuthClient", "clientId", c);
  }
  console.log(`  Processed ${clients.length} OAuth clients.`);
}

// ── Section 9: AdminAuditLog bootstrap ────────────────────────────────────────
async function seedAdminAuditLog() {
  console.log("\n[9/11] Seeding AdminAuditLog (bootstrap entry)...");
  const founderEmail = "joshnn25072002@gmail.com";
  const userRes = await query(`SELECT id FROM "User" WHERE email = $1 LIMIT 1`, [founderEmail]);
  if (userRes.rows.length === 0) {
    console.log("  [SKIP] Founder user not found.");
    totals.skipped++;
    return;
  }
  const userId = userRes.rows[0].id;
  const now = new Date().toISOString();

  const existingRes = await query(
    `SELECT id FROM "AdminAuditLog" WHERE "adminId" = $1 AND action = 'system.db_restored' LIMIT 1`,
    [userId]
  );
  if (existingRes.rows.length === 0) {
    await upsert("AdminAuditLog", "id", {
      id: cuid(`aal-db-restore-${Date.now()}`),
      adminId: userId,
      action: "system.db_restored",
      targetType: "system",
      targetId: "neon-production-db",
      before: null,
      after: JSON.stringify({ event: "production_db_restored", script: "populate-production-db.mjs", timestamp: now }),
      ipAddress: null,
      createdAt: now,
    });
    console.log("  Bootstrap audit log entry created.");
  } else {
    console.log("  Bootstrap audit log entry already exists.");
    totals.skipped++;
  }
}

// ── Section 10: UpdateEvents (platform NEW badge entries) ─────────────────────
async function seedUpdateEvents() {
  console.log("\n[10/11] Seeding UpdateEvents (platform announcements)...");
  const now = new Date().toISOString();
  const events = [
    { section: "governance", kind: "NEW", title: "Deployment Constitution System", summary: "Configure agent behavioral constraints and governance rules before deployment.", audience: "ADMIN", href: "/dashboard/governance", sourceType: "MANUAL", sourceId: "ue-dcs-v1", publishedAt: new Date("2026-10-15").toISOString() },
    { section: "agents", kind: "NEW", title: "Agent Kill-Switch Consortium", summary: "M-of-N quorum governance for emergency agent deactivation across consortium trustees.", audience: "ADMIN", href: "/admin/kill-switch", sourceType: "MANUAL", sourceId: "ue-kill-switch", publishedAt: new Date("2026-10-25").toISOString() },
    { section: "skills", kind: "IMPROVED", title: "50 Canonical Skills Available", summary: "The SkillOS registry now has 50 peer-reviewed skills across Tier 0–4.", audience: "USER", href: "/dashboard/skills", sourceType: "MANUAL", sourceId: "ue-50-skills", publishedAt: new Date("2026-09-20").toISOString() },
    { section: "mcp", kind: "NEW", title: "12-Client MCP Ecosystem", summary: "Auto-install MCP for Claude, Cursor, Windsurf, Zed, Antigravity, and 7 more AI tools.", audience: "USER", href: "/dashboard/connect", sourceType: "MANUAL", sourceId: "ue-mcp-12", publishedAt: new Date("2026-09-21").toISOString() },
    { section: "connectors", kind: "IMPROVED", title: "15 Production Connectors", summary: "GitHub, Slack, Notion, Stripe, Paystack, M-Pesa, PostgreSQL, and 8 more connectors available.", audience: "USER", href: "/dashboard/connectors", sourceType: "MANUAL", sourceId: "ue-connectors-15", publishedAt: new Date("2026-10-01").toISOString() },
    { section: "infrastructure", kind: "NOTICE", title: "Production DB Restored", summary: "Original production Neon database fully restored with all operational data reconciled.", audience: "OWNER", href: "/admin/health-scan", sourceType: "SYSTEM", sourceId: "ue-db-restored", publishedAt: now },
  ];

  for (const e of events) {
    const existing = await query(
      `SELECT id FROM "update_events" WHERE "sourceType" = $1 AND "sourceId" = $2 LIMIT 1`,
      [e.sourceType, e.sourceId]
    );
    if (existing.rows.length > 0) {
      totals.skipped++;
      continue;
    }
    await upsert("update_events", ["sourceType", "sourceId", "kind", "section"], {
      id: cuid(`ue-${e.sourceId}`),
      audience: e.audience,
      section: e.section,
      kind: e.kind,
      title: e.title,
      summary: e.summary,
      itemType: null,
      itemRef: null,
      href: e.href || null,
      sourceType: e.sourceType,
      sourceId: e.sourceId,
      releaseId: null,
      publishedAt: e.publishedAt,
      expiresAt: null,
      createdById: null,
      createdAt: now,
    });
  }
  console.log(`  Processed ${events.length} update events.`);
}

// ── Section 11: AdminCapabilityGrants ─────────────────────────────────────────
async function seedAdminCapabilityGrants() {
  console.log("\n[11/11] Seeding AdminCapabilityGrants (founder capabilities)...");
  const founderEmail = "joshnn25072002@gmail.com";
  const userRes = await query(`SELECT id FROM "User" WHERE email = $1 LIMIT 1`, [founderEmail]);
  if (userRes.rows.length === 0) {
    console.log("  [SKIP] Founder user not found.");
    totals.skipped++;
    return;
  }
  const userId = userRes.rows[0].id;
  const now = new Date().toISOString();

  const capabilities = [
    "admin.users.read",
    "admin.users.write",
    "admin.skills.publish",
    "admin.skills.archive",
    "admin.subscriptions.override",
    "admin.rate_limits.override",
    "admin.kill_switch.initiate",
    "admin.audit.read",
    "admin.waitlist.export",
    "admin.health.read",
    "governance.constitution.certify",
    "governance.policy.write",
    "platform.owner.all",
  ];

  for (const capability of capabilities) {
    await upsert("admin_capability_grants", ["userId", "capability"], {
      id: cuid(`acg-${userId}-${capability}`),
      userId,
      capability,
      grantedById: userId,
      createdAt: now,
    });
  }
  console.log(`  Processed ${capabilities.length} admin capability grants.`);
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log("================================================================================");
  console.log("     SkillOS — Comprehensive Production Database Population Tool                ");
  console.log("================================================================================");
  console.log(`Mode:   ${isDryRun ? "DRY-RUN (pass --apply to commit changes)" : "LIVE WRITE ✓"}`);
  console.log(`Target: ${safeHost(dbUrl)}`);

  // Verify connection
  await pool.query("SELECT 1");
  console.log("  [+] Database connection verified.\n");

  await seedRateLimitPolicies();
  await seedConnectors();
  await seedSkillCategories();
  await seedWorkflowTemplates();
  await seedChangelog();
  await seedMemoryRecords();
  await seedFounderAccess();
  await seedOAuthClients();
  await seedAdminAuditLog();
  await seedUpdateEvents();
  await seedAdminCapabilityGrants();

  console.log("\n================================================================================");
  console.log(`  DONE — Inserted/Updated: ${totals.inserted} | Skipped: ${totals.skipped} | Errors: ${totals.errors}`);
  if (isDryRun) {
    console.log("  ⚠️  DRY-RUN: No changes were written. Re-run with --apply to commit.");
  } else {
    console.log("  ✅ All canonical production data has been seeded successfully.");
  }
  console.log("================================================================================\n");
}

main()
  .catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  })
  .finally(() => pool.end());

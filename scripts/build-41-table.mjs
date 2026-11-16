import fs from 'node:fs';

const entries = JSON.parse(fs.readFileSync('evidence/raw/changelog-41-public-entries.json', 'utf8'));

// The 8 verified/executed public items per strict evidence policy:
// 1. DCS v1.0 (test:dcs 13/13)
// 2. Security Hardening (test:security 4 suites)
// 3. Three Vertical Skills (skill-date-reconciliation.txt 3 skills)
// 4. Monitoring & Logging (test:health-polling & health-latency-v2.csv)
// 5. Full Body Scan /api/health (prod-health-check.txt & health-latency-v2.csv)
// 6. MCP OAuth 2.0 (oauth-security.test.ts 21/21)
// 7. Strict CSP Header (og-home-headers.txt HTTP response header)
// 8. 50-skill canonical registry (registry-integrity.txt 54 skills)

// All others (portal, docs, waitlist, github adapter, unexercised tools, previews, chores) -> INTERNAL.

const tableData = [
  {
    num: 1,
    title: "Agent Kill-Switch Consortium M-of-N Quorum — Phase 10-B",
    status: "WRITTEN",
    evidenceLabel: "None",
    exercised: "None (simulated/mock code; zero physical trustees)",
    visibility: "INTERNAL",
    previewTitle: "Multi-Party Agent Deactivation Controls (preview)"
  },
  {
    num: 2,
    title: "Physical Deployment Constitution DCS v2.0 — Humanoid & Embodied Robotics Governance",
    status: "WRITTEN",
    evidenceLabel: "None",
    exercised: "None (schema exists; zero physical robotics integration)",
    visibility: "INTERNAL",
    previewTitle: "Physical Safety Policy Rules (preview)"
  },
  {
    num: 3,
    title: "Deployment Constitution System (DCS) v1.0 — Agent Constitutional Governance",
    status: "EXECUTED",
    evidenceLabel: "npm run test:dcs",
    exercised: "13 unit and integration tests passing: constitutional validator, Ed25519 signatures, behavioral monitors, and evaluation routes",
    visibility: "PUBLIC",
    previewTitle: "Deployment Policy Validator for Agents"
  },
  {
    num: 4,
    title: "Connectors ui refactoring and enhancements",
    status: "WRITTEN",
    evidenceLabel: "None",
    exercised: "None (route sweep GET /connectors returns HTTP 200 but does not exercise UI dashboard interactions or layouts)",
    visibility: "INTERNAL",
    previewTitle: "Connectors Dashboard Layout Refresh (preview)"
  },
  {
    num: 5,
    title: "Fix dahsboard ui",
    status: "WRITTEN",
    evidenceLabel: "None",
    exercised: "None (commit typo fix 'dahsboard'; no functional UI tests)",
    visibility: "INTERNAL",
    previewTitle: "Dashboard Header & Spacing Fixes (preview)"
  },
  {
    num: 6,
    title: "Async email event bus + enterprise drip automations [BQ-02]",
    status: "WRITTEN",
    evidenceLabel: "scripts/test-bq-02-live-probe.ts",
    exercised: "Local queue dispatch only; email provider acceptance and final mailbox delivery unverified per audit",
    visibility: "INTERNAL",
    previewTitle: "Background Email & Notification Pipeline (preview)"
  },
  {
    num: 7,
    title: "Resolve prisma support types, fix responsive overflow, and stabilize scroll reveals",
    status: "CHORE",
    evidenceLabel: "None",
    exercised: "TypeScript compilation and CSS overflow fixes; no functional test",
    visibility: "INTERNAL",
    previewTitle: "Mobile Viewport & Scroll Refinements"
  },
  {
    num: 8,
    title: "Implement support system, dashboard shell, developer profile, and IDE connect",
    status: "WRITTEN",
    evidenceLabel: "evidence/raw/full-route-sweep.csv",
    exercised: "Route authorization sweep only (HTTP 200 on /dashboard/support); support portal ticket lifecycle, developer profile updates, and IDE connect are not functionally exercised",
    visibility: "INTERNAL",
    previewTitle: "Support Portal & Developer Settings Hub (preview)"
  },
  {
    num: 9,
    title: "Revert clearProps and fix marquee hover transform conflict",
    status: "CHORE",
    evidenceLabel: "None",
    exercised: "CSS animation adjustment for marquee hover transform; no behavioral test",
    visibility: "INTERNAL",
    previewTitle: "Homepage Animation Performance Polish"
  },
  {
    num: 10,
    title: "Remove extra closing brace causing build failure",
    status: "CHORE",
    evidenceLabel: "None",
    exercised: "Build syntax error fix (trailing brace removal)",
    visibility: "INTERNAL",
    previewTitle: "Build Stability Patch"
  },
  {
    num: 11,
    title: "Slow marquee, make skills clickable, fix scroll reveal flicker",
    status: "WRITTEN",
    evidenceLabel: "None",
    exercised: "None (badge-logic reproduction only; marquee speed and skill clickability not exercised)",
    visibility: "INTERNAL",
    previewTitle: "Clickable Skill Cards & Refined Marquee (preview)"
  },
  {
    num: 12,
    title: "Add missing @octokit/rest dependency and fix Agent Passport components",
    status: "CHORE",
    evidenceLabel: "None",
    exercised: "npm package installation of @octokit/rest; no GitHub API interaction exercised",
    visibility: "INTERNAL",
    previewTitle: "GitHub Dependency Update"
  },
  {
    num: 13,
    title: "Resolve all Vercel build errors",
    status: "CHORE",
    evidenceLabel: "None",
    exercised: "Duplicate build optimization chore",
    visibility: "INTERNAL",
    previewTitle: "Production Build Check Optimization"
  },
  {
    num: 14,
    title: "Add GitHub adapter and SDK foundation (A.6-A.7)",
    status: "WRITTEN",
    evidenceLabel: "npm run test:adapters",
    exercised: "Model-provider adapters only (Anthropic, OpenAI, Gemini, Mistral, OpenRouter); test:adapters does NOT cover or exercise a GitHub adapter",
    visibility: "INTERNAL",
    previewTitle: "GitHub Adapter & TypeScript SDK Foundation (preview)"
  },
  {
    num: 15,
    title: "Resolve Vercel build errors",
    status: "CHORE",
    evidenceLabel: "None",
    exercised: "Serverless build check optimization",
    visibility: "INTERNAL",
    previewTitle: "Serverless Route Packaging Patch"
  },
  {
    num: 16,
    title: "Implement Agent Passport, Evidence Gateway, and Policy Decision API (Phase A.1-A.5)",
    status: "WRITTEN",
    evidenceLabel: "None",
    exercised: "None (core routes written; live DKG ceremony and hardware signing unverified)",
    visibility: "INTERNAL",
    previewTitle: "Agent Verification & Audit Logging API (preview)"
  },
  {
    num: 17,
    title: "Comprehensive platform modernization and UX polish",
    status: "WRITTEN",
    evidenceLabel: "None",
    exercised: "None (badge logic reproduced; platform-wide UI/UX polish not exercised)",
    visibility: "INTERNAL",
    previewTitle: "Platform-Wide Interface & Theme Polish (preview)"
  },
  {
    num: 18,
    title: "Completed Modernization Tasks (10/10) Task #1: Marketing Copy & Skill Counts",
    status: "CHORE",
    evidenceLabel: "None",
    exercised: "Static marketing copy and skill count string updates",
    visibility: "INTERNAL",
    previewTitle: "Marketing Copy & Metric Synchronization"
  },
  {
    num: 19,
    title: "Security hardening (Task #6)",
    status: "EXECUTED",
    evidenceLabel: "npm run test:security",
    exercised: "SSRF guard, outbound network egress policy boundary, adversarial egress payloads, and e2e network isolation (4 passing test suites)",
    visibility: "PUBLIC",
    previewTitle: "Outbound Network Boundary Protection"
  },
  {
    num: 20,
    title: "Enhance CLI developer experience",
    status: "WRITTEN",
    evidenceLabel: "cli/package.json",
    exercised: "Package version metadata check (v1.4.3); interactive setup wizard flow unexercised",
    visibility: "INTERNAL",
    previewTitle: "CLI Setup Wizard (preview)"
  },
  {
    num: 21,
    title: "Add registry sync script",
    status: "CHORE",
    evidenceLabel: "None",
    exercised: "Internal utility script addition (scripts/sync-registry.ts)",
    visibility: "INTERNAL",
    previewTitle: "Automated Skill Synchronization Utility"
  },
  {
    num: 22,
    title: "Add three Tier-1 vertical specialist skills",
    status: "VERIFIED",
    evidenceLabel: "evidence/raw/skill-date-reconciliation.txt",
    exercised: "3 vertical skill markdown files (finance, hospitality, tourism) parsed and verified in canonical registry",
    visibility: "PUBLIC",
    previewTitle: "New Vertical Skills for Finance, Hospitality & Tourism"
  },
  {
    num: 23,
    title: "Add comprehensive API documentation",
    status: "WRITTEN",
    evidenceLabel: "evidence/raw/full-route-sweep.csv",
    exercised: "Route authorization sweep only (HTTP 200 on /docs); interactive documentation functionality, code examples, and API schemas not functionally exercised",
    visibility: "INTERNAL",
    previewTitle: "Developer API & Reference Documentation (preview)"
  },
  {
    num: 24,
    title: "Add comprehensive monitoring and logging system",
    status: "VERIFIED",
    evidenceLabel: "evidence/raw/health-latency-v2.csv",
    exercised: "Automated health polling daemon, latency sampling across 10 iterations (<250ms), and degradation circuit breakers via test:health-polling",
    visibility: "PUBLIC",
    previewTitle: "System Health Diagnostics & Circuit Breakers"
  },
  {
    num: 25,
    title: "Add performance optimization layer",
    status: "WRITTEN",
    evidenceLabel: "None",
    exercised: "Embedded catalog replica code written; caching speedup and load-test latency unexercised",
    visibility: "INTERNAL",
    previewTitle: "Catalog Caching & Request Coalescing (preview)"
  },
  {
    num: 26,
    title: "Update STATE: F1/F2/F3/F4 complete, 45 MCP tools operational",
    status: "CHORE",
    evidenceLabel: "None",
    exercised: "Roadmap documentation markdown edits",
    visibility: "INTERNAL",
    previewTitle: "MCP Tooling Expansion Milestone"
  },
  {
    num: 27,
    title: "Fix router ambiguous detection and microservices keywords",
    status: "CHORE",
    evidenceLabel: "None",
    exercised: "Skill router keyword regex pattern adjustment",
    visibility: "INTERNAL",
    previewTitle: "Skill Routing Keyword Precision Patch"
  },
  {
    num: 28,
    title: "Add advanced MCP tools: boardroom_submit, decision_outcome, alignment_calibration, provenance_verify",
    status: "WRITTEN",
    evidenceLabel: "npm run test:mcp",
    exercised: "Tool catalog inventory check confirmed tool presence; individual governance tools not invoked end-to-end",
    visibility: "INTERNAL",
    previewTitle: "Governance & Provenance Verification Tools for MCP (preview)"
  },
  {
    num: 29,
    title: "Full Body Scan — 7-layer automated platform health diagnostic",
    status: "VERIFIED",
    evidenceLabel: "evidence/raw/prod-health-check.txt",
    exercised: "Live production HTTP GET /api/health probe returning status ok with database, memory, and uptime diagnostics",
    visibility: "PUBLIC",
    previewTitle: "Automated Platform Health Probes"
  },
  {
    num: 30,
    title: "Dynamic Connectors Catalog API — GET /api/connectors",
    status: "WRITTEN",
    evidenceLabel: "None",
    exercised: "Route sweep GET /api/connectors returned HTTP 200, but dynamic connector activation and live credential flows were not exercised",
    visibility: "INTERNAL",
    previewTitle: "Connectors Catalog API (preview)"
  },
  {
    num: 31,
    title: "MCP OAuth 2.0 Authorization Server — RFC 6749, RFC 7591, OpenID Connect Discovery",
    status: "EXECUTED",
    evidenceLabel: "docs/SESSION_AUDIT_2026-10-24.md:833",
    exercised: "21 unit/integration tests passing in oauth-security.test.ts, token/route.test.ts, and revoke/route.test.ts covering RFC 6749/7591 flows",
    visibility: "PUBLIC",
    previewTitle: "OAuth 2.0 Agent Authentication Service"
  },
  {
    num: 32,
    title: "Auth guard added to Answer Studio and Enterprise pages",
    status: "VERIFIED",
    evidenceLabel: "evidence/raw/a2-negative-auth.txt",
    exercised: "Negative auth sweep verified unauthenticated requests to /studio and /enterprise receive HTTP 307 redirects to /login",
    visibility: "INTERNAL",
    previewTitle: "Workspace Access Control Enforcement"
  },
  {
    num: 33,
    title: "Defense-in-depth: universal dashboard layout auth guard added",
    status: "VERIFIED",
    evidenceLabel: "evidence/raw/a2-negative-auth.txt",
    exercised: "Negative auth sweep verified unauthenticated requests to /dashboard receive HTTP 307 redirects to /login",
    visibility: "INTERNAL",
    previewTitle: "Dashboard Authentication Guardrails"
  },
  {
    num: 34,
    title: "Admin Users Management — searchable user table with plan and role indicators",
    status: "WRITTEN",
    evidenceLabel: "None",
    exercised: "Route sweep verified HTTP 200 for authenticated admin on /admin/users; user search, plan modification, and role assignment not exercised",
    visibility: "INTERNAL",
    previewTitle: "Admin Member Directory & Role Controls (preview)"
  },
  {
    num: 35,
    title: "Six Core Capabilities added — Search, Crawl, Inngest, Research, Share, Publish",
    status: "WRITTEN",
    evidenceLabel: "npm run test:mcp",
    exercised: "MCP inventory check verified capability definitions; individual autonomous tools not invoked end-to-end",
    visibility: "INTERNAL",
    previewTitle: "Autonomous Search, Research & Publishing Tools (preview)"
  },
  {
    num: 36,
    title: "Six Core Capabilities added to platform — Search, Crawl, Inngest, Research, Share, Publish",
    status: "DUPLICATE",
    evidenceLabel: "None",
    exercised: "Exact duplicate of row #35",
    visibility: "INTERNAL",
    previewTitle: "[Duplicate of #35 — Archive]"
  },
  {
    num: 37,
    title: "12-Client MCP Ecosystem — auto-install for Claude, Cursor, Windsurf, Zed, Antigravity, and more",
    status: "WRITTEN",
    evidenceLabel: "cli/src/commands/install.ts",
    exercised: "CLI flag definitions present; automated multi-client installation unexercised across assistants",
    visibility: "INTERNAL",
    previewTitle: "Desktop Assistant MCP Setup (preview)"
  },
  {
    num: 38,
    title: "Getting Started tutorial — interactive 5-chapter onboarding at /docs/getting-started",
    status: "WRITTEN",
    evidenceLabel: "evidence/raw/full-route-sweep.csv",
    exercised: "Route authorization sweep only (HTTP 200 on /docs/getting-started); interactive onboarding tutorial chapters and progress tracking not functionally exercised",
    visibility: "INTERNAL",
    previewTitle: "Developer Getting Started Guide (preview)"
  },
  {
    num: 39,
    title: "Strict Content Security Policy header applied globally",
    status: "VERIFIED",
    evidenceLabel: "evidence/raw/og-home-headers.txt",
    exercised: "HTTP response headers parsed directly; verified 'Content-Security-Policy' header presence, script-src directives, and frame-ancestors 'none' enforcement",
    visibility: "PUBLIC",
    previewTitle: "Content Security Policy & Browser Protections"
  },
  {
    num: 40,
    title: "Early Access Waitlist — frictionless email capture at /pricing and homepage",
    status: "WRITTEN",
    evidenceLabel: "evidence/raw/full-route-sweep.csv",
    exercised: "Route sweep verified POST /api/waitlist endpoint presence; email submission lifecycle, confirmation delivery, and duplicate handling not functionally exercised",
    visibility: "INTERNAL",
    previewTitle: "Early Access Waitlist Registration (preview)"
  },
  {
    num: 41,
    title: "50-skill canonical registry milestone",
    status: "VERIFIED",
    evidenceLabel: "evidence/raw/registry-integrity.txt",
    exercised: "Registry integrity check validated 54 active skills with valid SKILL.md metadata, frontmatter, and schema conformance",
    visibility: "PUBLIC",
    previewTitle: "Curated Skill Registry Launch"
  }
];

// Verify count and entries match
console.log('Entries in JSON:', entries.length);
console.log('Rows in Table:', tableData.length);

const outRows = tableData.map((row, idx) => {
  const dbEntry = entries[idx];
  const id = dbEntry ? dbEntry.id : `entry-${idx+1}`;
  return {
    id,
    status: row.status,
    savedEvidenceLabel: row.evidenceLabel,
    whatExercised: row.exercised,
    visibility: row.visibility,
    title: row.title,
    previewTitle: row.previewTitle
  };
});

const pubCount = outRows.filter(r => r.visibility === 'PUBLIC').length;
const intCount = outRows.filter(r => r.visibility === 'INTERNAL').length;

console.log(`PUBLIC: ${pubCount}`);
console.log(`INTERNAL: ${intCount}`);
console.log(`TOTAL: ${pubCount + intCount}`);

fs.writeFileSync('scripts/table-data.json', JSON.stringify(outRows, null, 2));


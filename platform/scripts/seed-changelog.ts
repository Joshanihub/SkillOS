/**
 * Seed script: populate ChangelogEntry with real v6.0 platform release notes.
 * Run: npx tsx scripts/seed-changelog.ts
 *
 * Idempotent: uses upsert logic (skips if version+title pair already exists).
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const V6_ENTRIES = [
  {
    version: "6.0",
    releaseDate: new Date("2026-09-28"),
    type: "FEATURE" as const,
    title: "Admin Users Management — searchable user table with plan and role indicators",
    description:
      "New /admin/users page with live data from Neon PostgreSQL. Search by name, email, or GitHub handle. Filter by plan tier. Paginated at 25 users per page. Shows contribution counts, org memberships, and join dates.",
    affectedSections: ["admin", "users"],
    buildRef: "BUILD-W",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-28"),
    type: "SECURITY" as const,
    title: "Defense-in-depth: universal dashboard layout auth guard added",
    description:
      "Added dashboard/layout.tsx as a universal server-side auth guard for all /dashboard/* routes. Previously, the proxy provided a cookie-presence check; the layout now enforces a full Prisma session validation in Node.js runtime as a second layer. Individual page-level auth() calls remain as a third layer.",
    affectedSections: ["auth", "dashboard"],
    buildRef: "BUILD-W",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-28"),
    type: "SECURITY" as const,
    title: "Auth guard added to Answer Studio and Enterprise pages",
    description:
      "answers/page.tsx now requires authentication before rendering AnswerStudio. enterprise/page.tsx now has a proper server-side auth check. /answers added to proxy PROTECTED_ROUTES for edge-level cookie guard.",
    affectedSections: ["auth", "answers", "enterprise"],
    buildRef: "BUILD-W",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-28"),
    type: "FEATURE" as const,
    title: "MCP OAuth 2.0 Authorization Server — RFC 6749, RFC 7591, OpenID Connect Discovery",
    description:
      "Full OAuth 2.0 Authorization Server with PKCE S256, Dynamic Client Registration (RFC 7591), OpenID Connect Discovery (/.well-known/openid-configuration), JWKS endpoint, CIMD (Client Identity Metadata Document) for Claude zero-config integration, and userinfo endpoint.",
    affectedSections: ["mcp", "oauth", "auth"],
    buildRef: "BUILD-V",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-28"),
    type: "FEATURE" as const,
    title: "Dynamic Connectors Catalog API — GET /api/connectors",
    description:
      "Public catalog API exposing all connectors with category, auth type, region, and status. Used by the CLI for categorized discovery (SkillOS Labs Inc connectors list) and connection health checking (SkillOS Labs Inc connectors test).",
    affectedSections: ["connectors", "cli"],
    buildRef: "BUILD-V",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-28"),
    type: "FEATURE" as const,
    title: "Full Body Scan — 7-layer automated platform health diagnostic",
    description:
      "New /admin/health-scan page backed by /api/admin/health-scan. Runs 7 diagnostic layers: database, registry, auth, integrations, MCP, ingestion, and edge compatibility. Produces a scored platform health report.",
    affectedSections: ["admin", "health"],
    buildRef: "BUILD-V",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-21"),
    type: "FEATURE" as const,
    title: "12-Client MCP Ecosystem — auto-install for Claude, Cursor, Windsurf, Zed, Antigravity, and more",
    description:
      "CLI installer expanded from 4 to 12 AI tool targets. Added --all flag to configure all detected clients simultaneously. Added Antigravity, Zed, Continue, Cline, Warp, Amp, and Goose support. Remote MCP endpoint now accepts ?api_key= query parameter for clients that cannot inject custom headers.",
    affectedSections: ["mcp", "cli", "connectors"],
    buildRef: "BUILD-S",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-21"),
    type: "IMPROVEMENT" as const,
    title: "Six Core Capabilities added to platform — Search, Crawl, Inngest, Research, Share, Publish",
    description:
      "Search Skills card added to dashboard. POST /api/knowledge/crawl with domain link discovery and Inngest background queueing. Answer Studio promoted as top research app. ShareSkillButton with Web Share API. Publish Skill launcher integrated into dashboard.",
    affectedSections: ["dashboard", "knowledge", "skills"],
    buildRef: "BUILD-T",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-20"),
    type: "FEATURE" as const,
    title: "50-skill canonical registry milestone",
    description:
      "Registry expanded to exactly 50 skills across Tier 0–4. Added data-science-specialist (49th) and docker-specialist (50th). Canonical tier distribution: Tier 0 (6), Tier 1 (24), Tier 2 (8), Tier 3 (10), Tier 4 (2).",
    affectedSections: ["registry", "skills"],
    buildRef: "BUILD-Q",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-20"),
    type: "FEATURE" as const,
    title: "Early Access Waitlist — frictionless email capture at /pricing and homepage",
    description:
      "WaitlistEntry model in Neon PostgreSQL. Rate-limited POST /api/waitlist (3 req/10min per IP). Admin CSV export at /api/admin/waitlist/export. Admin view at /admin/waitlist. Embedded compact form on homepage and full form on pricing.",
    affectedSections: ["waitlist", "admin", "pricing"],
    buildRef: "BUILD-P",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-20"),
    type: "SECURITY" as const,
    title: "Strict Content Security Policy header applied globally",
    description:
      "Comprehensive CSP added to next.config.ts across all routes. Allows Stripe.js, Google Fonts, and GitHub avatars. Blocks frame embedding (frame-ancestors none). Studio route overrides to permit camera and microphone for voice transcription.",
    affectedSections: ["security", "config"],
    buildRef: "REPAIR-10F",
  },
  {
    version: "6.0",
    releaseDate: new Date("2026-09-20"),
    type: "FEATURE" as const,
    title: "Getting Started tutorial — interactive 5-chapter onboarding at /docs/getting-started",
    description:
      "New interactive tutorial page with chapter progress bar, per-chapter completion tracking, copyable terminal blocks, and animated chapter connectors. Covers CLI install, registry browsing, MCP client setup, connector walkthrough, and Skill Studio authoring.",
    affectedSections: ["docs", "onboarding"],
    buildRef: "VISION-004",
  },
];

async function run() {
  console.log(`Seeding ${V6_ENTRIES.length} changelog entries…`);

  let created = 0;
  let skipped = 0;

  for (const entry of V6_ENTRIES) {
    try {
      const existing = await prisma.changelogEntry.findFirst({
        where: { version: entry.version, title: entry.title },
        select: { id: true },
      });

      if (existing) {
        skipped++;
        continue;
      }

      await prisma.changelogEntry.create({
        data: {
          ...entry,
          technicalDetails: null,
          repairRef: null,
          commitHash: null,
          isBreaking: (entry.type as string) === "BREAKING",
        },
      });
      created++;
    } catch (err) {
      console.error(`Failed to seed: ${entry.title}`, err);
    }
  }

  console.log(`Done. Created: ${created}, Skipped (already exists): ${skipped}`);
}

run()
  .catch(console.error)
  .finally(() => prisma.$disconnect());

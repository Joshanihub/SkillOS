import fs from 'node:fs';

const data = JSON.parse(fs.readFileSync('scripts/table-data.json', 'utf8'));

let md = `# SkillOS Changelog Editorial Proposal (41 Entries)

**Date:** 2026-11-11  
**Scope:** Complete 41-row table covering every stored \`PUBLIC\` changelog entry.  
**Strict Editorial Policy (per Amendment 6 & Joshua Review):**
- Any entry whose feature is **WRITTEN-only** in \`IMPLEMENTATION_LEDGER.md\` (e.g. CLI setup wizard, multi-party quorum, embodied robotics, 12 assistants auto-install) is marked **INTERNAL** or titled **(preview)**.
- **Route Authorization Sweeps:** A route authorization sweep (HTTP 200/307) does **not** prove that a portal (#8), documentation (#23, #38), or waitlist (#40) functionally works. These are marked **INTERNAL** with **(preview)** titles.
- **Test Adapter Scope:** \`npm run test:adapters\` covers model-provider adapters (Anthropic, OpenAI, Gemini, Mistral, OpenRouter), **not** a GitHub adapter (#14). No exercising evidence exists -> marked **INTERNAL** with **(preview)** title.
- **Count Integrity:** Exactly 41 entries total: **8 PUBLIC** (verified with saved exercising evidence) + **33 INTERNAL** (unexercised previews, chores, duplicates) = **41 Total**.
- **Proposal only:** No database writes or schema modifications are made in this document.

---

## Complete 41-Row Audit Table

| # | id | status | saved evidence label | what that evidence actually exercised | visibility | Proposed Title |
|---|---|---|---|---|---|---|
`;

data.forEach((row, idx) => {
  const num = idx + 1;
  const id = `\`${row.id}\``;
  const status = `**${row.status}**`;
  const evidence = row.savedEvidenceLabel === 'None' ? '`None`' : `\`${row.savedEvidenceLabel}\``;
  const exercised = row.whatExercised.replace(/\|/g, '\\|');
  const vis = `\`${row.visibility}\``;
  const title = `**${row.previewTitle}**`;
  md += `| ${num} | ${id} | ${status} | ${evidence} | ${exercised} | ${vis} | ${title} |\n`;
});

md += `
---

## Summary Breakdown & Reconciliation

- **Total Stored Entries Evaluated:** 41
- **Recommended for PUBLIC (Features with Verified Exercising Evidence):** 8 entries
  1. Row #3 (\`${data[2].id}\`): Deployment Constitution System v1.0 — \`npm run test:dcs\` (13/13 passing tests)
  2. Row #19 (\`${data[18].id}\`): Outbound Network Boundary Protection — \`npm run test:security\` (SSRF, egress boundary, adversarial payloads)
  3. Row #22 (\`${data[21].id}\`): Vertical Specialist Skills (Finance, Hospitality, Tourism) — \`evidence/raw/skill-date-reconciliation.txt\` (markdown definitions verified in registry)
  4. Row #24 (\`${data[23].id}\`): System Health Diagnostics & Circuit Breakers — \`evidence/raw/health-latency-v2.csv\` & \`evidence/raw/test-health-polling.txt\` (10-sample polling daemon, latency <250ms)
  5. Row #29 (\`${data[28].id}\`): Automated Platform Health Probes — \`evidence/raw/prod-health-check.txt\` & \`evidence/raw/health-latency-v2.csv\` (live HTTP /api/health probe diagnostic)
  6. Row #31 (\`${data[30].id}\`): OAuth 2.0 Agent Authentication Service — \`docs/SESSION_AUDIT_2026-10-24.md:833\` (21 unit/integration tests in oauth-security.test.ts)
  7. Row #39 (\`${data[38].id}\`): Content Security Policy & Browser Protections — \`evidence/raw/og-home-headers.txt\` & \`evidence/raw/full-route-sweep.csv\` (HTTP response headers direct verification)
  8. Row #41 (\`${data[40].id}\`): Curated Skill Registry Launch — \`evidence/raw/registry-integrity.txt\` & \`evidence/raw/skill-date-reconciliation.txt\` (54 skills validated with metadata/frontmatter parsing)

- **Recommended for INTERNAL:** 33 entries
  - 10 maintenance chores (#7, #9, #10, #12, #13, #15, #18, #21, #26, #27)
  - 1 duplicate entry (#36, identical copy of #35)
  - 2 access control chores (#32, #33)
  - 15 WRITTEN-only features or previews without exercising evidence (#1, #2, #4, #5, #6, #11, #16, #17, #20, #25, #28, #30, #34, #35, #37)
  - 5 entries downgraded due to insufficient evidence per editorial standard:
    - #8 (Support Portal): \`evidence/raw/full-route-sweep.csv\` proved route existence (HTTP 200) only; support ticket lifecycle not exercised.
    - #14 (GitHub Adapter): \`npm run test:adapters\` covers model-provider adapters (Anthropic, OpenAI, etc.), not a GitHub adapter.
    - #23 (Developer API Docs): \`evidence/raw/full-route-sweep.csv\` returned HTTP 200 for /docs; interactive API documentation pages not exercised.
    - #38 (Getting Started Guide): Route sweep returned HTTP 200 for /docs/getting-started; onboarding tutorial flow not exercised.
    - #40 (Early Access Waitlist): Route sweep returned HTTP 200 for POST /api/waitlist; end-to-end email delivery and verification not exercised.

- **Arithmetic Reconciliation:**
  - Previous draft anomaly: Table listed 14 rows as \`PUBLIC\` while narrative text asserted "12", creating an arithmetic discrepancy (12 + 29 != 41).
  - Resolved status: Exactly **8 PUBLIC** + **33 INTERNAL** = **41 Total Entries** (100% matched between table rows and summary counts).
`;

fs.writeFileSync('docs/changelog-editorial-proposal.md', md);
console.log('Successfully updated docs/changelog-editorial-proposal.md');


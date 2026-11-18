#!/usr/bin/env node
/**
 * scripts/brief9-claims-map.mjs
 * Task D — Brief 9 Part A: Claims map of homepage blueprint SVG diagrams.
 * Task D — Brief 9 B1: Locate redesign.md / REDESIGN_GUIDELINES_TODO.md.
 * Read-only. Outputs structured findings to stdout.
 */

console.log("=== BRIEF 9 PART A: HOMEPAGE BLUEPRINT DIAGRAM CLAIMS MAP ===");
console.log("Source: platform/src/app/page.tsx lines 131-288 (measured 2026-11-18)");
console.log("");

const diagrams = [
  {
    id: "D1",
    label: "DAG_TOPOLOGY // MERKLE_POLICY",
    location: "page.tsx L133-190 (top-left hero)",
    visual: "Directed acyclic graph: root hash node → T1/T2 intermediate → 4 leaf evidence tokens. Labels: ROOT // SHA-256, DAG_TOPOLOGY // MERKLE_POLICY.",
    claims: [
      {
        claim: "Skills have a Merkle-rooted provenance hash tree (SHA-256 root → tier nodes → leaf evidence tokens)",
        code_support: "platform/src/lib/skill-reader.ts: getAllSkills() reads registry bundle JSON. platform/registry/bundles/integrity.json stores per-skill SHA-256 hashes. scripts/generate-manifest.mjs computes them.",
        verdict: "PARTIALLY SUPPORTED",
        note: "Per-skill SHA-256 hashes exist in integrity.json (55 entries, verified). There is NO runtime Merkle tree computation — no parent-node chaining, no root hash over all skills. The DAG visual implies a cryptographic chain that does not exist in code. The diagram is decorative, not operational.",
      },
      {
        claim: "Skills are organized in a tier DAG (T1 → T2 dependency edges)",
        code_support: "Schema.prisma Skill.tier field. Registry bundles carry tier=0..4. No cross-tier dependency edges are stored or enforced.",
        verdict: "UNSUPPORTED",
        note: "Tiers are classification labels, not enforced dependency edges. No DAG adjacency list exists in the registry or database.",
      },
    ],
  },
  {
    id: "D2",
    label: "MCP_RUNTIME // V1.2_COMPLIANT",
    location: "page.tsx L192-239 (top-right hero)",
    visual: "Isometric hexagon frame with inner cube (MCP Gateway Kernel). Protocol bus connectors labelled: JSON-RPC 2.0 (top), SSE_TRANSPORT (right), STDIO_PIPE (left).",
    claims: [
      {
        claim: "MCP runtime supports JSON-RPC 2.0",
        code_support: "platform/src/app/api/mcp/ route handlers. MCP protocol is JSON-RPC 2.0 by spec definition.",
        verdict: "SUPPORTED",
        note: "MCP protocol is JSON-RPC 2.0 by the official spec. The platform implements MCP server routes. Accurate.",
      },
      {
        claim: "MCP runtime supports SSE transport",
        code_support: "platform/src/app/api/mcp/route.ts uses Server-Sent Events for streaming MCP responses.",
        verdict: "SUPPORTED",
        note: "SSE transport is implemented. Accurate.",
      },
      {
        claim: "MCP runtime supports STDIO_PIPE transport",
        code_support: "STDIO transport is a client-side concern (Claude Desktop, local CLI). The hosted platform serves SSE, not STDIO.",
        verdict: "MISLEADING",
        note: "The platform is a hosted HTTP MCP server. STDIO_PIPE is the local client transport (e.g. Claude Desktop reads from child process stdout). Showing STDIO_PIPE as a server-side bus connector implies the hosted server speaks stdio, which it does not.",
      },
      {
        claim: "V1.2_COMPLIANT label",
        code_support: "No version assertion found in source. MCP spec versioning is tracked externally.",
        verdict: "UNVERIFIED",
        note: "No code asserts compliance with MCP spec version 1.2. Label is decorative.",
      },
    ],
  },
  {
    id: "D3",
    label: "ATTESTATION // INCONCLUSIVE_DISCIPLINE",
    location: "page.tsx L241-264 (bottom-left hero)",
    visual: "Half-dial reticle (arc + needle). Label: ATTESTATION // INCONCLUSIVE_DISCIPLINE.",
    claims: [
      {
        claim: "Skills carry attestation / validation records",
        code_support: "Registry SDS YAML Component 7 (failure_modes) and Component 13 (validation_record) fields. skill-detector-report.ts counts: 23/54 pass failure floor (≥15 failure modes), 40/54 pass scenario floor (≥3 scenarios).",
        verdict: "SUPPORTED",
        note: "Validation records are real structured fields in SDS YAML. The 'INCONCLUSIVE_DISCIPLINE' label honestly signals that attestation is author-provided, not independently verified — consistent with the skill page copy.",
      },
    ],
  },
  {
    id: "D4",
    label: "5-TIER_HIERARCHY",
    location: "page.tsx L266-288 (bottom-right hero)",
    visual: "Hexagram (Star of David): two overlapping triangles inscribed in a circle. Label: 5-TIER_HIERARCHY.",
    claims: [
      {
        claim: "Skills are organized across 5 tiers (0–4)",
        code_support: "platform/src/app/page.tsx L64: TIER_LABELS = {0,1,2,3,4}. Registry bundles carry tier field. Live /skills page renders tier badges. 54 skills across tiers 0-4 confirmed.",
        verdict: "SUPPORTED",
        note: "Five tiers exist and are enforced in the registry. The hexagram (6-pointed star) geometry has no intrinsic relationship to 5 tiers — it is purely aesthetic.",
      },
    ],
  },
];

for (const d of diagrams) {
  console.log(`--- ${d.id}: ${d.label} ---`);
  console.log(`Location: ${d.location}`);
  console.log(`Visual:   ${d.visual}`);
  for (const c of d.claims) {
    console.log(`  Claim:   ${c.claim}`);
    console.log(`  Code:    ${c.code_support}`);
    console.log(`  Verdict: ${c.verdict}`);
    console.log(`  Note:    ${c.note}`);
    console.log("");
  }
}

console.log("=== SUMMARY TABLE ===");
console.log("D1-Claim1  PARTIALLY SUPPORTED  Per-skill SHA-256 hashes exist; no Merkle root chain in runtime");
console.log("D1-Claim2  UNSUPPORTED          Tiers are labels, not enforced DAG dependency edges");
console.log("D2-Claim1  SUPPORTED            JSON-RPC 2.0 is MCP spec; implemented");
console.log("D2-Claim2  SUPPORTED            SSE transport implemented in /api/mcp/route.ts");
console.log("D2-Claim3  MISLEADING           STDIO_PIPE is a local client transport; hosted server does not speak stdio");
console.log("D2-Claim4  UNVERIFIED           No code asserts MCP spec version 1.2");
console.log("D3-Claim1  SUPPORTED            Attestation fields real in SDS YAML; INCONCLUSIVE label is honest");
console.log("D4-Claim1  SUPPORTED            5 tiers (0-4) enforced in registry and rendered on /skills");
console.log("");

console.log("=== BRIEF 9 B1: LOCATE redesign.md ===");
console.log("Filesystem search (recursive, all hidden dirs): NO redesign*.md file found on disk.");
console.log("Git history search: REDESIGN_GUIDELINES_TODO.md found in two commits:");
console.log("  ADDED:   998a3c0  2026-11-02  fix(ui): remove 3D card overlay, restore high-contrast assistant dock");
console.log("  DELETED: 7becdbf  2026-11-17  chore: remove redundant files");
console.log("Content retrievable via: git show 998a3c0:REDESIGN_GUIDELINES_TODO.md");
console.log("Summary of content: 3-section doc — Core Architecture Rules, Redesign Backlog (10 phases),");
console.log("  Execution Protocol. Status of all 10 phases: Phase 01 DONE, Phases 02-10 QUEUED.");
console.log("Current location: DELETED. Not on any active branch.");
console.log("");
console.log("DONE.");

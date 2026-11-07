import { readdirSync, statSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

function walk(dir, filter) {
  let results = [];
  try {
    const entries = readdirSync(dir);
    for (const entry of entries) {
      const full = join(dir, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) {
        results = results.concat(walk(full, filter));
      } else if (!filter || filter(entry, full)) {
        results.push(full);
      }
    }
  } catch {
    // ignore missing dirs
  }
  return results;
}

// 1. API routes
const apiDir = join(root, "platform/src/app/api");
const routeFiles = walk(apiDir, (name) => name === "route.ts");
const routeGroups = {};
for (const file of routeFiles) {
  const rel = relative(apiDir, file).replace(/\\/g, "/");
  const top = rel.split("/")[0];
  routeGroups[top] = (routeGroups[top] || 0) + 1;
}

// 2. Pages
const appDir = join(root, "platform/src/app");
const pageFiles = walk(appDir, (name) => name === "page.tsx");

// 3. Prisma models
const prismaSchemaPath = join(root, "platform/prisma/schema.prisma");
const prismaContent = readFileSync(prismaSchemaPath, "utf8");
const models = prismaContent.match(/^model\s+([A-Za-z0-9_]+)\s+\{/gm) || [];

// 4. MCP tools from canonical inventory
const inventoryPath = join(root, "platform/src/lib/mcp-conformance-inventory.ts");
const inventoryContent = readFileSync(inventoryPath, "utf8");
const inventoryMatch = inventoryContent.match(/export const MCP_TOOL_NAMES = \[([\s\S]*?)\] as const;/);
const mcpTools = inventoryMatch ? [...inventoryMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];

// 5. Skills in registry
const tiers = ["tier-0", "tier-1", "tier-2", "tier-3", "tier-4"];
const skillTiers = {};
let totalSkills = 0;
for (const tier of tiers) {
  const tierDir = join(root, "registry", tier);
  const skills = walk(tierDir, (name) => name.endsWith(".md"));
  skillTiers[tier] = skills.length;
  totalSkills += skills.length;
}

// 6. Test files
const platformSrc = join(root, "platform/src");
const testFiles = walk(platformSrc, (name) => name.endsWith(".test.ts"));

console.log("=== SkillOS Implementation Ledger Counts ===");
console.log(`Routes (API route.ts): ${routeFiles.length}`);
console.log("  Top route groups:", Object.entries(routeGroups).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(", "));
console.log(`Pages (page.tsx): ${pageFiles.length}`);
console.log(`Prisma models: ${models.length}`);
console.log(`MCP tools (canonical inventory): ${mcpTools.length}`);
console.log(`Skills in registry (.md): ${totalSkills} (${tiers.map(t => `${t}: ${skillTiers[t]}`).join(", ")})`);
console.log(`Test files (*.test.ts in platform/src): ${testFiles.length}`);

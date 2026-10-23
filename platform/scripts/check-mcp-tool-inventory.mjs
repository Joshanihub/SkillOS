import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDirectory, "..");
const inventoryPath = resolve(projectRoot, "src/lib/mcp-conformance-inventory.ts");
const routePath = resolve(projectRoot, "src/app/api/mcp/route.ts");

const inventorySource = readFileSync(inventoryPath, "utf8");
const routeSource = readFileSync(routePath, "utf8");
const inventoryArray = inventorySource.match(/export const MCP_TOOL_NAMES = \[([\s\S]*?)\] as const;/);
const toolDefinitions = routeSource.match(/const MCP_TOOLS: McpToolDefinition\[\] = \[([\s\S]*?)\n\];/);

if (!inventoryArray || !toolDefinitions) {
  console.error("MCP inventory check failed: could not locate the canonical list or MCP_TOOLS declarations.");
  process.exit(1);
}

const parseQuotedNames = (source) => [...source.matchAll(/"([a-z][a-z0-9_]*)"/g)].map((match) => match[1]);
const canonicalNames = parseQuotedNames(inventoryArray[1]);
const registeredNames = [...toolDefinitions[1].matchAll(/\bname:\s*"([a-z][a-z0-9_]*)"/g)].map((match) => match[1]);
const duplicates = [...new Set(registeredNames.filter((name, index) => registeredNames.indexOf(name) !== index))];
const missingFromInventory = registeredNames.filter((name) => !canonicalNames.includes(name));
const missingFromRuntime = canonicalNames.filter((name) => !registeredNames.includes(name));

if (duplicates.length || missingFromInventory.length || missingFromRuntime.length) {
  console.error("MCP inventory drift detected.");
  if (duplicates.length) console.error(`Duplicate runtime names: ${duplicates.join(", ")}`);
  if (missingFromInventory.length) console.error(`Runtime tools absent from canonical inventory: ${missingFromInventory.join(", ")}`);
  if (missingFromRuntime.length) console.error(`Inventory names absent from MCP runtime: ${missingFromRuntime.join(", ")}`);
  process.exit(1);
}

console.log(`MCP inventory matches runtime tools (${canonicalNames.length} registered names; adapters are listed separately).`);

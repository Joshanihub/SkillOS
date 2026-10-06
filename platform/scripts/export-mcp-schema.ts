import fs from "node:fs";
import path from "node:path";

/**
 * Automated MCP Schema & Tool Manifest Exporter
 * Extracts canonical MCP tool definitions from route.ts to prevent documentation drift.
 */
async function exportMcpSchema() {
  const routePath = path.resolve(__dirname, "../src/app/api/mcp/route.ts");
  const outputPath = path.resolve(__dirname, "../../docs/mcp-tools-schema.json");

  const content = fs.readFileSync(routePath, "utf8");
  const match = content.match(/const MCP_TOOLS = \[([\s\S]*?)\];/);
  if (!match) {
    console.error("Failed to find MCP_TOOLS array in route.ts");
    process.exit(1);
  }

  // Parse tool definitions safely
  const toolMatches = [...match[1].matchAll(/name:\s*"([^"]+)",\s*description:\s*"([^"]+)"/g)];
  const tools = toolMatches.map(([_, name, description]) => ({
    name,
    description,
  }));

  const manifest = {
    version: "1.0.0",
    generatedAt: new Date().toISOString(),
    totalTools: tools.length,
    endpoint: "https://founderskillos.xyz/api/mcp",
    transport: "stateless-json-rpc-over-http",
    tools,
  };

  fs.writeFileSync(outputPath, JSON.stringify(manifest, null, 2), "utf8");
  console.log(`[export-mcp-schema] Successfully exported ${tools.length} MCP tools to ${outputPath}`);
}

exportMcpSchema().catch((err) => {
  console.error("[export-mcp-schema] Fatal error:", err);
  process.exit(1);
});

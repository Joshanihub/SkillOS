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
  // Keep the exporter compatible with the typed declaration used by the
  // runtime. The schema file is generated from this source, so a parser miss
  // must fail loudly rather than silently leaving stale tool documentation.
  const match = content.match(/const MCP_TOOLS(?:\s*:\s*[^=]+)?\s*=\s*\[([\s\S]*?)\];/);
  if (!match) {
    console.error("Failed to find MCP_TOOLS array in route.ts");
    process.exit(1);
  }

  // Parse ordinary strings, concatenated strings, and template literals.
  // Template interpolation is runtime configuration, so replace it with an
  // explicit marker instead of dropping the tool from the exported manifest.
  const toolMatches = [...match[1].matchAll(/\{\s*name:\s*"([^"]+)",\s*description:\s*([\s\S]*?),\s*inputSchema:/g)];
  const readDescription = (expression: string): string => {
    const literals = [...expression.matchAll(/"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`/g)]
      .map(([, doubleQuoted, templateLiteral]) => doubleQuoted ?? templateLiteral ?? "")
      .join("");
    return literals.replace(/\$\{[^}]+\}/g, "{configured value}");
  };
  const tools = toolMatches.map(([, name, expression]) => ({
    name,
    description: readDescription(expression),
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

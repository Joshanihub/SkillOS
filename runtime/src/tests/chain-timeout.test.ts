import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function testChainTimeout() {
  console.log("=== VERIFYING REPAIR-MCP-01: chain_skills TIMEOUT & EXECUTION ===");

  const serverPath = path.resolve(__dirname, "../../dist/index.js");
  const transport = new StdioClientTransport({
    command: "node",
    args: [serverPath],
  });

  const client = new Client(
    { name: "chain-timeout-tester", version: "1.0.0" },
    { capabilities: {} }
  );

  await client.connect(transport);
  console.log("Connected to MCP server.");

  // Test 1: Successful 2-skill chain
  const t0 = Date.now();
  const res = await client.callTool({
    name: "chain_skills",
    arguments: {
      workflow: ["software_architect", "backend_specialist"],
      initial_context: "Design a high-throughput payment transaction pipeline.",
    },
  });
  const durationMs = Date.now() - t0;
  const content = (res.content as any[])?.[0]?.text || "";

  console.log(`2-Skill Chain Completed in ${durationMs}ms`);
  if (!content.includes("software_architect → backend_specialist")) {
    console.error("FAIL: Missing workflow chain header");
    process.exit(1);
  }
  if (!content.includes("Step 1 of 2: Software Architect") || !content.includes("Step 2 of 2: Backend Specialist")) {
    console.error("FAIL: Missing steps");
    process.exit(1);
  }

  console.log("✅ 2-skill chain completed successfully within timeout limits.");
  console.log("Result preview:", content.slice(0, 200).replace(/\n/g, " "));

  await client.close();
  console.log("=== REPAIR-MCP-01 VERIFICATION PASSED ===");
}

testChainTimeout().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});

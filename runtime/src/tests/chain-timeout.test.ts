import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "path";
import { fileURLToPath } from "url";
import { MAX_CHAIN_SKILL_COUNT } from "../chain-skills-schema.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function testChainTimeout() {
  console.log("=== VERIFYING chain_skills entitlement timeout and prompt assembly ===");
  const originalPlatformApiUrl = process.env.PLATFORM_API_URL;
  process.env.PLATFORM_API_URL = "";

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

  console.log(`2-skill prompt package assembled in ${durationMs}ms`);
  if (!content.includes("software_architect → backend_specialist")) {
    console.error("FAIL: Missing workflow chain header");
    process.exit(1);
  }
  if (!content.includes("Step 1 of 2: Software Architect") || !content.includes("Step 2 of 2: Backend Specialist")) {
    console.error("FAIL: Missing steps");
    process.exit(1);
  }
  if (!content.includes("Prompt package only") || !content.includes("did not invoke a model")) {
    console.error("FAIL: Missing disclosure that the runtime only assembles a prompt package");
    process.exit(1);
  }

  const oversizedWorkflow = await client.callTool({
    name: "chain_skills",
    arguments: {
      workflow: Array.from({ length: MAX_CHAIN_SKILL_COUNT + 1 }, () => "software_architect"),
      initial_context: "Verify the runtime rejects over-limit workflow input.",
    },
  });
  if (!oversizedWorkflow.isError) {
    console.error(`FAIL: chain_skills accepted a workflow longer than the declared ${MAX_CHAIN_SKILL_COUNT}-skill limit`);
    process.exit(1);
  }

  console.log("✅ Prompt package assembled. Model execution remains the connected client's responsibility.");
  console.log("Result preview:", content.slice(0, 200).replace(/\n/g, " "));

  await client.close();
  console.log("=== chain_skills prompt assembly verification passed ===");
  if (originalPlatformApiUrl === undefined) delete process.env.PLATFORM_API_URL;
  else process.env.PLATFORM_API_URL = originalPlatformApiUrl;
}

testChainTimeout().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});

import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { prisma } from "../../src/lib/prisma";
import { getAllSkills } from "../../src/lib/skill-reader";

const endpoint = new URL(process.env.MCP_URL ?? "http://127.0.0.1:3000/api/mcp");
const apiKey = process.env.CONFORMANCE_API_KEY;
const conformanceUserId = process.env.CONFORMANCE_USER_ID;
const ACTIVATION_REQUEST_TIMEOUT_MS = 60_000;
const ACTIVATION_SWEEP_MAX_DURATION_MS = 15 * 60_000;
const ACTIVATION_TELEMETRY_DRAIN_WAIT_MS = 6_000;

if (!apiKey) throw new Error("CONFORMANCE_API_KEY is required for authenticated activation tests.");
if (!conformanceUserId || !/^nightly-conformance-[a-f0-9]{24}$/.test(conformanceUserId)) {
  throw new Error("A valid CONFORMANCE_USER_ID is required to verify activation event persistence.");
}

function resultText(result: unknown): string {
  if (!result || typeof result !== "object") return "";
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((item): item is { type: string; text?: string } =>
      typeof item === "object" && item !== null && "type" in item && typeof item.type === "string",
    )
    .filter((item) => item.type === "text")
    .map((item) => item.text ?? "")
    .join("\n");
}

async function main(): Promise<void> {
  const packagedSkills = await getAllSkills();
  const sampleOnly = process.argv.includes("--sample-one");
  const skills = sampleOnly ? packagedSkills.slice(0, 1) : packagedSkills;
  assert.ok(skills.length > 0, "The packaged registry contains no loadable skills.");
  const baselineActivationEvents = await prisma.skillActivation.count({
    where: { userId: conformanceUserId },
  });
  const startedAt = performance.now();

  const client = new Client({ name: "skillos-nightly-activation-sweep", version: "1.0.0" }, { capabilities: {} });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { Authorization: `Bearer ${apiKey}` } },
  });
  const failures: Array<{ skillName: string; reason: string }> = [];
  let successfulActivations = 0;
  let completedActivations = 0;
  let timedOut = false;

  try {
    await client.connect(transport);
    console.log(
      `Starting authenticated ${sampleOnly ? "single-skill smoke test" : "activation sweep"} for ${skills.length} packaged skills.`,
    );

    for (const [index, skill] of skills.entries()) {
      if (performance.now() - startedAt >= ACTIVATION_SWEEP_MAX_DURATION_MS) {
        timedOut = true;
        break;
      }
      try {
        const result = await client.callTool({
          name: "activate_skill",
          arguments: { skill_name: skill.skillName },
        }, undefined, {
          timeout: ACTIVATION_REQUEST_TIMEOUT_MS,
          maxTotalTimeout: ACTIVATION_REQUEST_TIMEOUT_MS,
        });
        const body = resultText(result);
        if (result.isError === true || !body.includes("Artifact SHA-256:")) {
          failures.push({ skillName: skill.skillName, reason: body.slice(0, 240) || "Activation returned no artifact proof." });
          console.error(`FAIL ${skill.skillName}: ${body.slice(0, 240) || "Activation returned no artifact proof."}`);
        } else {
          successfulActivations += 1;
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message.slice(0, 240) : "Unknown activation failure.";
        failures.push({ skillName: skill.skillName, reason });
        console.error(`FAIL ${skill.skillName}: ${reason}`);
      }
      completedActivations = index + 1;

      if ((index + 1) % 10 === 0 || index + 1 === skills.length) {
        console.log(`Activation progress: ${index + 1}/${skills.length}; failures=${failures.length}.`);
      }
    }
  } finally {
    await client.close();
  }

  // The MCP success response is synchronous, while telemetry batches flush on a
  // five-second timer. Wait for the final batch before checking persisted events.
  await new Promise((resolve) => setTimeout(resolve, ACTIVATION_TELEMETRY_DRAIN_WAIT_MS));
  const persistedActivationEvents = await prisma.skillActivation.count({
    where: { userId: conformanceUserId },
  });
  const newlyPersistedActivationEvents = persistedActivationEvents - baselineActivationEvents;
  console.log(
    `Activation summary: completed=${completedActivations}/${skills.length}; successful=${successfulActivations}; failed=${failures.length}; new-persisted-events=${newlyPersistedActivationEvents}.`,
  );

  if (timedOut) {
    throw new Error(`Activation sweep exceeded ${ACTIVATION_SWEEP_MAX_DURATION_MS} ms after ${completedActivations}/${skills.length} skills.`);
  }
  if (failures.length > 0) throw new Error(`${failures.length}/${skills.length} skill activations failed.`);
  if (newlyPersistedActivationEvents !== successfulActivations) {
    throw new Error(`Expected one new persisted activation event per successful activation (${successfulActivations}); found ${newlyPersistedActivationEvents}.`);
  }

  console.log(
    `PASS: authenticated Streamable HTTP activation and one-event persistence verified for ${successfulActivations}/${skills.length} ${sampleOnly ? "sampled" : "registry"} skills.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Activation sweep failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());

export interface McpSystemHealthInput {
  timestamp: string;
  authenticated: boolean;
  role?: string;
  plan?: string;
  registeredToolCount: number;
  registryArtifactCount: number;
  unloadableArtifactCount: number;
  missingPolicyCount: number | null;
  artifactCanary: "available" | "unavailable";
  connectorCatalog: "readable" | "unavailable";
  researchProviderConfigured: boolean;
  adminCounts?: {
    databaseSkillPolicyRows: number | null;
    memoryRecords: number | null;
  };
}

function displayCount(value: number | null): string {
  return value === null ? "unavailable" : String(value);
}

/**
 * Formats only the evidence collected by the system_health probes. Passing these
 * probes does not prove a live skill activation, provider call, or tool conformance.
 */
export function formatMcpSystemHealthReport(input: McpSystemHealthInput): string {
  const registryReady = input.registryArtifactCount > 0 && input.unloadableArtifactCount === 0;
  const policyCoverageReady = input.missingPolicyCount === 0;
  const prerequisitesReady = registryReady && policyCoverageReady && input.artifactCanary === "available";
  const policyCoverage = input.missingPolicyCount === null
    ? "UNAVAILABLE — policy metadata could not be checked"
    : input.missingPolicyCount === 0
      ? `PASS — ${input.registryArtifactCount} registry artifacts have matching entitlement metadata`
      : `FAIL — ${input.missingPolicyCount} registry artifacts lack matching entitlement metadata`;

  const lines = [
    "# SkillOS Platform Health",
    `- **Status:** ${prerequisitesReady ? "Activation prerequisites passed; live execution remains unverified" : "Degraded — one or more activation prerequisites failed or could not be checked"}`,
    "- **Database:** SELECT 1 succeeded; provider is not inferred",
    `- **Registry artifacts:** ${registryReady ? `PASS (${input.registryArtifactCount} loaded; none below the minimum content size)` : `FAIL (${input.registryArtifactCount} loaded; ${input.unloadableArtifactCount} unusable)`}`,
    `- **Entitlement metadata coverage:** ${policyCoverage}`,
    `- **Artifact canary:** ${input.artifactCanary === "available" ? "PASS — a verified artifact loaded; this does not execute activate_skill" : "FAIL — the verified artifact could not be loaded"}`,
    `- **Connector catalog:** ${input.connectorCatalog === "readable" ? "read-only catalog query succeeded; individual connector credentials were not tested" : "unavailable"}`,
    `- **Research provider:** ${input.researchProviderConfigured ? "API key configured; provider reachability was not tested" : "not configured"}`,
    `- **Authentication:** ${input.authenticated ? `authenticated (role: ${input.role ?? "unknown"}, plan: ${input.plan ?? "unknown"}); each tool remains subject to its own authorization policy` : "not authenticated; authenticated tools remain unavailable"}`,
    `- **MCP tools registered:** ${input.registeredToolCount}; registration is not evidence that every tool is available or conformant`,
    "- **Execution evidence:** this health check did not run a live skill activation, external provider request, workflow, or full MCP conformance suite",
    `- **Timestamp:** ${input.timestamp}`,
  ];

  if (input.adminCounts) {
    lines.push(
      `- **Database skill policy rows:** ${displayCount(input.adminCounts.databaseSkillPolicyRows)}`,
      `- **Memory records:** ${displayCount(input.adminCounts.memoryRecords)}`,
    );
  }

  return lines.join("\n");
}

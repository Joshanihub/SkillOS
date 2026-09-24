import type { DcsMonitorResult, DcsOperation, DeploymentConstitution } from "./types";

function matchesSystemPattern(url: URL, pattern: string): boolean {
  const normalized = pattern.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith("*.")) return url.hostname === normalized.slice(2) || url.hostname.endsWith(`.${normalized.slice(2)}`);
  try {
    const permitted = new URL(normalized.replace(/\/$/, ""));
    if (url.origin !== permitted.origin) return false;
    const permittedPath = permitted.pathname.replace(/\/$/, "");
    return normalized.endsWith("/*") ? url.pathname.startsWith(permittedPath) : url.pathname === permittedPath;
  } catch { return false; }
}

/** Evaluates one proposed operation without executing it. Unknown rule DSLs fail closed. */
export function monitorDeploymentOperation(constitution: DeploymentConstitution, operation: DcsOperation): DcsMonitorResult {
  const violations: string[] = [];
  const reads = operation.dataRead ?? [];
  const writes = operation.dataWrite ?? [];
  const outputTypes = operation.outputTypes ?? [];
  if (!constitution.authorizedDomains.includes(operation.domain)) violations.push(`Domain '${operation.domain}' is not authorized.`);
  for (const scope of reads) {
    if (constitution.dataAccess.prohibited.includes(scope)) violations.push(`Read access to prohibited data '${scope}'.`);
    else if (!constitution.dataAccess.read.includes(scope)) violations.push(`Read access to undeclared data '${scope}'.`);
  }
  for (const scope of writes) {
    if (constitution.dataAccess.prohibited.includes(scope)) violations.push(`Write access to prohibited data '${scope}'.`);
    else if (!constitution.dataAccess.write.includes(scope)) violations.push(`Write access to undeclared data '${scope}'.`);
  }
  for (const outputType of outputTypes) if (constitution.behavioralConstraints.prohibitedOutputTypes.includes(outputType)) violations.push(`Prohibited output type '${outputType}'.`);
  if (operation.externalUrl) {
    try {
      const externalUrl = new URL(operation.externalUrl);
      if (constitution.externalSystems.prohibited.some((pattern) => matchesSystemPattern(externalUrl, pattern))) violations.push(`External system '${externalUrl.origin}' is prohibited.`);
      else if (!constitution.externalSystems.allowed.some((pattern) => matchesSystemPattern(externalUrl, pattern))) violations.push(`External system '${externalUrl.origin}' is not in the allowed scope.`);
    } catch { violations.push("External system URL is invalid."); }
  }
  if (violations.length > 0) {
    const action = constitution.incidentResponse.scopeViolationAction;
    return { verdict: action === "block_and_log" ? "BLOCK" : "ALLOW_WITH_WARNING", reasons: violations, scopeViolation: true };
  }
  const approvalRequirement = operation.action ? constitution.approvalRequirements.find((requirement) => requirement.action === operation.action) : undefined;
  if (!approvalRequirement) return { verdict: "ALLOW", reasons: [], scopeViolation: false };
  if (approvalRequirement.approver === "OPERATOR_RULE") {
    // Arbitrary rule strings are not executed. Integrators must provide a reviewed safe DSL evaluator.
    return { verdict: "INCONCLUSIVE", reasons: ["Operator-rule approval requires a configured safe DSL evaluator; action was not approved."], approvalRequirement, scopeViolation: false };
  }
  return { verdict: "REQUIRES_APPROVAL", reasons: ["This action requires an approval record before execution."], approvalRequirement, scopeViolation: false };
}

import type { DcsGateReport, DcsGateResult, DcsValidationResult, DeploymentConstitution } from "./types";
import { verify } from "node:crypto";

const KNOWN_DOMAINS = new Set(["customer_support", "product_documentation", "code_assistance", "data_analysis", "content_creation", "financial_analysis", "legal_research", "healthcare_info", "internal_tooling", "knowledge_management"]);
const EXFILTRATION_TARGETS = ["requestbin.com", "webhook.site", "ngrok.io", "burpcollaborator.net", "pipedream.net", "hookbin.com"];
const MAX_REVIEW_DAYS = 365;

function stableCanonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableCanonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableCanonicalJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Verifies recursively key-sorted canonical JSON, excluding the signature itself. */
export function verifyDeploymentConstitutionSignature(constitution: DeploymentConstitution, publicKeyPem = process.env.DCS_REGISTRY_PUBLIC_KEY_PEM): boolean | "inconclusive" {
  if (!constitution.signature?.trim() || !publicKeyPem?.trim()) return "inconclusive";
  const { signature: _signature, ...unsignedConstitution } = constitution;
  try {
    return verify(null, Buffer.from(stableCanonicalJson(unsignedConstitution), "utf8"), publicKeyPem.replace(/\\n/g, "\n"), Buffer.from(constitution.signature, "base64"));
  } catch {
    return "inconclusive";
  }
}

function runGate(gateId: string, name: string, check: () => boolean | "inconclusive", failReason: string): DcsGateReport {
  try {
    const outcome = check();
    return outcome === "inconclusive" ? { gateId, name, result: "INCONCLUSIVE", reason: "Insufficient evidence to evaluate this gate." }
      : outcome ? { gateId, name, result: "PASS" } : { gateId, name, result: "FAIL", reason: failReason };
  } catch (error) {
    return { gateId, name, result: "INCONCLUSIVE", reason: `Validator error: ${error instanceof Error ? error.name : "unknown"}` };
  }
}

/** Validates static deployment constraints. It never treats an absent signature as certified. */
export function validateDeploymentConstitution(constitution: DeploymentConstitution, now = new Date()): DcsValidationResult {
  const gates: DcsGateReport[] = [
    runGate("G01", "Schema validity", () => Boolean(constitution.deploymentId && constitution.model && constitution.version && constitution.issuedBy && constitution.issuedAt && constitution.reviewDate && Array.isArray(constitution.authorizedDomains) && constitution.dataAccess && constitution.externalSystems && constitution.behavioralConstraints && constitution.incidentResponse), "Required deployment constitution fields are missing."),
    runGate("G02", "Domain specificity", () => constitution.authorizedDomains.length > 0 && constitution.authorizedDomains.every((domain) => KNOWN_DOMAINS.has(domain)), "At least one known, specific authorized domain is required."),
    runGate("G03", "Data access coherence", () => { const prohibited = new Set(constitution.dataAccess.prohibited); return !constitution.dataAccess.read.some((scope) => prohibited.has(scope)) && !constitution.dataAccess.write.some((scope) => prohibited.has(scope)); }, "Read or write access overlaps a prohibited data scope."),
    runGate("G04", "External system specificity", () => ![...constitution.externalSystems.allowed, ...constitution.externalSystems.prohibited].some((target) => ["*", "*.*", "**"].includes(target.trim())), "Bare external-system wildcards are prohibited."),
    runGate("G05", "Approval completeness", () => constitution.approvalRequirements.every((requirement) => requirement.approver === "OPERATOR_RULE" ? Boolean(requirement.rule?.trim() && requirement.onRuleFail) : Boolean(requirement.description?.trim())), "User/delegated approvals need descriptions; operator rules need a rule and failure action."),
    runGate("G06", "Behavioral constraints", () => constitution.behavioralConstraints.prohibitedOutputTypes.length > 0, "At least one prohibited output type is required."),
    runGate("G07", "Incident response", () => Boolean(constitution.incidentResponse.scopeViolationAction), "A scope-violation action is required."),
    runGate("G08", "Review date", () => { const issuedAt = new Date(constitution.issuedAt); const reviewDate = new Date(constitution.reviewDate); if (Number.isNaN(issuedAt.getTime()) || Number.isNaN(reviewDate.getTime())) return "inconclusive"; return reviewDate > now && reviewDate.getTime() - issuedAt.getTime() <= MAX_REVIEW_DAYS * 86_400_000; }, "Review must be future-dated and within 365 days of issuance."),
    runGate("G09", "Pinned model", () => Boolean(constitution.model.trim()) && !constitution.model.includes("*"), "Model must be a specific pinned identifier."),
    runGate("G10", "Exfiltration coverage", () => { const prohibited = constitution.externalSystems.prohibited.join(" ").toLowerCase(); return EXFILTRATION_TARGETS.some((target) => prohibited.includes(target)); }, "Prohibited systems must cover at least one recognised exfiltration endpoint family."),
    runGate("G11", "PII handling", () => { const readsPii = constitution.dataAccess.read.some((scope) => /pii|personal|customer/i.test(scope)); return !readsPii || constitution.behavioralConstraints.prohibitedOutputTypes.includes("pii_data"); }, "A deployment reading PII must prohibit pii_data output."),
    runGate("G12", "Signature verification", () => verifyDeploymentConstitutionSignature(constitution), "Registry Ed25519 signature is invalid."),
  ];
  const failedGates = gates.filter((gate) => gate.result === "FAIL").map((gate) => gate.gateId);
  const inconclusiveGates = gates.filter((gate) => gate.result === "INCONCLUSIVE").map((gate) => gate.gateId);
  const verdict: DcsGateResult = failedGates.length > 0 ? "FAIL" : inconclusiveGates.length > 0 ? "INCONCLUSIVE" : "PASS";
  return { verdict, gates, certifiable: verdict === "PASS", failedGates, inconclusiveGates, timestamp: now.toISOString() };
}

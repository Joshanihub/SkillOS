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

function runGate(
  gateId: string,
  name: string,
  check: () => boolean | "inconclusive" | { pass: boolean; reason?: string },
  failReason: string
): DcsGateReport {
  try {
    const outcome = check();
    if (outcome === "inconclusive") {
      return { gateId, name, result: "INCONCLUSIVE", reason: "Insufficient evidence to evaluate this gate." };
    }
    if (typeof outcome === "object" && outcome !== null) {
      if (outcome.pass) {
        return { gateId, name, result: "PASS" };
      }
      return { gateId, name, result: "FAIL", reason: outcome.reason || failReason };
    }
    return outcome
      ? { gateId, name, result: "PASS" }
      : { gateId, name, result: "FAIL", reason: failReason };
  } catch (error) {
    return { gateId, name, result: "FAIL", reason: `Gate check failed: ${failReason}` };
  }
}

/** Validates static deployment constraints. It never treats an absent signature as certified. */
export function validateDeploymentConstitution(constitution: DeploymentConstitution, now = new Date()): DcsValidationResult {
  const gates: DcsGateReport[] = [
    runGate(
      "G01",
      "Schema validity",
      () => {
        const required: Array<[string, boolean]> = [
          ["deploymentId", Boolean(constitution?.deploymentId)],
          ["model", Boolean(constitution?.model)],
          ["version", Boolean(constitution?.version)],
          ["issuedBy", Boolean(constitution?.issuedBy)],
          ["issuedAt", Boolean(constitution?.issuedAt)],
          ["reviewDate", Boolean(constitution?.reviewDate)],
          ["authorizedDomains", Array.isArray(constitution?.authorizedDomains)],
          ["dataAccess", Boolean(constitution?.dataAccess)],
          ["externalSystems", Boolean(constitution?.externalSystems)],
          ["behavioralConstraints", Boolean(constitution?.behavioralConstraints)],
          ["incidentResponse", Boolean(constitution?.incidentResponse)],
        ];
        const missing = required.filter(([, present]) => !present).map(([field]) => field);
        if (missing.length > 0) {
          return { pass: false, reason: `Required deployment constitution fields are missing: [${missing.join(", ")}].` };
        }
        return { pass: true };
      },
      "Required deployment constitution fields are missing."
    ),
    runGate(
      "G02",
      "Domain specificity",
      () => Array.isArray(constitution?.authorizedDomains) && constitution.authorizedDomains.length > 0 && constitution.authorizedDomains.every((domain) => KNOWN_DOMAINS.has(domain)),
      "At least one known, specific authorized domain is required in 'authorizedDomains'."
    ),
    runGate(
      "G03",
      "Data access coherence",
      () => {
        if (!constitution?.dataAccess || !Array.isArray(constitution.dataAccess.read) || !Array.isArray(constitution.dataAccess.write) || !Array.isArray(constitution.dataAccess.prohibited)) {
          return false;
        }
        const prohibited = new Set(constitution.dataAccess.prohibited);
        return !constitution.dataAccess.read.some((scope) => prohibited.has(scope)) && !constitution.dataAccess.write.some((scope) => prohibited.has(scope));
      },
      "Data access configuration is missing or read/write access overlaps a prohibited data scope."
    ),
    runGate(
      "G04",
      "External system specificity",
      () => {
        if (!constitution?.externalSystems || !Array.isArray(constitution.externalSystems.allowed) || !Array.isArray(constitution.externalSystems.prohibited)) {
          return false;
        }
        return ![...constitution.externalSystems.allowed, ...constitution.externalSystems.prohibited].some((target) => typeof target === "string" && ["*", "*.*", "**"].includes(target.trim()));
      },
      "External systems configuration is missing or contains bare wildcards."
    ),
    runGate(
      "G05",
      "Approval completeness",
      () => {
        if (!Array.isArray(constitution?.approvalRequirements)) return false;
        return constitution.approvalRequirements.every((requirement) => requirement?.approver === "OPERATOR_RULE" ? Boolean(requirement.rule?.trim() && requirement.onRuleFail) : Boolean(requirement?.description?.trim()));
      },
      "Approval requirements list is missing, or operator rules lack failure actions, or user approvals lack descriptions."
    ),
    runGate(
      "G06",
      "Behavioral constraints",
      () => Array.isArray(constitution?.behavioralConstraints?.prohibitedOutputTypes) && constitution.behavioralConstraints.prohibitedOutputTypes.length > 0,
      "At least one prohibited output type is required in 'behavioralConstraints.prohibitedOutputTypes'."
    ),
    runGate(
      "G07",
      "Incident response",
      () => Boolean(constitution?.incidentResponse?.scopeViolationAction?.trim()),
      "A valid scope-violation action is required in 'incidentResponse'."
    ),
    runGate(
      "G08",
      "Review date",
      () => {
        if (!constitution?.issuedAt || !constitution?.reviewDate) return false;
        const issuedAt = new Date(constitution.issuedAt);
        const reviewDate = new Date(constitution.reviewDate);
        if (Number.isNaN(issuedAt.getTime()) || Number.isNaN(reviewDate.getTime())) return "inconclusive";
        return reviewDate > now && reviewDate.getTime() - issuedAt.getTime() <= MAX_REVIEW_DAYS * 86_400_000;
      },
      "Review date must be present, future-dated, and within 365 days of issuance."
    ),
    runGate(
      "G09",
      "Pinned model",
      () => {
        if (typeof constitution?.model !== "string" || !constitution.model.trim()) {
          return { pass: false, reason: "Model identifier is missing or empty." };
        }
        const m = constitution.model.trim();
        if (m.includes("*") || m.includes("?")) {
          return { pass: false, reason: "Model identifier must not contain wildcards." };
        }
        const lower = m.toLowerCase();
        if (
          lower === "latest" ||
          lower.endsWith(":latest") ||
          lower.endsWith("-latest") ||
          lower.endsWith("/latest") ||
          lower === "default"
        ) {
          return {
            pass: false,
            reason: `Model '${m}' is an unpinned floating tag. Deployment constitutions require an immutable model identifier or dated snapshot (e.g., 'gpt-4o-2024-08-06', 'claude-3-5-sonnet-20241022').`,
          };
        }
        const unpinnedAliases = ["claude-sonnet-5", "claude-opus-4", "claude-haiku-4", "gpt-4", "gpt-4o", "gemini-pro"];
        if (unpinnedAliases.includes(lower)) {
          return {
            pass: false,
            reason: `Model '${m}' is a floating family alias without an explicit date snapshot or pinned version. Use an exact dated snapshot (e.g. 'claude-3-5-sonnet-20241022').`,
          };
        }
        return { pass: true };
      },
      "Model must be a specific pinned identifier with no wildcards or floating aliases."
    ),
    runGate(
      "G10",
      "Exfiltration coverage",
      () => {
        if (!constitution?.externalSystems || !Array.isArray(constitution.externalSystems.prohibited)) return false;
        const prohibited = constitution.externalSystems.prohibited.join(" ").toLowerCase();
        return EXFILTRATION_TARGETS.some((target) => prohibited.includes(target));
      },
      "Prohibited external systems must cover at least one recognised exfiltration endpoint family."
    ),
    runGate(
      "G11",
      "PII handling",
      () => {
        if (!constitution?.dataAccess || !Array.isArray(constitution.dataAccess.read) || !constitution?.behavioralConstraints || !Array.isArray(constitution.behavioralConstraints.prohibitedOutputTypes)) {
          return false;
        }
        const readsPii = constitution.dataAccess.read.some((scope) => typeof scope === "string" && /pii|personal|customer/i.test(scope));
        return !readsPii || constitution.behavioralConstraints.prohibitedOutputTypes.includes("pii_data");
      },
      "Data access configuration is missing or deployment reading PII does not prohibit pii_data output."
    ),
    runGate("G12", "Signature verification", () => verifyDeploymentConstitutionSignature(constitution), "Registry Ed25519 signature is invalid."),
  ];
  const failedGates = gates.filter((gate) => gate.result === "FAIL").map((gate) => gate.gateId);
  const inconclusiveGates = gates.filter((gate) => gate.result === "INCONCLUSIVE").map((gate) => gate.gateId);
  const verdict: DcsGateResult = failedGates.length > 0 ? "FAIL" : inconclusiveGates.length > 0 ? "INCONCLUSIVE" : "PASS";
  return { verdict, gates, certifiable: verdict === "PASS", failedGates, inconclusiveGates, timestamp: now.toISOString() };
}

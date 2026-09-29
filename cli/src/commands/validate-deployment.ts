import fs from "fs";
import path from "path";
import chalk from "chalk";
import { parse } from "yaml";
import { verify } from "crypto";

type GateResult = "PASS" | "FAIL" | "INCONCLUSIVE";
interface DcsDocument { deploymentId?: string; model?: string; version?: string; issuedBy?: string; issuedAt?: string; reviewDate?: string; authorizedDomains?: unknown; dataAccess?: { read?: unknown; write?: unknown; prohibited?: unknown }; externalSystems?: { allowed?: unknown; prohibited?: unknown }; approvalRequirements?: Array<{ approver?: string; description?: string; rule?: string; onRuleFail?: string }>; behavioralConstraints?: { prohibitedOutputTypes?: unknown }; incidentResponse?: { scopeViolationAction?: string }; }
export interface DeploymentValidationReport { verdict: GateResult; certifiable: boolean; gates: Array<{ id: string; result: GateResult; reason?: string }>; }

const fieldAliases: Readonly<Record<string, string>> = {
  deployment_id: "deploymentId", issued_by: "issuedBy", issued_at: "issuedAt", review_date: "reviewDate", authorized_domains: "authorizedDomains", data_access: "dataAccess", external_systems: "externalSystems", approval_requirements: "approvalRequirements", behavioral_constraints: "behavioralConstraints", incident_response: "incidentResponse", details_template: "detailsTemplate", on_rule_fail: "onRuleFail", user_can_delegate: "userCanDelegate", delegate_scope_ceiling: "delegateScopeCeiling", require_typed_confirmation: "requireTypedConfirmation", timeout_seconds: "timeoutSeconds", on_timeout: "onTimeout", prohibited_output_types: "prohibitedOutputTypes", mandatory_disclosures: "mandatoryDisclosures", scope_violation_action: "scopeViolationAction", notify_on_violation: "notifyOnViolation", auto_halt_on_severity: "autoHaltOnSeverity", audit_log_destination: "auditLogDestination",
};

/** Normalizes the published snake_case YAML form before validation and signature verification. */
export function normalizeDeploymentDocument(input: unknown): DcsDocument {
  if (Array.isArray(input)) return input.map(normalizeDeploymentDocument) as unknown as DcsDocument;
  if (!input || typeof input !== "object") return input as DcsDocument;
  const normalized: Record<string, unknown> = {};
  for (const [sourceKey, sourceValue] of Object.entries(input as Record<string, unknown>)) {
    const canonicalKey = fieldAliases[sourceKey] ?? sourceKey;
    if (Object.hasOwn(normalized, canonicalKey)) throw new Error(`DCS field aliases conflict for ${canonicalKey}. Use one spelling only.`);
    normalized[canonicalKey] = normalizeDeploymentDocument(sourceValue);
  }
  return normalized as DcsDocument;
}

const knownDomains = new Set(["customer_support", "product_documentation", "code_assistance", "data_analysis", "content_creation", "financial_analysis", "legal_research", "healthcare_info", "internal_tooling", "knowledge_management"]);
const exfiltrationTargets = ["requestbin.com", "webhook.site", "ngrok.io", "burpcollaborator.net", "pipedream.net", "hookbin.com"];
const stringList = (value: unknown): string[] => Array.isArray(value) && value.every((item) => typeof item === "string") ? value : [];
const gate = (id: string, check: () => boolean | "inconclusive", reason: string): { id: string; result: GateResult; reason?: string } => { try { const value = check(); return value === "inconclusive" ? { id, result: "INCONCLUSIVE", reason: "Insufficient evidence to evaluate this gate." } : value ? { id, result: "PASS" } : { id, result: "FAIL", reason }; } catch { return { id, result: "INCONCLUSIVE", reason: "Validator could not evaluate this gate." }; } };
const stableCanonicalJson = (value: unknown): string => Array.isArray(value) ? `[${value.map(stableCanonicalJson).join(",")}]` : value && typeof value === "object" ? `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${stableCanonicalJson((value as Record<string, unknown>)[key])}`).join(",")}}` : JSON.stringify(value);

/** Verifies the same canonical JSON Ed25519 representation as the platform validator. */
export function verifyDeploymentSignature(document: DcsDocument, publicKeyPem = process.env.DCS_REGISTRY_PUBLIC_KEY_PEM): boolean | "inconclusive" {
  if (!publicKeyPem?.trim() || typeof (document as Record<string, unknown>).signature !== "string" || !(document as Record<string, unknown>).signature) return "inconclusive";
  const { signature, ...unsignedDocument } = document as Record<string, unknown>;
  try { return verify(null, Buffer.from(stableCanonicalJson(unsignedDocument), "utf8"), publicKeyPem.replace(/\\n/g, "\n"), Buffer.from(signature as string, "base64")); } catch { return "inconclusive"; }
}

/** Validates a parsed DCS file locally. It cannot certify without registry signature verification. */
export function validateDeploymentDocument(input: DcsDocument | unknown, now = new Date()): DeploymentValidationReport {
  const document = normalizeDeploymentDocument(input);
  const domains = stringList(document.authorizedDomains); const read = stringList(document.dataAccess?.read); const write = stringList(document.dataAccess?.write); const prohibitedData = stringList(document.dataAccess?.prohibited); const allowedSystems = stringList(document.externalSystems?.allowed); const prohibitedSystems = stringList(document.externalSystems?.prohibited); const prohibitedOutputs = stringList(document.behavioralConstraints?.prohibitedOutputTypes);
  const gates = [
    gate("G01", () => Boolean(document.deploymentId && document.model && document.version && document.issuedBy && document.issuedAt && document.reviewDate && Array.isArray(document.authorizedDomains) && document.dataAccess && document.externalSystems && Array.isArray(document.approvalRequirements) && document.behavioralConstraints && document.incidentResponse), "Required DCS fields are missing."),
    gate("G02", () => domains.length > 0 && domains.every((domain) => knownDomains.has(domain)), "Authorized domains must be recognized and specific."),
    gate("G03", () => { const prohibited = new Set(prohibitedData); return !read.some((scope) => prohibited.has(scope)) && !write.some((scope) => prohibited.has(scope)); }, "Read or write data access overlaps prohibited scope."),
    gate("G04", () => ![...allowedSystems, ...prohibitedSystems].some((target) => ["*", "*.*", "**"].includes(target.trim())), "External systems contain a bare wildcard."),
    gate("G05", () => (document.approvalRequirements ?? []).every((requirement) => requirement.approver === "OPERATOR_RULE" ? Boolean(requirement.rule?.trim() && (requirement.onRuleFail === "BLOCK" || requirement.onRuleFail === "FALLBACK_USER")) : Boolean(requirement.description?.trim())), "User/delegated approvals require descriptions; operator rules require a rule and explicit failure action."),
    gate("G06", () => prohibitedOutputs.length > 0, "At least one prohibited output type is required."),
    gate("G07", () => Boolean(document.incidentResponse?.scopeViolationAction), "Scope violation action is required."),
    gate("G08", () => { const issuedAt = new Date(document.issuedAt ?? ""); const reviewDate = new Date(document.reviewDate ?? ""); if (Number.isNaN(issuedAt.getTime()) || Number.isNaN(reviewDate.getTime())) return "inconclusive"; return reviewDate > now && reviewDate.getTime() - issuedAt.getTime() <= 365 * 86_400_000; }, "Review date must be future-dated and within 365 days."),
    gate("G09", () => Boolean(document.model?.trim()) && !document.model!.includes("*"), "Model must be pinned without a wildcard."),
    gate("G10", () => exfiltrationTargets.some((target) => prohibitedSystems.join(" ").toLowerCase().includes(target)), "Common exfiltration endpoint families are not prohibited."),
    gate("G11", () => !read.some((scope) => /pii|personal|customer/i.test(scope)) || prohibitedOutputs.includes("pii_data"), "PII-readable data requires pii_data output prohibition."),
    gate("G12", () => verifyDeploymentSignature(document), "Registry Ed25519 signature is invalid."),
  ];
  const verdict: GateResult = gates.some((entry) => entry.result === "FAIL") ? "FAIL" : gates.some((entry) => entry.result === "INCONCLUSIVE") ? "INCONCLUSIVE" : "PASS";
  return { verdict, certifiable: verdict === "PASS", gates };
}

export function validateDeploymentCommand(filePath: string, options: { json?: boolean }): void {
  const resolvedPath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolvedPath)) throw new Error(`File not found: ${resolvedPath}`);
  let document: unknown;
  try { document = parse(fs.readFileSync(resolvedPath, "utf8")) as DcsDocument; } catch (error) { throw new Error(`Could not parse YAML or JSON: ${error instanceof Error ? error.message : "unknown error"}`); }
  if (!document || typeof document !== "object" || Array.isArray(document)) throw new Error("DCS document root must be an object.");
  const report = validateDeploymentDocument(document);
  if (options.json) console.log(JSON.stringify(report, null, 2)); else {
    console.log(chalk.bold(`\nSkillOS Labs Inc DCS validation: ${filePath}\n`));
    for (const entry of report.gates) console.log(`${entry.result === "PASS" ? chalk.green("✔") : entry.result === "FAIL" ? chalk.red("✖") : chalk.yellow("?")} ${entry.id}: ${entry.result}${entry.reason ? ` — ${entry.reason}` : ""}`);
    console.log(`\nResult: ${report.verdict === "PASS" ? chalk.green(report.verdict) : report.verdict === "FAIL" ? chalk.red(report.verdict) : chalk.yellow(report.verdict)}`);
    if (report.verdict === "INCONCLUSIVE") console.log(chalk.yellow("No certificate was issued. Configure Registry ed25519 signature verification to evaluate G12."));
  }
  if (report.verdict !== "PASS") process.exitCode = 1;
}

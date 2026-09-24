/** Maps the published snake_case DCS spelling to the canonical camelCase transport contract. */
const DCS_FIELD_ALIASES: Readonly<Record<string, string>> = {
  deployment_id: "deploymentId",
  issued_by: "issuedBy",
  issued_at: "issuedAt",
  review_date: "reviewDate",
  authorized_domains: "authorizedDomains",
  data_access: "dataAccess",
  external_systems: "externalSystems",
  approval_requirements: "approvalRequirements",
  behavioral_constraints: "behavioralConstraints",
  incident_response: "incidentResponse",
  details_template: "detailsTemplate",
  on_rule_fail: "onRuleFail",
  user_can_delegate: "userCanDelegate",
  delegate_scope_ceiling: "delegateScopeCeiling",
  require_typed_confirmation: "requireTypedConfirmation",
  timeout_seconds: "timeoutSeconds",
  on_timeout: "onTimeout",
  prohibited_output_types: "prohibitedOutputTypes",
  mandatory_disclosures: "mandatoryDisclosures",
  scope_violation_action: "scopeViolationAction",
  notify_on_violation: "notifyOnViolation",
  auto_halt_on_severity: "autoHaltOnSeverity",
  audit_log_destination: "auditLogDestination",
};

export class DcsNormalizationError extends Error {
  constructor(message: string) { super(message); this.name = "DcsNormalizationError"; }
}

/**
 * Canonicalizes a JSON/YAML DCS input before schema validation and signature verification.
 * Failure mode: two spellings of the same field are rejected to avoid ambiguous authority.
 */
export function normalizeDeploymentConstitutionInput(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(normalizeDeploymentConstitutionInput);
  if (!input || typeof input !== "object") return input;
  const normalized: Record<string, unknown> = {};
  for (const [sourceKey, sourceValue] of Object.entries(input as Record<string, unknown>)) {
    const canonicalKey = DCS_FIELD_ALIASES[sourceKey] ?? sourceKey;
    if (Object.hasOwn(normalized, canonicalKey)) {
      throw new DcsNormalizationError(`DCS field aliases conflict for ${canonicalKey}. Use one spelling only.`);
    }
    normalized[canonicalKey] = normalizeDeploymentConstitutionInput(sourceValue);
  }
  return normalized;
}

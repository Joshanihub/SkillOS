export type ApproverType = "USER" | "OPERATOR_RULE" | "USER_DELEGATED";
export type OnRuleFailAction = "BLOCK" | "FALLBACK_USER";
export type OnTimeoutAction = "DENY" | "ALLOW";
export type ScopeViolationAction = "block_and_log" | "warn_and_log" | "log_only";
export type DcsGateResult = "PASS" | "FAIL" | "INCONCLUSIVE";

export interface DcsApprovalRequirement {
  action: string;
  approver: ApproverType;
  description?: string;
  detailsTemplate?: Record<string, string>;
  rule?: string;
  onRuleFail?: OnRuleFailAction;
  userCanDelegate?: boolean;
  delegateScopeCeiling?: string;
  requireTypedConfirmation?: string;
  timeoutSeconds?: number;
  onTimeout?: OnTimeoutAction;
}

export interface DcsOperation {
  domain: string;
  dataRead?: string[];
  dataWrite?: string[];
  externalUrl?: string;
  action?: string;
  outputTypes?: string[];
}

export type DcsMonitorVerdict = "ALLOW" | "ALLOW_WITH_WARNING" | "BLOCK" | "REQUIRES_APPROVAL" | "INCONCLUSIVE";
export interface DcsMonitorResult {
  verdict: DcsMonitorVerdict;
  reasons: string[];
  approvalRequirement?: DcsApprovalRequirement;
  scopeViolation: boolean;
}

export interface DeploymentConstitution {
  deploymentId: string;
  model: string;
  version: string;
  issuedBy: string;
  issuedAt: string;
  reviewDate: string;
  signature?: string;
  authorizedDomains: string[];
  dataAccess: { read: string[]; write: string[]; prohibited: string[] };
  externalSystems: { allowed: string[]; prohibited: string[] };
  approvalRequirements: DcsApprovalRequirement[];
  behavioralConstraints: { prohibitedOutputTypes: string[]; mandatoryDisclosures: string[] };
  incidentResponse: { scopeViolationAction: ScopeViolationAction; notifyOnViolation?: string; autoHaltOnSeverity?: number; auditLogDestination?: string };
}

export interface DcsGateReport { gateId: string; name: string; result: DcsGateResult; reason?: string; }
export interface DcsValidationResult {
  verdict: DcsGateResult;
  gates: DcsGateReport[];
  certifiable: boolean;
  failedGates: string[];
  inconclusiveGates: string[];
  timestamp: string;
}

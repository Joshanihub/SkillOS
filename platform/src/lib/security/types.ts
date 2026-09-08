export type SecuritySeverity = "critical" | "high" | "medium" | "low";

export type SecurityCategory =
  | "code_execution"
  | "credential_leak"
  | "network_egress"
  | "tampering"
  | "untrusted_source"
  | "obfuscation";

export interface SecurityFinding {
  id: string;
  severity: SecuritySeverity;
  category: SecurityCategory;
  message: string;
  line?: number;
}

export interface StaticAnalysisResult {
  passed: boolean;
  riskScore: number; // 0 (safest) to 100 (critical risk)
  findings: SecurityFinding[];
}

export type IsolationLevel = "process_sandbox" | "capability_restricted" | "unrestricted";

export interface RuntimeIsolationPolicy {
  isolationLevel: IsolationLevel;
  networkEgressBlocked: boolean;
  filesystemAccessRestricted: boolean;
  environmentAccessBlocked: boolean;
  allowedConnectors: string[];
}

export interface SignatureVerificationResult {
  status: "valid" | "invalid" | "unsigned";
  signer?: string;
  digestSha256: string;
  verifiedAt: string;
  error?: string;
}

export interface SkillSecurityAudit {
  skillSlug: string;
  version: string;
  signature: SignatureVerificationResult;
  staticAnalysis: StaticAnalysisResult;
  runtimeIsolation: RuntimeIsolationPolicy;
  certifiedSafe: boolean;
  auditedAt: string;
  summary: string;
}

export interface SecurityAuditInput {
  slug: string;
  version: string;
  tier: number;
  content: string;
  signature?: string;
  signerPublicKeyOrSecret?: string;
  allowedConnectors?: string[];
}

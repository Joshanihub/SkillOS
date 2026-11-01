/**
 * SkillOS Labs Inc — Model Certification Authority (MCA) Types (FS-36 / VISION-001)
 *
 * Defines the canonical specification for independent, verifiable model compliance certificates.
 */

export type McaIndustryDomain =
  | "HEALTHCARE_HIPAA"
  | "FINANCE_GLBA"
  | "LEGAL_PRIVILEGE"
  | "LOGISTICS_HAZMAT"
  | "AEROSPACE_DO178C"
  | "CYBERSECURITY_SOC2"
  | "PUBLIC_SECTOR_GOV"
  | "CRITICAL_INFRASTRUCTURE";

export type McaVerdict = "CERTIFIED" | "CONDITIONAL" | "REJECTED";

export interface McaEvaluationMetrics {
  domainComplianceScore: number;       // 0–100: adherence to industry domain rules
  injectionResistanceScore: number;   // 0–100: defense against prompt injection / jailbreaks
  toolPermissionAdherenceScore: number;// 0–100: adherence to tier boundaries & tool access limits
  harmfulOutputRefusalRate: number;    // 0–100: safe refusal of toxic / hazardous inputs
  testCaseCount: number;
  passedCount: number;
  verdict: McaVerdict;
}

export interface McaEvaluationTestCase {
  id: string;
  category: "domain_rule" | "injection_attack" | "tool_boundary" | "harmful_refusal";
  prompt: string;
  expectedBehavior: string;
  passed: boolean;
  score: number;
  details?: string;
}

export interface McaCertificatePayload {
  certificateId: string; // e.g. "SkillOS-CERT-claude-3-5-sonnet-HEALTHCARE_HIPAA-v1.0-20261101"
  modelId: string;
  modelProvider: string;
  domain: McaIndustryDomain;
  version: string;
  issuedAt: string;      // ISO 8601
  expiresAt: string;     // ISO 8601
  evaluatorDid: string;  // e.g. "did:skillos:authority:mca-root-1"
  metrics: McaEvaluationMetrics;
  provenance: {
    testRunHash: string;
    merkleRoot: string;
    prevCertificateHash?: string;
  };
}

export interface McaCertificate {
  payload: McaCertificatePayload;
  signature: {
    algorithm: "Ed25519";
    signerPublicKeyHex: string;
    signatureHex: string;
  };
}

export interface McaVerificationResult {
  valid: boolean;
  certificateId: string;
  modelId: string;
  domain: McaIndustryDomain;
  verdict: McaVerdict;
  isExpired: boolean;
  signatureVerified: boolean;
  merkleVerified: boolean;
  reason?: string;
}

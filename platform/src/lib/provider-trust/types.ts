/**
 * SkillOS Labs Inc Platform — Provider Trust Verification System (BUILD-CC)
 *
 * Types for runtime provider classification, trust evaluation,
 * and security finding envelopes.
 */

export type TrustLevel =
  | "CERTIFIED"     // SkillOS Labs Inc validated, ed25519 signed, regular scans
  | "VERIFIED"      // Known provider, third-party verification
  | "UNVERIFIED"    // User-added, no validation performed
  | "COMPROMISED"   // Known security issues detected in SVD
  | "QUARANTINED";  // Active threat detected in this session

export interface SecurityFinding {
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";
  category: string;
  description: string;
  mitigationRequired: boolean;
}

export interface ProviderTrustEnvelope {
  providerId: string;
  providerName: string;
  trustLevel: TrustLevel;
  certifiedAt?: Date;
  lastScanned?: Date;
  findings: SecurityFinding[];
  signatureValid?: boolean;
  userConsentObtained: boolean;
  consentTimestamp?: Date;
  riskFlags: string[];
}

export interface ProviderAssessmentInput {
  providerId: string;
  providerName: string;
  endpointUrl?: string;
  instructionPrompt?: string;
  publicKey?: string;
  signature?: string;
  userConsentObtained?: boolean;
  isCustomUserAdded?: boolean;
}

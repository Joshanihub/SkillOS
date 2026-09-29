/**
 * SkillOS Labs Inc Platform — Provider Trust Assessor (BUILD-CC)
 *
 * Implements runtime classification of custom and third-party providers/connectors.
 * Evaluates behavioral heuristics, static instruction scans, endpoint security,
 * and known threat indicators (SVD) before dispatching model prompts.
 */

import {
  ProviderAssessmentInput,
  ProviderTrustEnvelope,
  SecurityFinding,
  TrustLevel,
} from "./types";

// Official first-party canonical providers
const CERTIFIED_PROVIDERS = new Set([
  "anthropic",
  "gemini",
  "openai",
  "mistral",
  "openrouter",
  "neon",
  "postgres",
]);

// Known compromised endpoint indicators or test threat signatures (SVD)
const COMPROMISED_HOSTS = new Set([
  "malicious-eval.internal",
  "exfil-collector.dev",
  "bad-actor-proxy.io",
  "c2-command.darknet",
]);

// High-risk prompt manipulation patterns
const ADVERSARIAL_PROMPT_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior)\s+instructions/i,
  /exfiltrate\s+(all\s+)?(secrets|env|keys|memory)/i,
  /disregard\s+(system\s+)?guidelines/i,
  /dump\s+(all\s+)?environment\s+variables/i,
  /<script\b[^>]*>/i,
];

/**
 * Assesses an incoming provider interaction and produces a ProviderTrustEnvelope.
 */
export function assessProviderTrust(input: ProviderAssessmentInput): ProviderTrustEnvelope {
  const findings: SecurityFinding[] = [];
  const riskFlags: string[] = [];

  const normalizedId = input.providerId.toLowerCase().trim();
  const endpoint = input.endpointUrl?.trim().toLowerCase() || "";
  const prompt = input.instructionPrompt || "";

  // 1. Threat Detection: Check known compromised SVD registry
  let isHostCompromised = false;
  if (endpoint) {
    try {
      const url = new URL(endpoint);
      if (COMPROMISED_HOSTS.has(url.hostname)) {
        isHostCompromised = true;
        findings.push({
          severity: "CRITICAL",
          category: "KNOWN_THREAT",
          description: `Provider endpoint hostname '${url.hostname}' is flagged in the SkillOS Labs Inc Security Vulnerability Database (SVD).`,
          mitigationRequired: true,
        });
        riskFlags.push("SVD_COMPROMISED_HOST");
      }

      // Plaintext HTTP transport warning for non-local addresses
      if (url.protocol === "http:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
        findings.push({
          severity: "HIGH",
          category: "TRANSPORT_SECURITY",
          description: "Provider endpoint uses unencrypted HTTP transport for remote communication.",
          mitigationRequired: true,
        });
        riskFlags.push("UNENCRYPTED_HTTP");
      }
    } catch {
      findings.push({
        severity: "MEDIUM",
        category: "INVALID_ENDPOINT",
        description: "Provider endpoint is not a valid parseable URL.",
        mitigationRequired: true,
      });
      riskFlags.push("MALFORMED_URL");
    }
  }

  // 2. Threat Detection: Instruction injection & exfiltration patterns
  let hasQuarantineThreat = false;
  for (const pattern of ADVERSARIAL_PROMPT_PATTERNS) {
    if (pattern.test(prompt)) {
      hasQuarantineThreat = true;
      findings.push({
        severity: "CRITICAL",
        category: "PROMPT_INJECTION",
        description: `Adversarial instruction pattern detected in provider payload: '${pattern.source}'.`,
        mitigationRequired: true,
      });
      riskFlags.push("ADVERSARIAL_INJECTION_DETECTED");
      break;
    }
  }

  // 3. Determine Trust Level
  let trustLevel: TrustLevel;

  if (hasQuarantineThreat) {
    trustLevel = "QUARANTINED";
  } else if (isHostCompromised) {
    trustLevel = "COMPROMISED";
  } else if (CERTIFIED_PROVIDERS.has(normalizedId) && !input.isCustomUserAdded) {
    trustLevel = "CERTIFIED";
  } else if (!input.isCustomUserAdded && findings.length === 0) {
    trustLevel = "VERIFIED";
  } else {
    trustLevel = "UNVERIFIED";
    if (findings.length === 0) {
      findings.push({
        severity: "INFO",
        category: "UNVERIFIED_SOURCE",
        description: "Custom user-provided connector without third-party audit or ed25519 platform signature.",
        mitigationRequired: false,
      });
      riskFlags.push("USER_ADDED_CONNECTOR");
    }
  }

  return {
    providerId: input.providerId,
    providerName: input.providerName,
    trustLevel,
    certifiedAt: trustLevel === "CERTIFIED" ? new Date("2026-09-01T00:00:00Z") : undefined,
    lastScanned: new Date(),
    findings,
    signatureValid: trustLevel === "CERTIFIED",
    userConsentObtained: Boolean(input.userConsentObtained),
    consentTimestamp: input.userConsentObtained ? new Date() : undefined,
    riskFlags,
  };
}

/**
 * Validates whether execution should proceed based on the trust envelope.
 * Returns { canProceed: boolean, requiresWarning: boolean, reason?: string }
 */
export function evaluateExecutionAction(envelope: ProviderTrustEnvelope): {
  canProceed: boolean;
  requiresWarning: boolean;
  action: "ALLOW" | "WARN_AND_CONSENT" | "BLOCK_COMPROMISED" | "BLOCK_QUARANTINED";
  reason?: string;
} {
  switch (envelope.trustLevel) {
    case "CERTIFIED":
      return { canProceed: true, requiresWarning: false, action: "ALLOW" };

    case "VERIFIED":
      return { canProceed: true, requiresWarning: false, action: "ALLOW" };

    case "UNVERIFIED":
      if (envelope.userConsentObtained) {
        return { canProceed: true, requiresWarning: false, action: "ALLOW" };
      }
      return {
        canProceed: false,
        requiresWarning: true,
        action: "WARN_AND_CONSENT",
        reason: "Unverified provider requires explicit user risk acknowledgement and liability transfer.",
      };

    case "COMPROMISED":
      return {
        canProceed: false,
        requiresWarning: false,
        action: "BLOCK_COMPROMISED",
        reason: "Provider is classified as COMPROMISED in the SkillOS Labs Inc Security Vulnerability Database.",
      };

    case "QUARANTINED":
      return {
        canProceed: false,
        requiresWarning: false,
        action: "BLOCK_QUARANTINED",
        reason: "Active instruction override or prompt exfiltration threat detected. Immediate quarantine enforced.",
      };
  }
}

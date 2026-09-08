import type { SecurityAuditInput, SkillSecurityAudit } from "./types";
import { verifySkillSignature } from "./cryptographic-verifier";
import { analyzeSkillContent } from "./static-analyzer";
import { createIsolationPolicy } from "./runtime-isolator";

/**
 * Runs the end-to-end skill supply chain security audit:
 * cryptographic provenance + AST static analysis + runtime isolation policy.
 */
export function auditSkillSupplyChain(input: SecurityAuditInput): SkillSecurityAudit {
  const { slug, version, tier, content, signature, signerPublicKeyOrSecret, allowedConnectors } = input;

  const signatureResult = verifySkillSignature(content, signature, signerPublicKeyOrSecret);
  const staticResult = analyzeSkillContent(content);
  const isolationPolicy = createIsolationPolicy(tier, allowedConnectors);

  const hasStaticVulnerabilities = !staticResult.passed;
  const hasInvalidSignature = signatureResult.status === "invalid";

  const certifiedSafe = !hasStaticVulnerabilities && !hasInvalidSignature;

  const summaryParts: string[] = [];
  if (certifiedSafe) {
    summaryParts.push("Supply chain audit passed: no vulnerabilities detected.");
  } else {
    if (hasStaticVulnerabilities) {
      summaryParts.push(`Static analysis identified ${staticResult.findings.length} security finding(s) (risk score: ${staticResult.riskScore}).`);
    }
    if (hasInvalidSignature) {
      summaryParts.push(`Cryptographic signature failed: ${signatureResult.error}.`);
    }
  }

  return {
    skillSlug: slug,
    version,
    signature: signatureResult,
    staticAnalysis: staticResult,
    runtimeIsolation: isolationPolicy,
    certifiedSafe,
    auditedAt: new Date().toISOString(),
    summary: summaryParts.join(" "),
  };
}

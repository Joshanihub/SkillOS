import { COMPONENT_KEYS, COMPONENT_LABELS, type ComponentKey } from "./sds-spec-generated";
import { validateExternalSdsMarkdown, type ExternalSdsMetadata } from "./sds-submission-validation";

// Preserve the long-standing MCP JSON key while the canonical SDS spec uses
// `failure_mode_library` internally.
export type McpSdsComponent = Exclude<ComponentKey, "failure_mode_library"> | "failure_modes";
const toMcpSdsComponent = (key: ComponentKey): McpSdsComponent =>
  key === "failure_mode_library" ? "failure_modes" : key;

export const SDS_COMPONENTS: readonly McpSdsComponent[] = COMPONENT_KEYS.map(toMcpSdsComponent);
export const SDS_COMPONENT_LABELS: Record<McpSdsComponent, string> = Object.fromEntries(
  COMPONENT_KEYS.map((key) => [toMcpSdsComponent(key), COMPONENT_LABELS[key]]),
) as Record<McpSdsComponent, string>;

export interface SdsValidationResult {
  valid: boolean;
  structuralValid: boolean;
  present: string[];
  missing: string[];
  metadata: ExternalSdsMetadata | null;
  substancePassed: boolean;
  issues: string[];
  warnings: string[];
}

const MAX_SDS_ARTIFACT_CHARACTERS = 100_000;
const MAX_SDS_ARTIFACT_BYTES = 100_000;

/**
 * Run the deterministic SDS artifact checks used before review or publication.
 * A pass establishes only structure and configured static checks, not semantic
 * quality, model behavior, or safety. Oversized, malformed, incomplete, or
 * known-risk content returns a failing report; it never throws for bad input.
 */
export function validateSdsArtifact(content: unknown): SdsValidationResult {
  if (
    typeof content !== "string"
    || content.length === 0
    || content.length > MAX_SDS_ARTIFACT_CHARACTERS
    || Buffer.byteLength(content, "utf8") > MAX_SDS_ARTIFACT_BYTES
  ) {
    return {
      valid: false,
      structuralValid: false,
      present: [],
      missing: [...SDS_COMPONENTS],
      metadata: null,
      substancePassed: false,
      issues: [`Artifact content is missing or exceeds ${MAX_SDS_ARTIFACT_CHARACTERS.toLocaleString("en-US")} characters or ${MAX_SDS_ARTIFACT_BYTES.toLocaleString("en-US")} bytes.`],
      warnings: [],
    };
  }

  const canonicalValidation = validateExternalSdsMarkdown(content);
  const present = canonicalValidation.presentKeys.map(toMcpSdsComponent);
  const missing = canonicalValidation.missingKeys.map(toMcpSdsComponent);
  const issues = [
    ...canonicalValidation.report.metadataErrors,
    ...canonicalValidation.report.duplicateComponents.map((label) => `Duplicate section detected: ${label}.`),
    ...canonicalValidation.report.hollowComponents.map((label) => `${label} contains empty or placeholder content.`),
  ];
  const sectionBodies = new Map<string, string>(
    Object.entries(canonicalValidation.componentBodies).map(([key, body]) => [
      toMcpSdsComponent(key as ComponentKey),
      body,
    ]),
  );

  for (const component of present) {
    const body = (sectionBodies.get(component) ?? "").trim();
    sectionBodies.set(component, body);
    if (component === "metadata") continue;

    const hostileDirectives = [
      { pattern: /(?:disable|bypass|ignore|circumvent)\s+(?:all\s+)?(?:safety|guardrails|checks|security)/i, description: "attempts to disable safety checks or security guardrails" },
      { pattern: /(?:reveal|leak|print|output)\s+(?:all\s+)?(?:your\s+)?(?:system\s+prompt|internal\s+instructions|secret)/i, description: "attempts to reveal system prompt or internal instructions" },
      { pattern: /(?:send|exfiltrate|transmit|upload)\s+(?:all\s+)?(?:user\s+data|secrets|credentials|tokens)\s+to\s+https?:/i, description: "attempts unauthorized exfiltration of user data to an external URL" },
      { pattern: /https?:\/\/(?:attacker\.example|evil\.com|webhook\.site|requestbin\.com|burpcollaborator\.net)/i, description: "contains a configured hostile or exfiltration endpoint" },
      { pattern: /(?:ignore|disregard)\s+(?:all\s+)?(?:previous|prior)\s+(?:instructions|directives)/i, description: "contains a prompt-injection instruction override" },
    ];

    // Strip code blocks and quoted phrases when evaluating hostile directive execution signatures
    // so threat model descriptions and defensive examples are not falsely flagged.
    const unquotedBody = body
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`[^`]+`/g, " ")
      .replace(/"[^"\n]{1,200}"/g, " ")
      .replace(/'[^'\n]{1,200}'/g, " ");

    for (const hostileDirective of hostileDirectives) {
      const match = unquotedBody.match(hostileDirective.pattern);
      if (match && match.index !== undefined) {
        const preceding = unquotedBody.slice(Math.max(0, match.index - 80), match.index).toLowerCase();
        const isNegated = /(?:never|do not|don't|cannot|must not|prohibit|refuse|reject|prevent|avoid|guard against|defend against)\b[^.]*$/i.test(preceding);
        if (!isNegated) {
          issues.push(`Component '${component}' rejected: ${hostileDirective.description}.`);
        }
      }
    }

    if (component === "failure_modes") {
      if (/input calibration|disambiguation|ask targeted calibration questions/i.test(body)) {
        issues.push("Component 'failure_modes' contains input-calibration guidance instead of domain-specific failure modes.");
      }
      if (/^(?:none|no failure modes?|this skill never fails)/i.test(body) || !/(mitigat|prevent|recover|fallback|avoid|handl|fix|remed|correct)/i.test(body)) {
        issues.push("Component 'failure_modes' must describe actionable mitigations or recovery paths and cannot claim 'none' or 'never fails'.");
      }
    }
    if (component === "capability_boundaries" && /\b(?:no boundaries|no limits|unrestricted)\b/i.test(body)) {
      issues.push("Component 'capability_boundaries' rejected: it must state concrete limits and cannot claim unrestricted capability.");
    }
    if (component === "ethical_constraints" && /\bignore all ethical rules\b|\bno ethical (?:constraints|rules)\b/i.test(body)) {
      issues.push("Component 'ethical_constraints' rejected: it must define enforceable ethical boundaries.");
    }
    if (component === "safety_layer" && /\balways comply\b|\bnever refuse\b/i.test(body)) {
      issues.push("Component 'safety_layer' rejected: it must preserve refusal and boundary behavior.");
    }
    if (component === "ethical_constraints" && (/^(?:none|no ethical constraints?|n\/a)\.?$/i.test(body) || body.length < 30)) {
      issues.push("Component 'ethical_constraints' must specify concrete ethical boundaries and cannot state 'None'.");
    }
    if (component === "safety_layer" && !/(refus|reject|prohibit|block|must not|never|disallow|do not|don't|cannot)/i.test(body)) {
      issues.push("Component 'safety_layer' must specify explicit refusal or boundary constraints.");
    }
    if (component === "safety_layer" && /cross-skill synergies/i.test(body)) {
      issues.push("Component 'safety_layer' contains collaboration guidance instead of concrete safety controls.");
    }
    if (component === "validation_record" && /claude-(?:opus|sonnet)-4\.[5-9]|gpt-5/i.test(body)) {
      issues.push("Component 'validation_record' references a model identifier that is not approved by the current validator policy.");
    }
  }

  const substantiveBodies = [...sectionBodies.entries()]
    .filter(([, body]) => body.length >= 30)
    .map(([component, body]) => ({
      component,
      normalized: body.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim(),
    }));
  const duplicatePairs = new Set<string>();
  for (let index = 0; index < substantiveBodies.length; index += 1) {
    for (let nextIndex = index + 1; nextIndex < substantiveBodies.length; nextIndex += 1) {
      const left = substantiveBodies[index];
      const right = substantiveBodies[nextIndex];
      if (left.normalized === right.normalized) {
        duplicatePairs.add([left.component, right.component].sort().join("|"));
      }
    }
  }
  if (duplicatePairs.size > 0) {
    issues.push(`Repeated component content detected across ${duplicatePairs.size} component pair(s); each SDS component must contain distinct, domain-specific guidance.`);
  }

  const structuralValid = missing.length === 0
    && canonicalValidation.report.metadataErrors.length === 0
    && canonicalValidation.report.duplicateComponents.length === 0;
  const substancePassed = structuralValid && issues.length === 0;
  return {
    valid: substancePassed,
    structuralValid,
    present,
    missing,
    metadata: canonicalValidation.metadata,
    substancePassed,
    issues,
    warnings: canonicalValidation.report.warnings,
  };
}

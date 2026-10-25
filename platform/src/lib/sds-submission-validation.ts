import { parseMarkdownFrontmatter, stringifyMarkdownFrontmatter } from "./markdown-frontmatter";
import {
  BODY_COMPONENT_KEYS,
  COMPONENT_KEYS,
  COMPONENT_LABELS,
  type BodyComponentKey,
  type ComponentKey,
  SDS_COMPONENT_HEADERS,
  WARN_RULES,
} from "./sds-spec-generated";

const MINIMUM_BODY_CHARACTERS = 30;
const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const HOLLOW_CONTENT_PATTERN = /^(?:todo|tbd|n\/a|none|placeholder|lorem ipsum|\.\.\.)(?:\b|\s|:|$)/i;

export interface SdsSubmissionReport {
  valid: boolean;
  componentsVerified: number;
  componentsFound: string[];
  missingComponents: string[];
  duplicateComponents: string[];
  hollowComponents: string[];
  metadataErrors: string[];
  warnings: string[];
}

export interface ExternalSdsMetadata {
  skillName: string;
  displayName: string;
  version: string;
  tier: number;
  domain: string;
}

export interface ExternalSdsValidation {
  report: SdsSubmissionReport;
  metadata: ExternalSdsMetadata | null;
  frontmatter: Record<string, unknown>;
  body: string;
  presentKeys: ComponentKey[];
  missingKeys: ComponentKey[];
  componentBodies: Partial<Record<ComponentKey, string>>;
  error: string | null;
}

export interface StudioSdsValidationInput {
  metadata: string;
  professional_identity: string;
  knowledge_taxonomy: string;
  capability_boundaries: string;
  decision_engine: string;
  constraint_matrix: string;
  failure_modes: string;
  quality_gates: string;
  output_templates: string;
  ethical_constraints: string;
  safety_layer: string;
  collaboration_contract: string;
  validation_record: string;
}

export interface StudioSdsArtifactInput extends StudioSdsValidationInput {
  skillName: string;
  displayName: string;
}

export interface StudioSdsArtifactBuild {
  artifact: string | null;
  metadata: ExternalSdsMetadata | null;
  frontmatter: Record<string, unknown> | null;
  report: SdsSubmissionReport;
}

function containsSubstance(text: string): boolean {
  const normalized = text.trim().replace(/^\s*#+[^\r\n]*\r?\n/, "").trim();
  return normalized.length >= MINIMUM_BODY_CHARACTERS && !HOLLOW_CONTENT_PATTERN.test(normalized);
}

function baseReport(): SdsSubmissionReport {
  return {
    valid: false,
    componentsVerified: 0,
    componentsFound: [],
    missingComponents: [],
    duplicateComponents: [],
    hollowComponents: [],
    metadataErrors: [],
    warnings: [],
  };
}

function checkBodySections(markdownBody: string, report: SdsSubmissionReport): Map<BodyComponentKey, string> {
  const lines = markdownBody.split(/\r?\n/);
  const headings: Array<{ key: BodyComponentKey; lineIndex: number }> = [];

  const isInsideCodeFence = new Array<boolean>(lines.length).fill(false);
  let inFence = false;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].trim().startsWith("```")) {
      inFence = !inFence;
      isInsideCodeFence[i] = true;
    } else {
      isInsideCodeFence[i] = inFence;
    }
  }

  for (const key of BODY_COMPONENT_KEYS) {
    const pattern = SDS_COMPONENT_HEADERS[key];
    const matchingLines = lines.flatMap((line, lineIndex) =>
      !isInsideCodeFence[lineIndex] && pattern.test(line) ? [{ key, lineIndex }] : [],
    );
    if (matchingLines.length === 0) {
      report.missingComponents.push(COMPONENT_LABELS[key]);
    } else {
      headings.push(matchingLines[0]);
      if (matchingLines.length > 1) report.duplicateComponents.push(COMPONENT_LABELS[key]);
    }
  }

  headings.sort((left, right) => left.lineIndex - right.lineIndex);
  const bodies = new Map<BodyComponentKey, string>();
  for (let headingIndex = 0; headingIndex < headings.length; headingIndex += 1) {
    const heading = headings[headingIndex];
    const nextHeading = headings[headingIndex + 1];
    const sectionBody = lines.slice(heading.lineIndex + 1, nextHeading?.lineIndex ?? lines.length).join("\n").trim();
    bodies.set(heading.key, sectionBody);
    if (!containsSubstance(sectionBody)) report.hollowComponents.push(COMPONENT_LABELS[heading.key]);
    else report.componentsFound.push(COMPONENT_LABELS[heading.key]);
  }
  return bodies;
}

function finishReport(
  report: SdsSubmissionReport,
  componentContents: Partial<Record<ComponentKey, string>> = {},
): SdsSubmissionReport {
  report.warnings = WARN_RULES.flatMap((rule) => {
    const content = componentContents[rule.componentKey] ?? "";
    const observedCount = (content.match(new RegExp(rule.pattern, "gim")) ?? []).length;
    return observedCount < rule.count
      ? [`${rule.description} Observed ${observedCount}; recommendation is report-only and does not block submission.`]
      : [];
  });
  report.componentsVerified = report.componentsFound.length;
  report.valid = report.componentsVerified === 13
    && report.missingComponents.length === 0
    && report.duplicateComponents.length === 0
    && report.hollowComponents.length === 0
    && report.metadataErrors.length === 0;
  return report;
}

function checkMetadata(metadata: Record<string, unknown>, report: SdsSubmissionReport): ExternalSdsMetadata | null {
  const errors: string[] = [];
  const skillName = typeof metadata.skill_name === "string" ? metadata.skill_name.trim() : "";
  const displayName = typeof metadata.display_name === "string" ? metadata.display_name.trim() : "";
  const version = typeof metadata.version === "string" || typeof metadata.version === "number"
    ? String(metadata.version).trim()
    : "";
  const rawTier = metadata.tier;
  const tier = typeof rawTier === "number" ? rawTier
    : typeof rawTier === "string" && /^\d+$/.test(rawTier.trim()) ? Number(rawTier.trim())
    : Number.NaN;
  const domain = typeof metadata.domain === "string" ? metadata.domain.trim() : "";

  if (skillName.length < 2 || skillName.length > 63 || !/^[a-z][a-z0-9]*(?:[_-][a-z0-9]+)*$/.test(skillName)) {
    errors.push("skill_name must be a lowercase registry identifier using letters, digits, underscores, or hyphens.");
  }
  if (displayName.length < 2 || displayName.length > 160) errors.push("display_name must contain 2 through 160 characters.");
  if (!SEMVER_PATTERN.test(version)) errors.push("version must be a complete semantic version such as 1.2.3.");
  if (!Number.isInteger(tier) || tier < 0 || tier > 4) errors.push("tier must be an integer from 0 through 4.");
  if (!domain || domain.length > 120) errors.push("domain must contain 1 through 120 characters.");

  report.metadataErrors.push(...errors);
  if (errors.length > 0) return null;
  report.componentsFound.push(COMPONENT_LABELS.metadata);
  return { skillName, displayName, version, tier, domain };
}

function parseStudioMetadataBlock(metadataBlock: string): Record<string, unknown> {
  let normalized = metadataBlock.trim();
  const codeFence = normalized.match(/^```(?:yaml|yml)?\s*\r?\n([\s\S]*?)\r?\n```$/i);
  if (codeFence) normalized = codeFence[1].trim();
  if (!normalized.startsWith("---")) normalized = `---\n${normalized}\n---`;

  const parsed = parseMarkdownFrontmatter(normalized);
  if (!parsed.frontmatterText.trim() || parsed.content.trim().length > 0) {
    throw new TypeError("Metadata must be one YAML mapping, optionally wrapped in frontmatter or a YAML code fence.");
  }
  return parsed.data;
}

/** Compose an exact canonical Markdown artifact from Studio's separately edited fields. */
export function buildStudioSdsArtifact(input: StudioSdsArtifactInput): StudioSdsArtifactBuild {
  let metadataFields: Record<string, unknown>;
  try {
    metadataFields = parseStudioMetadataBlock(input.metadata);
  } catch {
    const report = baseReport();
    report.metadataErrors.push("Component 1 metadata must be valid YAML frontmatter with required SDS fields.");
    report.missingComponents.push(...BODY_COMPONENT_KEYS.map((key) => COMPONENT_LABELS[key]));
    return { artifact: null, metadata: null, frontmatter: null, report: finishReport(report) };
  }

  const metadataReport = baseReport();
  const metadata = checkMetadata(metadataFields, metadataReport);
  if (metadata && metadata.skillName !== input.skillName) {
    metadataReport.metadataErrors.push("skill_name must match the Studio skill name being submitted.");
  }
  if (metadata && metadata.displayName !== input.displayName) {
    metadataReport.metadataErrors.push("display_name must match the Studio display name being submitted.");
  }
  if (!metadata || metadataReport.metadataErrors.length > 0) {
    metadataReport.missingComponents.push(...BODY_COMPONENT_KEYS.map((key) => COMPONENT_LABELS[key]));
    return { artifact: null, metadata, frontmatter: metadataFields, report: finishReport(metadataReport) };
  }

  const studioComponents: Record<BodyComponentKey, string> = {
    identity: input.professional_identity,
    knowledge_taxonomy: input.knowledge_taxonomy,
    capability_boundaries: input.capability_boundaries,
    decision_engine: input.decision_engine,
    constraint_matrix: input.constraint_matrix,
    failure_mode_library: input.failure_modes,
    quality_gates: input.quality_gates,
    output_templates: input.output_templates,
    ethical_constraints: input.ethical_constraints,
    safety_layer: input.safety_layer,
    collaboration_contract: input.collaboration_contract,
    validation_record: input.validation_record,
  };

  const markdownBody = BODY_COMPONENT_KEYS.map((key) => {
    const contentLines = (studioComponents[key] ?? "").trim().split(/\r?\n/);
    if (SDS_COMPONENT_HEADERS[key].test(contentLines[0] ?? "")) contentLines.shift();
    const componentBody = contentLines.join("\n").trim();
    return `## ${COMPONENT_LABELS[key]}\n\n${componentBody}`;
  }).join("\n\n");

  const artifact = stringifyMarkdownFrontmatter(markdownBody, metadataFields);
  const validated = validateExternalSdsMarkdown(artifact);
  return { artifact, metadata, frontmatter: metadataFields, report: validated.report };
}

/** Check component presence, duplicates, non-placeholder substance, and required metadata fields. */
export function validateExternalSdsMarkdown(rawMarkdown: string): ExternalSdsValidation {
  const report = baseReport();
  try {
    const parsed = parseMarkdownFrontmatter(rawMarkdown);
    const markdownBody = parsed.content.trim();
    const metadata = checkMetadata(parsed.data, report);
    const sectionBodies = checkBodySections(markdownBody, report);
    const componentBodies = Object.fromEntries(sectionBodies) as Partial<Record<ComponentKey, string>>;
    if (parsed.frontmatterText.trim()) componentBodies.metadata = parsed.frontmatterText.trim();
    finishReport(report, componentBodies);
    const presentKeys: ComponentKey[] = [
      ...(parsed.frontmatterText.trim() ? ["metadata" as const] : []),
      ...sectionBodies.keys(),
    ];
    return {
      report,
      metadata,
      frontmatter: parsed.data,
      body: markdownBody,
      presentKeys,
      missingKeys: COMPONENT_KEYS.filter((key) => !presentKeys.includes(key)),
      componentBodies,
      error: null,
    };
  } catch {
    report.metadataErrors.push("YAML frontmatter could not be parsed.");
    finishReport(report);
    return {
      report,
      metadata: null,
      frontmatter: {},
      body: rawMarkdown,
      presentKeys: [],
      missingKeys: [...COMPONENT_KEYS],
      componentBodies: {},
      error: "Invalid YAML frontmatter.",
    };
  }
}

/** Check the separate component fields submitted by the guided Studio workflow. */
export function validateStudioSdsComponents(components: StudioSdsValidationInput): SdsSubmissionReport {
  const report = baseReport();
  const componentByKey: Record<ComponentKey, string> = {
    metadata: components.metadata,
    identity: components.professional_identity,
    knowledge_taxonomy: components.knowledge_taxonomy,
    capability_boundaries: components.capability_boundaries,
    decision_engine: components.decision_engine,
    constraint_matrix: components.constraint_matrix,
    failure_mode_library: components.failure_modes,
    quality_gates: components.quality_gates,
    output_templates: components.output_templates,
    ethical_constraints: components.ethical_constraints,
    safety_layer: components.safety_layer,
    collaboration_contract: components.collaboration_contract,
    validation_record: components.validation_record,
  };

  const sectionContents: Partial<Record<ComponentKey, string>> = {};

  for (const [key, content] of Object.entries(componentByKey) as Array<[ComponentKey, string]>) {
    sectionContents[key] = content;
    if (containsSubstance(content)) report.componentsFound.push(COMPONENT_LABELS[key]);
    else report.hollowComponents.push(COMPONENT_LABELS[key]);
  }
  return finishReport(report, sectionContents);
}

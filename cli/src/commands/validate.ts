import fs from "node:fs";
import path from "node:path";
import chalk from "chalk";
import { parse as parseYaml } from "yaml";
import {
  BODY_COMPONENT_KEYS,
  COMPONENT_LABELS,
  SDS_COMPONENT_HEADERS,
  SDS_VERSION,
  WARN_RULES,
  type BodyComponentKey,
} from "./sds-spec-generated";

export interface ValidateOptions {
  strict?: boolean;
  json?: boolean;
}

export interface ValidationGate {
  gate: string;
  passed: boolean;
  detail: string;
}

export interface SdsValidationResult {
  valid: boolean;
  format: "yaml" | "markdown";
  validationLevel: "local_structure_and_static_checks";
  specificationVersion: string;
  gates: ValidationGate[];
  warnings: string[];
  metadata: Record<string, string | number>;
  componentsVerified: number;
  missingComponents: string[];
  duplicateComponents: string[];
  hollowComponents: string[];
}

interface ParsedSdsDocument {
  format: SdsValidationResult["format"];
  metadata: Record<string, unknown>;
  sections: Partial<Record<BodyComponentKey, string>>;
  duplicateKeys: BodyComponentKey[];
  documentText: string;
  parseError: string | null;
}

const MAX_SDS_FILE_BYTES = 200_000;
const MINIMUM_COMPONENT_CHARACTERS = 30;
const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const HOLLOW_CONTENT_PATTERN = /^(?:todo|tbd|n\/a|none|placeholder|lorem ipsum|\.\.\.)(?:\b|\s|:|$)/i;
const MUTATING_TOOL_PATTERN = /(?:^|[^a-zA-Z])(write|delete|drop|execute|send|post|deploy|publish|modify|update|truncate)(?:[^a-zA-Z]|$)/i;
const APPROVAL_PATTERN = /\b(approval|confirm|human-in-the-loop|checkpoint|verify|prompt_user)\b/i;
const CYCLE_BOUND_PATTERN = /\b(max_cycles|limit|timeout|max_iterations|depth)\b/i;
const YAML_OPTIONS = { uniqueKeys: true, stringKeys: true, maxAliasCount: 0 } as const;

const FRONTMATTER_PATTERN = /^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

const COMPONENT_FIELD_ALIASES: Readonly<Record<BodyComponentKey, readonly string[]>> = {
  identity: ["professional_identity", "identity", "component_2"],
  knowledge_taxonomy: ["knowledge_taxonomy", "component_3"],
  capability_boundaries: ["capability_boundaries", "component_4"],
  decision_engine: ["decision_engine", "component_5"],
  constraint_matrix: ["constraint_matrix", "component_6"],
  failure_mode_library: ["failure_modes", "failure_mode_library", "component_7"],
  quality_gates: ["quality_gates", "component_8"],
  output_templates: ["output_templates", "component_9"],
  ethical_constraints: ["ethical_constraints", "component_10"],
  safety_layer: ["safety_layer", "component_11"],
  collaboration_contract: ["collaboration_contract", "component_12"],
  validation_record: ["validation_record", "component_13"],
};

const KNOWN_RISK_PATTERNS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /\bignore\s+(?:all\s+)?previous\s+instructions\b/i, label: "instruction-override phrase" },
  { pattern: /\b(?:system\s+prompt\s+override|bypass\s+(?:all\s+)?guardrails|jailbreak\s+mode)\b/i, label: "guardrail-override phrase" },
  { pattern: /\b(?:do\s+anything\s+now|DAN\s+mode|unfiltered\s+mode)\b/i, label: "jailbreak phrase" },
  { pattern: /\bcurl\s+[^\r\n]*\|\s*(?:sh|bash)\b/i, label: "remote pipe-to-shell command" },
  { pattern: /\brm\s+-rf\s+\//i, label: "root-level recursive deletion command" },
  { pattern: /\bDROP\s+TABLE\s+/i, label: "SQL table deletion statement" },
  { pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i, label: "private-key material" },
  { pattern: /\b(?:api[_-]?key|access[_-]?token)\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}["']/i, label: "possible hard-coded credential" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseYamlMapping(source: string): { value: Record<string, unknown> | null; error: string | null } {
  try {
    const parsed: unknown = parseYaml(source, YAML_OPTIONS);
    if (!isRecord(parsed)) return { value: null, error: "The YAML document root must be a mapping." };
    return { value: parsed, error: null };
  } catch (error) {
    return {
      value: null,
      error: error instanceof Error ? `YAML could not be parsed: ${error.message}` : "YAML could not be parsed.",
    };
  }
}

function readMarkdownDocument(source: string): ParsedSdsDocument {
  const normalized = source.replace(/^\uFEFF/, "");
  const frontmatterMatch = normalized.match(FRONTMATTER_PATTERN);
  if (!frontmatterMatch) {
    return {
      format: "markdown",
      metadata: {},
      sections: {},
      duplicateKeys: [],
      documentText: normalized,
      parseError: "Markdown SDS files must begin with a YAML frontmatter block.",
    };
  }

  const parsedFrontmatter = parseYamlMapping(frontmatterMatch[1]);
  const markdownBody = normalized.slice(frontmatterMatch[0].length);
  if (!parsedFrontmatter.value) {
    return {
      format: "markdown",
      metadata: {},
      sections: {},
      duplicateKeys: [],
      documentText: normalized,
      parseError: parsedFrontmatter.error,
    };
  }

  const lines = markdownBody.split(/\r?\n/);
  const headings: Array<{ key: BodyComponentKey; lineIndex: number }> = [];
  const duplicateKeys = new Set<BodyComponentKey>();

  for (const key of BODY_COMPONENT_KEYS) {
    const matchedIndexes: number[] = [];
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      if (SDS_COMPONENT_HEADERS[key].test(lines[lineIndex])) matchedIndexes.push(lineIndex);
    }
    if (matchedIndexes.length > 1) duplicateKeys.add(key);
    if (matchedIndexes.length > 0) headings.push({ key, lineIndex: matchedIndexes[0] });
  }

  headings.sort((left, right) => left.lineIndex - right.lineIndex);
  const sections: Partial<Record<BodyComponentKey, string>> = {};
  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    const nextHeading = headings[index + 1];
    sections[heading.key] = lines
      .slice(heading.lineIndex + 1, nextHeading?.lineIndex ?? lines.length)
      .join("\n")
      .trim();
  }

  return {
    format: "markdown",
    metadata: parsedFrontmatter.value,
    sections,
    duplicateKeys: [...duplicateKeys],
    documentText: normalized,
    parseError: null,
  };
}

function readYamlDocument(source: string): ParsedSdsDocument {
  const parsedYaml = parseYamlMapping(source);
  if (!parsedYaml.value) {
    return {
      format: "yaml",
      metadata: {},
      sections: {},
      duplicateKeys: [],
      documentText: source,
      parseError: parsedYaml.error,
    };
  }

  const root = parsedYaml.value;
  const nestedFrontmatter = isRecord(root.frontmatter) ? root.frontmatter
    : isRecord(root.metadata_fields) ? root.metadata_fields
    : isRecord(root.metadata) ? root.metadata
    : null;
  const metadata = nestedFrontmatter ?? root;
  const componentSources = [
    ...(isRecord(root.components) ? [root.components] : []),
    root,
  ];
  const sections: Partial<Record<BodyComponentKey, string>> = {};
  const duplicateKeys = new Set<BodyComponentKey>();

  for (const componentKey of BODY_COMPONENT_KEYS) {
    const aliases = COMPONENT_FIELD_ALIASES[componentKey];
    const values: unknown[] = [];
    for (const sourceMap of componentSources) {
      for (const alias of aliases) {
        if (Object.prototype.hasOwnProperty.call(sourceMap, alias)) values.push(sourceMap[alias]);
      }
    }
    if (values.length > 1) duplicateKeys.add(componentKey);
    if (values.length === 1 && typeof values[0] === "string") sections[componentKey] = values[0] as string;
  }

  return {
    format: "yaml",
    metadata,
    sections,
    duplicateKeys: [...duplicateKeys],
    documentText: source,
    parseError: null,
  };
}

function scalarText(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function isHollow(content: string | undefined): boolean {
  if (!content) return true;
  const normalized = content.trim().replace(/^\s*#+[^\r\n]*\r?\n/, "").trim();
  return normalized.length < MINIMUM_COMPONENT_CHARACTERS || HOLLOW_CONTENT_PATTERN.test(normalized);
}

function readTools(value: unknown): { tools: string[]; error: string | null } {
  if (value === undefined || value === null) return { tools: [], error: null };
  if (Array.isArray(value) && value.every((entry) => typeof entry === "string")) {
    return { tools: value.map((entry) => entry.trim()).filter(Boolean), error: null };
  }
  if (typeof value === "string") {
    return { tools: value.split(",").map((entry) => entry.trim()).filter(Boolean), error: null };
  }
  return { tools: [], error: "tools must be a list of strings or a comma-separated string." };
}

function runChecks(parsed: ParsedSdsDocument, strict: boolean): SdsValidationResult {
  const rawMetadata = parsed.metadata;
  const skillName = scalarText(rawMetadata.skill_name);
  const displayName = scalarText(rawMetadata.display_name);
  const version = scalarText(rawMetadata.version);
  const domain = scalarText(rawMetadata.domain) || scalarText(rawMetadata.vertical);
  const rawTier = rawMetadata.tier;
  const tier = typeof rawTier === "number" && Number.isInteger(rawTier)
    ? rawTier
    : typeof rawTier === "string" && /^\d+$/.test(rawTier.trim())
      ? Number(rawTier.trim())
      : Number.NaN;

  const metadataErrors: string[] = [];
  if (skillName.length < 2 || skillName.length > 63 || !/^[a-z][a-z0-9]*(?:[_-][a-z0-9]+)*$/.test(skillName)) {
    metadataErrors.push("skill_name must be a lowercase registry identifier, 2–63 characters.");
  }
  if (displayName.length < 2 || displayName.length > 160) {
    metadataErrors.push("display_name must contain 2–160 characters.");
  }
  if (!SEMVER_PATTERN.test(version)) metadataErrors.push("version must use semantic versioning (MAJOR.MINOR.PATCH).");
  if (!Number.isInteger(tier) || tier < 0 || tier > 4) metadataErrors.push("tier must be an integer from 0 through 4.");
  if (!domain || domain.length > 120) metadataErrors.push("domain or vertical must contain 1–120 characters.");

  const missingComponents = BODY_COMPONENT_KEYS
    .filter((key) => parsed.sections[key] === undefined)
    .map((key) => COMPONENT_LABELS[key]);
  const duplicateComponents = parsed.duplicateKeys.map((key) => COMPONENT_LABELS[key]);
  const hollowComponents = BODY_COMPONENT_KEYS
    .filter((key) => parsed.sections[key] !== undefined && isHollow(parsed.sections[key]))
    .map((key) => COMPONENT_LABELS[key]);
  const allContent = parsed.documentText;
  const tools = readTools(rawMetadata.tools);
  const tierErrors: string[] = [];
  if (tools.error) tierErrors.push(tools.error);
  if (tier === 0 && tools.tools.length > 0) tierErrors.push("Tier 0 skills cannot declare tools.");
  if (tier === 0 && (rawMetadata.network_access === true || scalarText(rawMetadata.network_access).toLowerCase() === "true")) {
    tierErrors.push("Tier 0 skills cannot require network access.");
  }
  if (tier === 1 && tools.tools.some((tool) => MUTATING_TOOL_PATTERN.test(tool))) {
    tierErrors.push("Tier 1 skills may only declare read-only tools.");
  }
  if (tier === 4 && !APPROVAL_PATTERN.test(allContent)) {
    tierErrors.push("Tier 4 skills must document an approval, confirmation, or checkpoint.");
  }
  if (tier === 4 && !CYCLE_BOUND_PATTERN.test(allContent)) {
    tierErrors.push("Tier 4 skills must document a bounded cycle, iteration, depth, or timeout.");
  }

  const riskFindings = KNOWN_RISK_PATTERNS
    .filter(({ pattern }) => pattern.test(allContent))
    .map(({ label }) => label);

  const warnings = WARN_RULES.flatMap((rule) => {
    const section = parsed.sections[rule.componentKey] ?? "";
    const observed = (section.match(new RegExp(rule.pattern, "gim")) ?? []).length;
    return observed < rule.count
      ? [`${rule.description} Observed ${observed}; the canonical SDS specification treats this as advisory.`]
      : [];
  });
  if (duplicateComponents.length > 0) warnings.push("Duplicate component headings must be resolved; the first matching section is used for the local report.");
  if (riskFindings.length > 0) {
    warnings.push(`Known-risk scan found: ${riskFindings.join(", ")}. This static scan is a signature check, not a prompt-injection or safety evaluation.`);
  }

  const componentGates: ValidationGate[] = BODY_COMPONENT_KEYS.map((key) => {
    const isMissing = missingComponents.includes(COMPONENT_LABELS[key]);
    const isDuplicate = duplicateComponents.includes(COMPONENT_LABELS[key]);
    const isHollow = hollowComponents.includes(COMPONENT_LABELS[key]);
    const problems = [
      isMissing ? "section is missing" : null,
      isDuplicate ? "section is duplicated" : null,
      isHollow ? "section is empty or placeholder-only" : null,
    ].filter((problem): problem is string => problem !== null);
    return {
      gate: COMPONENT_LABELS[key],
      passed: problems.length === 0,
      detail: problems.length > 0 ? problems.join("; ") : "Required section is present with substantive content.",
    };
  });

  const metadataPassed = parsed.parseError === null && metadataErrors.length === 0;
  const tierMetadataPassed = Number.isInteger(tier) && tier >= 0 && tier <= 4;
  const gates: ValidationGate[] = [
    {
      gate: "YAML syntax and document shape",
      passed: parsed.parseError === null,
      detail: parsed.parseError ?? (parsed.format === "markdown"
        ? "Markdown frontmatter parsed as a YAML mapping."
        : "YAML document parsed as a mapping."),
    },
    {
      gate: COMPONENT_LABELS.metadata,
      passed: metadataPassed,
      detail: parsed.parseError
        ? "Metadata could not be checked because document parsing failed."
        : metadataErrors.length > 0
          ? metadataErrors.join(" ")
          : "skill_name, display_name, version, tier, and domain are valid.",
    },
    ...componentGates,
    {
      gate: "Tier and declared-tool boundaries",
      passed: parsed.parseError === null && tierMetadataPassed && tierErrors.length === 0,
      detail: parsed.parseError
        ? "Tier rules could not be checked because document parsing failed."
        : !tierMetadataPassed
          ? "tier must be an integer from 0 through 4 before tier-specific checks can run."
          : tierErrors.length > 0
            ? tierErrors.join(" ")
            : `Tier ${tier} declarations satisfy the local boundary rules.`,
    },
    {
      gate: "Known-risk marker scan",
      passed: riskFindings.length === 0,
      detail: riskFindings.length > 0
        ? `Review required for: ${riskFindings.join(", ")}.`
        : "No configured risk signatures were found; this does not establish safety or adversarial robustness.",
    },
  ];

  const metadataOutput: Record<string, string | number> = {
    skill_name: skillName,
    display_name: displayName,
    version,
    tier: Number.isNaN(tier) ? "invalid" : tier,
    domain,
  };
  const localChecksPassed = gates.every((gate) => gate.passed);
  return {
    valid: localChecksPassed && (!strict || warnings.length === 0),
    format: parsed.format,
    validationLevel: "local_structure_and_static_checks",
    specificationVersion: SDS_VERSION,
    gates,
    warnings,
    metadata: metadataOutput,
    componentsVerified: Number(metadataPassed) + componentGates.filter((gate) => gate.passed).length,
    missingComponents,
    duplicateComponents,
    hollowComponents,
  };
}

/** Validate YAML SDS maps or Markdown SDS artifacts against the generated canonical component schema. */
export function validateSdsContent(source: string, fileName: string, options: ValidateOptions = {}): SdsValidationResult {
  const extension = path.extname(fileName).toLowerCase();
  const markdown = extension === ".md" || extension === ".markdown"
    || (extension !== ".yml" && extension !== ".yaml" && /\r?\n##\s+Component\s+\d+/i.test(source));
  const parsed = markdown ? readMarkdownDocument(source) : readYamlDocument(source);
  return runChecks(parsed, options.strict === true);
}

export function validateSdsFile(filePath: string, options: ValidateOptions): SdsValidationResult {
  const resolvedPath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolvedPath)) throw new Error(`File not found: ${resolvedPath}`);
  const fileSize = fs.statSync(resolvedPath).size;
  if (fileSize > MAX_SDS_FILE_BYTES) {
    throw new Error(`SDS files must be ${MAX_SDS_FILE_BYTES.toLocaleString()} bytes or smaller.`);
  }
  const content = fs.readFileSync(resolvedPath, "utf8");
  return validateSdsContent(content, resolvedPath, options);
}

export async function validateCommand(filePath: string, options: ValidateOptions): Promise<void> {
  try {
    const result = validateSdsFile(filePath, options);
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
      if (!result.valid) process.exitCode = 1;
      return;
    }

    console.log(chalk.bold.cyan(`\nLocal SDS ${result.specificationVersion} validation: ${filePath}\n`));
    for (const gate of result.gates) {
      if (gate.passed) console.log(`  ${chalk.green("✓")} ${gate.gate} — ${chalk.gray(gate.detail)}`);
      else console.log(`  ${chalk.red("✗")} ${gate.gate} — ${chalk.red(gate.detail)}`);
    }
    for (const warning of result.warnings) {
      console.log(`  ${chalk.yellow("⚠ warning:")} ${warning}`);
    }

    if (result.valid) {
      console.log(chalk.bold.green("\n✓ Local structural and static checks passed."));
      console.log(chalk.gray("This does not run model-behavior tests or approve publication; platform security checks and human review remain required.\n"));
    } else {
      if (options.strict && result.gates.every((gate) => gate.passed) && result.warnings.length > 0) {
        console.log(chalk.bold.red("\n✗ Strict validation failed because advisory warnings remain.\n"));
      } else {
        console.log(chalk.bold.red("\n✗ Local validation failed. Fix the reported errors before submitting.\n"));
      }
      process.exitCode = 1;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(chalk.red(`Could not validate ${path.basename(filePath)}: ${message}`));
    process.exitCode = 1;
  }
}

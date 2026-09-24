import fs from "node:fs";
import path from "node:path";

export type FactKind = "package_dependency" | "registry_skill_definition_count" | "license_scope_notice";
export type EvidenceState = "KNOWN" | "INCONCLUSIVE";
export type ProposalStatus = "ACTION_REQUIRED" | "REVIEW_REQUIRED";

export interface DocumentationDestination {
  path: string;
  patterns: string[];
  instruction: string;
}

export interface DocumentationFactDefinition {
  id: string;
  kind: FactKind;
  source: string;
  property?: string;
  destinations: DocumentationDestination[];
}

export interface DocumentationImpactMap {
  version: number;
  facts: DocumentationFactDefinition[];
}

export interface ObservedFact {
  id: string;
  source: string;
  value: string;
  state: EvidenceState;
  evidence: string;
}

export interface DocumentationProposal {
  status: ProposalStatus;
  factId: string;
  source: string;
  destination: string;
  line: number;
  observed: string;
  expected: string;
  instruction: string;
}

export interface DocumentationAnalysis {
  facts: ObservedFact[];
  proposals: DocumentationProposal[];
}

/**
 * Reads a JSON impact map and rejects malformed or unsupported entries.
 * Failure mode: an invalid map throws before the analyzer reports misleading documentation status.
 */
export function readImpactMap(mapPath: string): DocumentationImpactMap {
  const parsed: unknown = JSON.parse(fs.readFileSync(mapPath, "utf8"));
  if (!isImpactMap(parsed)) throw new Error(`Invalid documentation impact map: ${mapPath}`);
  return parsed;
}

/**
 * Extracts a version-controlled fact from its declared source of truth.
 * Failure mode: unavailable or unsupported facts are marked INCONCLUSIVE rather than guessed.
 */
export function observeFact(repositoryRoot: string, definition: DocumentationFactDefinition): ObservedFact {
  const sourcePath = resolveRepositoryPath(repositoryRoot, definition.source);
  try {
    switch (definition.kind) {
      case "package_dependency": {
        const packageJson: unknown = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
        const packageVersion = readNestedString(packageJson, definition.property ?? "");
        if (!packageVersion) return inconclusiveFact(definition, "The declared package dependency is absent or not a string.");
        const majorVersion = packageVersion.match(/^(\d+)/)?.[1];
        if (!majorVersion) return inconclusiveFact(definition, "The declared package version has no numeric major version.");
        return {
          id: definition.id,
          source: definition.source,
          value: majorVersion,
          state: "KNOWN",
          evidence: `${definition.property}=${packageVersion}`,
        };
      }
      case "registry_skill_definition_count": {
        const count = countSkillDefinitionFiles(sourcePath);
        return {
          id: definition.id,
          source: definition.source,
          value: String(count),
          state: "KNOWN",
          evidence: `${count} frontmatter-backed skill definitions under ${definition.source}`,
        };
      }
      case "license_scope_notice": {
        const contents = fs.readFileSync(sourcePath, "utf8");
        const scope = contents.match(/^Scope:\s*(?<scope>.+)$/m)?.groups?.scope?.trim();
        if (!scope) return inconclusiveFact(definition, "The root license scope notice has no declared scope.");
        return { id: definition.id, source: definition.source, value: scope, state: "KNOWN", evidence: `Scope: ${scope}` };
      }
    }
  } catch (error) {
    return inconclusiveFact(definition, error instanceof Error ? error.message : "Unable to read source.");
  }
}

/**
 * Produces reviewable stale-document proposals from observed facts and configured destinations.
 * Failure mode: an inconclusive fact creates a review proposal only; the analyzer never fabricates a replacement value.
 */
export function analyzeDocumentation(
  repositoryRoot: string,
  definitions: DocumentationFactDefinition[],
): DocumentationAnalysis {
  const facts = definitions.map((definition) => observeFact(repositoryRoot, definition));
  const proposals: DocumentationProposal[] = [];

  for (const definition of definitions) {
    const fact = facts.find((candidate) => candidate.id === definition.id);
    if (!fact) continue;
    for (const destination of definition.destinations) {
      const destinationPath = resolveRepositoryPath(repositoryRoot, destination.path);
      let destinationContents: string;
      try {
        destinationContents = fs.readFileSync(destinationPath, "utf8");
      } catch {
        proposals.push({
          status: "REVIEW_REQUIRED",
          factId: definition.id,
          source: definition.source,
          destination: destination.path,
          line: 0,
          observed: "destination unavailable",
          expected: fact.state === "KNOWN" ? fact.value : "no inferred value",
          instruction: `${destination.instruction} Destination file is unavailable.`,
        });
        continue;
      }

      for (const pattern of destination.patterns) {
        const expression = new RegExp(pattern, "g");
        for (const match of destinationContents.matchAll(expression)) {
          const observed = match.groups?.version ?? match.groups?.count ?? match.groups?.license ?? match[0];
          if (fact.state === "KNOWN" && normalizeValue(observed) === normalizeValue(fact.value)) continue;
          proposals.push({
            status: fact.state === "KNOWN" ? "ACTION_REQUIRED" : "REVIEW_REQUIRED",
            factId: definition.id,
            source: definition.source,
            destination: destination.path,
            line: offsetToLine(destinationContents, match.index ?? 0),
            observed,
            expected: fact.state === "KNOWN" ? fact.value : "no inferred value",
            instruction: fact.state === "KNOWN"
              ? destination.instruction
              : `${destination.instruction} Source evidence is inconclusive: ${fact.evidence}`,
          });
        }
      }
    }
  }

  return { facts, proposals };
}

/**
 * Limits generated report paths to the repository so a CLI caller cannot overwrite arbitrary user files.
 * Failure mode: a path outside the repository throws rather than creating a report elsewhere.
 */
export function resolveRepositoryPath(repositoryRoot: string, relativePath: string): string {
  const resolvedRoot = path.resolve(repositoryRoot);
  const resolvedPath = path.resolve(resolvedRoot, relativePath);
  if (resolvedPath !== resolvedRoot && !resolvedPath.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error(`Path must remain inside the repository: ${relativePath}`);
  }
  return resolvedPath;
}

function isImpactMap(value: unknown): value is DocumentationImpactMap {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.facts)) return false;
  return value.facts.every((fact) => isRecord(fact)
    && typeof fact.id === "string"
    && typeof fact.source === "string"
    && isFactKind(fact.kind)
    && (fact.property === undefined || typeof fact.property === "string")
    && Array.isArray(fact.destinations)
    && fact.destinations.every((destination) => isRecord(destination)
      && typeof destination.path === "string"
      && typeof destination.instruction === "string"
      && Array.isArray(destination.patterns)
      && destination.patterns.every((pattern) => typeof pattern === "string")));
}

function isFactKind(value: unknown): value is FactKind {
  return value === "package_dependency" || value === "registry_skill_definition_count" || value === "license_scope_notice";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readNestedString(value: unknown, propertyPath: string): string | null {
  let current: unknown = value;
  for (const key of propertyPath.split(".")) {
    if (!isRecord(current) || !Object.hasOwn(current, key)) return null;
    current = current[key];
  }
  return typeof current === "string" ? current : null;
}

function countSkillDefinitionFiles(directoryPath: string): number {
  let count = 0;
  for (const entry of fs.readdirSync(directoryPath, { withFileTypes: true })) {
    const entryPath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) count += countSkillDefinitionFiles(entryPath);
    else if (entry.isFile() && entry.name.endsWith(".md") && isSkillDefinition(entryPath)) count += 1;
  }
  return count;
}

function isSkillDefinition(filePath: string): boolean {
  const firstBlock = fs.readFileSync(filePath, "utf8").slice(0, 8_192);
  return /^---\r?\n[\s\S]*?^skill_name\s*:/m.test(firstBlock);
}

function inconclusiveFact(definition: DocumentationFactDefinition, evidence: string): ObservedFact {
  return { id: definition.id, source: definition.source, value: "", state: "INCONCLUSIVE", evidence };
}

function normalizeValue(value: string): string {
  return value.trim().replaceAll("%20", " ").toLowerCase();
}

function offsetToLine(contents: string, offset: number): number {
  return contents.slice(0, offset).split(/\r?\n/).length;
}

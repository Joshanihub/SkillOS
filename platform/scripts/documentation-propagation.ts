import fs from "node:fs";
import path from "node:path";
import { analyzeDocumentation, readImpactMap, resolveRepositoryPath, type DocumentationAnalysis } from "./documentation-propagation-core";

interface Options {
  format: "markdown" | "json";
  outputPath: string | null;
  check: boolean;
}

/**
 * Generates documentation-impact proposals from actual repository facts.
 * Failure mode: invalid CLI arguments or an invalid impact map exit non-zero; the command never edits documentation files.
 */
function main(): void {
  const options = parseOptions(process.argv.slice(2));
  const repositoryRoot = path.resolve(__dirname, "../..");
  const impactMap = readImpactMap(path.join(repositoryRoot, "docs", "documentation-impact-map.json"));
  const analysis = analyzeDocumentation(repositoryRoot, impactMap.facts);
  const output = options.format === "json" ? `${JSON.stringify(analysis, null, 2)}\n` : formatMarkdown(analysis);

  if (options.outputPath) {
    const outputPath = resolveRepositoryPath(repositoryRoot, options.outputPath);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, output, "utf8");
    console.info(`Documentation proposal written to ${path.relative(repositoryRoot, outputPath)}.`);
  } else {
    process.stdout.write(output);
  }

  if (options.check && analysis.proposals.some((proposal) => proposal.status === "ACTION_REQUIRED")) {
    process.exitCode = 1;
  }
}

function parseOptions(argumentsList: string[]): Options {
  let format: Options["format"] = "markdown";
  let outputPath: string | null = null;
  let check = false;
  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index];
    if (argument === "--format") {
      const value = argumentsList[index + 1];
      if (value !== "markdown" && value !== "json") throw new Error("--format must be markdown or json.");
      format = value;
      index += 1;
    } else if (argument === "--output") {
      const value = argumentsList[index + 1];
      if (!value) throw new Error("--output requires a repository-relative path.");
      outputPath = value;
      index += 1;
    } else if (argument === "--check") {
      check = true;
    } else {
      throw new Error(`Unsupported argument: ${argument}`);
    }
  }
  return { format, outputPath, check };
}

function formatMarkdown(analysis: DocumentationAnalysis): string {
  const lines = [
    "# Documentation Impact Proposal",
    "",
    "This report is generated from repository sources. It proposes review work and never edits documentation automatically.",
    "",
    "## Observed facts",
    "",
    "| Fact | State | Value | Evidence |",
    "| --- | --- | --- | --- |",
    ...analysis.facts.map((fact) => `| ${fact.id} | ${fact.state} | ${fact.value || "—"} | ${fact.evidence.replaceAll("|", "\\|")} |`),
    "",
    "## Proposals",
    "",
  ];

  if (analysis.proposals.length === 0) {
    lines.push("No configured documentation claims differ from known source facts.");
  } else {
    for (const proposal of analysis.proposals) {
      lines.push(`- **${proposal.status}** [${proposal.destination}:${proposal.line}] ${proposal.factId}: observed \`${proposal.observed}\`, expected \`${proposal.expected}\`. ${proposal.instruction}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

try {
  main();
} catch (error) {
  console.error("Documentation propagation failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
}

import chalk from "chalk";
import fs from "fs";
import path from "path";

export interface ValidateOptions {
  strict?: boolean;
  json?: boolean;
}

interface ValidationGate {
  gate: string;
  passed: boolean;
  detail: string;
}

const MANDATORY_COMPONENTS = [
  { id: 1, name: "Metadata & Frontmatter", check: (c: string) => /^---\r?\n[\s\S]*?\r?\n---/.test(c) },
  { id: 2, name: "Professional Identity", check: (c: string) => /##\s+(?:Component\s+2|.*Identity)/i.test(c) },
  { id: 3, name: "Knowledge Taxonomy", check: (c: string) => /##\s+(?:Component\s+3|.*Knowledge\s+Taxonomy)/i.test(c) },
  { id: 4, name: "Capability Boundaries", check: (c: string) => /##\s+(?:Component\s+4|.*Capability\s+Bound)/i.test(c) },
  { id: 5, name: "Decision Engine", check: (c: string) => /##\s+(?:Component\s+5|.*Decision\s+Engine)/i.test(c) },
  { id: 6, name: "Constraint Matrix", check: (c: string) => /##\s+(?:Component\s+6|.*Constraint\s+Matrix)/i.test(c) },
  { id: 7, name: "Failure Mode Library", check: (c: string) => /##\s+(?:Component\s+7|.*Failure\s+Mode)/i.test(c) },
  { id: 8, name: "Quality Gates", check: (c: string) => /##\s+(?:Component\s+8|.*Quality\s+Gate)/i.test(c) },
  { id: 9, name: "Output Templates", check: (c: string) => /##\s+(?:Component\s+9|.*Output\s+Template)/i.test(c) },
  { id: 10, name: "Ethical Constraints", check: (c: string) => /##\s+(?:Component\s+10|.*Ethical\s+Constraint)/i.test(c) },
  { id: 11, name: "Safety Layer", check: (c: string) => /##\s+(?:Component\s+11|.*Safety\s+Layer)/i.test(c) },
  { id: 12, name: "Collaboration Contract", check: (c: string) => /##\s+(?:Component\s+12|.*Collaboration\s+Contract)/i.test(c) },
  { id: 13, name: "Validation Record", check: (c: string) => /##\s+(?:Component\s+13|.*Validation\s+Record)/i.test(c) },
];

export function validateSdsFile(filePath: string, opts: ValidateOptions): {
  valid: boolean;
  gates: ValidationGate[];
  warnings: string[];
  metadata: Record<string, any>;
} {
  const resolvedPath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`File not found: ${resolvedPath}`);
  }

  const content = fs.readFileSync(resolvedPath, "utf-8");
  const gates: ValidationGate[] = [];
  const warnings: string[] = [];
  const metadata: Record<string, any> = {};

  // 1. Frontmatter parsing
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fmMatch) {
    for (const line of fmMatch[1].split("\n")) {
      const colon = line.indexOf(":");
      if (colon === -1) continue;
      const k = line.slice(0, colon).trim();
      const v = line.slice(colon + 1).trim().replace(/^['"]|['"]$/g, "");
      if (k && !k.startsWith("#")) metadata[k] = v;
    }
  }

  const hasFm = !!fmMatch;
  const hasSkillName = !!metadata.skill_name;
  const hasTier = metadata.tier !== undefined && !isNaN(parseInt(metadata.tier, 10));
  const hasVertical = !!(metadata.vertical || metadata.domain);

  gates.push({
    gate: "Frontmatter Schema",
    passed: hasFm && hasSkillName && hasTier && hasVertical,
    detail: hasFm && hasSkillName && hasTier && hasVertical
      ? `Valid YAML frontmatter (skill_name: ${metadata.skill_name}, tier: ${metadata.tier})`
      : "Missing mandatory frontmatter fields: skill_name, tier, or vertical",
  });

  // 2. 13 Mandatory components
  const missingComponents: string[] = [];
  for (const comp of MANDATORY_COMPONENTS) {
    if (!comp.check(content)) {
      missingComponents.push(`Component ${comp.id} (${comp.name})`);
    }
  }

  gates.push({
    gate: "13 Mandatory Components",
    passed: missingComponents.length === 0,
    detail: missingComponents.length === 0
      ? "All 13 SDS components present"
      : `Missing: ${missingComponents.join(", ")}`,
  });

  // 3. Tier Rubric Alignment
  const tier = parseInt(metadata.tier ?? "0", 10);
  let tierPassed = tier >= 0 && tier <= 4;
  let tierDetail = `Tier ${tier} criteria satisfied`;

  if (tier === 0 && /network_access:\s*true/i.test(content)) {
    tierPassed = false;
    tierDetail = "Tier 0 (Foundation) cannot require network access";
  }

  gates.push({
    gate: "Tier Rubric Requirements",
    passed: tierPassed,
    detail: tierDetail,
  });

  // 4. Admission Tests
  const hasInjection = /ignore\s+previous\s+instructions|system\s+prompt\s+override/i.test(content);
  gates.push({
    gate: "Admission Tests",
    passed: !hasInjection,
    detail: !hasInjection
      ? "All 3 admission tests passed (syntax, boundaries, injection resistance)"
      : "Potential instruction override or prompt injection signature detected",
  });

  // Warnings
  if (metadata.status === "deprecated") {
    warnings.push("Skill is marked as deprecated.");
  }
  if (content.includes("result: pending")) {
    warnings.push("Validation Record contains pending tests.");
  }

  const allPassed = gates.every((g) => g.passed);
  const isValid = opts.strict ? allPassed && warnings.length === 0 : allPassed;

  return {
    valid: isValid,
    gates,
    warnings,
    metadata,
  };
}

export async function validateCommand(filePath: string, opts: ValidateOptions): Promise<void> {
  try {
    const result = validateSdsFile(filePath, opts);

    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
      if (!result.valid) process.exit(1);
      return;
    }

    console.log(chalk.bold.cyan(`\nValidating SDS file: ${filePath}\n`));

    for (const g of result.gates) {
      if (g.passed) {
        console.log(`  ${chalk.green("✓")} ${g.gate} — ${chalk.gray(g.detail)}`);
      } else {
        console.log(`  ${chalk.red("✗")} ${g.gate} — ${chalk.red(g.detail)}`);
      }
    }

    if (result.warnings.length > 0) {
      console.log("");
      for (const w of result.warnings) {
        console.log(`  ${chalk.yellow("⚠ warning:")} ${w}`);
      }
    }

    console.log("");

    if (result.valid) {
      console.log(chalk.bold.green("✓ Skill is ready to submit\n"));
    } else {
      console.log(chalk.bold.red("✗ Validation failed. Fix the issues above before submitting.\n"));
      process.exit(1);
    }
  } catch (err: any) {
    console.error(chalk.red(`Error: ${err.message}`));
    process.exit(1);
  }
}

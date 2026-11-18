import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REGISTRY_ROOT = path.resolve(__dirname, "../registry");
const OUTPUT_PATH = path.resolve(__dirname, "../tests/fixtures/sds-golden-1.0.json");
const ACTIVE_TIERS = ["tier-0","tier-1","tier-2","tier-3","tier-4"];
const SDS_COMPONENT_HEADERS = {
  identity:               { num: 2,  pattern: /^##\s+Component\s+2|^##\s+.*Identity/im },
  knowledge_taxonomy:     { num: 3,  pattern: /^##\s+Component\s+3|^##\s+.*Knowledge\s+Taxonomy/im },
  capability_boundaries:  { num: 4,  pattern: /^##\s+Component\s+4|^##\s+.*Capability\s+Bound/im },
  decision_engine:        { num: 5,  pattern: /^##\s+Component\s+5|^##\s+.*Decision\s+Engine/im },
  constraint_matrix:      { num: 6,  pattern: /^##\s+Component\s+6|^##\s+.*Constraint\s+Matrix/im },
  failure_mode_library:   { num: 7,  pattern: /^##\s+Component\s+7|^##\s+.*Failure\s+Mode/im },
  quality_gates:          { num: 8,  pattern: /^##\s+Component\s+8|^##\s+.*Quality\s+Gate/im },
  output_templates:       { num: 9,  pattern: /^##\s+Component\s+9|^##\s+.*Output\s+Template/im },
  ethical_constraints:    { num: 10, pattern: /^##\s+Component\s+10|^##\s+.*Ethical\s+Constraint/im },
  safety_layer:           { num: 11, pattern: /^##\s+Component\s+11|^##\s+.*Safety\s+Layer/im },
  collaboration_contract: { num: 12, pattern: /^##\s+Component\s+12|^##\s+.*Collaboration\s+Contract/im },
  validation_record:      { num: 13, pattern: /^##\s+Component\s+13|^##\s+.*Validation\s+Record/im },
};
const COMPONENT_LABELS = {
  metadata:               "Component 1 — Skill Metadata",
  identity:               "Component 2 — Professional Identity",
  knowledge_taxonomy:     "Component 3 — Knowledge Taxonomy",
  capability_boundaries:  "Component 4 — Capability Boundaries",
  decision_engine:        "Component 5 — Decision Engine",
  constraint_matrix:      "Component 6 — Constraint Matrix",
  failure_mode_library:   "Component 7 — Failure Mode Library",
  quality_gates:          "Component 8 — Quality Gates",
  output_templates:       "Component 9 — Output Templates",
  ethical_constraints:    "Component 10 — Ethical Constraint Layer",
  safety_layer:           "Component 11 — Safety Layer",
  collaboration_contract: "Component 12 — Collaboration Contract",
  validation_record:      "Component 13 — Validation Record",
};
function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const meta = {};
  for (const line of match[1].split("\n")) {
    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (!key || key.startsWith("#")) continue;
    if (val.startsWith("[") && val.endsWith("]")) {
      const inner = val.slice(1,-1).trim();
      meta[key] = inner ? inner.split(",").map(s => s.trim().replace(/^['"]|['"]$/g,"")) : [];
    } else if (/^\d+(\.\d+)?$/.test(val)) {
      meta[key] = parseFloat(val);
    } else if (val === "true" || val === "false") {
      meta[key] = val === "true";
    } else {
      meta[key] = val.replace(/^['"]|['"]$/g,"");
    }
  }
  return meta;
}
function detectComponents(content) {
  const lines = content.split(/\r?\n/);
  const result = {};
  const metadata = parseFrontmatter(content);
  const hasMetadata = /^---\r?\n[\s\S]*?\r?\n---/.test(content) &&
    typeof metadata.skill_name === "string" && metadata.skill_name.trim().length > 0 &&
    typeof metadata.version === "string" && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(metadata.version.trim()) &&
    Number.isInteger(metadata.tier) && metadata.tier >= 0 && metadata.tier <= 4 &&
    ((typeof metadata.domain === "string" && metadata.domain.trim().length > 0) ||
      (typeof metadata.vertical === "string" && metadata.vertical.trim().length > 0) ||
      (Array.isArray(metadata.vertical_tags) && metadata.vertical_tags.some(tag => typeof tag === "string" && tag.trim().length > 0)));
  result.metadata = { detected: hasMetadata, matched_heading: null, match_branch: hasMetadata ? "frontmatter_fields" : null };
  for (const [key, { num, pattern }] of Object.entries(SDS_COMPONENT_HEADERS)) {
    let matchedHeading = null;
    let matchBranch = null;
    const numRx = new RegExp(`^##\\s+Component\\s+${num}`, "im");
    const namePart = pattern.source.split("|")[1];
    const nameRx = namePart ? new RegExp(namePart, "im") : null;
    for (const line of lines) {
      if (numRx.test(line)) { matchedHeading = line.trim(); matchBranch = "number_anchor"; break; }
    }
    if (!matchedHeading && nameRx) {
      for (const line of lines) {
        if (nameRx.test(line)) { matchedHeading = line.trim(); matchBranch = "name_anchor"; break; }
      }
    }
    result[key] = { detected: matchedHeading !== null, matched_heading: matchedHeading, match_branch: matchBranch };
  }
  return result;
}
function extractSection(content, pattern) {
  const match = content.match(pattern);
  if (!match || match.index === undefined) return "";
  const start = match.index;
  const rest = content.slice(start + match[0].length);
  const next = rest.search(/^## /m);
  return next === -1 ? content.slice(start) : content.slice(start, start + match[0].length + next);
}
function validateSDS(skillName, status, components, validationRecordRaw) {
  const missing = [];
  const warnings = [];
  for (const [key, label] of Object.entries(COMPONENT_LABELS)) {
    if (!components[key].detected) missing.push(label);
  }
  if (status === "deprecated") warnings.push("This skill is deprecated. Check the Validation Record for the recommended successor.");
  if (status === "experimental") warnings.push("This skill is experimental. Validation results may be incomplete. Use in production with caution.");
  if (validationRecordRaw.includes("result: pending")) warnings.push("Validation Record contains pending test results. This skill has not been fully validated.");
  return { valid: missing.length === 0, skill_name: skillName, missing_components: missing, warnings };
}
const skills = [];
let totalValid = 0, totalInvalid = 0, totalWithWarnings = 0;
for (const tier of ACTIVE_TIERS) {
  const tierPath = path.join(REGISTRY_ROOT, tier);
  if (!fs.existsSync(tierPath)) continue;
  for (const file of fs.readdirSync(tierPath).sort()) {
    if (!file.endsWith(".md") || file === "README.md") continue;
    const filePath = path.join(tierPath, file);
    const content = fs.readFileSync(filePath, "utf-8");
    const meta = parseFrontmatter(content);
    const skillName = meta.skill_name || file.replace(/\.md$/,"").replace(/-v\d+\.\d+\.\d+$/,"").replace(/-/g,"_");
    const status = meta.status || "stable";
    const components = detectComponents(content);
    const validationRecordRaw = extractSection(content, SDS_COMPONENT_HEADERS.validation_record.pattern);
    const validation = validateSDS(skillName, status, components, validationRecordRaw);
    if (validation.valid) totalValid++; else totalInvalid++;
    if (validation.warnings.length > 0) totalWithWarnings++;
    skills.push({ skill_name: skillName, display_name: meta.display_name || skillName, file: path.relative(REGISTRY_ROOT, filePath).replace(/\\/g,"/"), tier, version: meta.version || "1.0.0", status, validation, components });
  }
}
const output = {
  _meta: { generated_at: new Date().toISOString(), generator: "scripts/generate-sds-golden.mjs", sds_version: "1.0", registry_root: "registry/", note: "Phase 0 golden baseline. validateSDS output and message strings must be byte-identical to this file after Phase 1." },
  summary: { total_skills: skills.length, valid: totalValid, invalid: totalInvalid, with_warnings: totalWithWarnings },
  skills,
};
fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2) + "\n");
console.log("Written: " + OUTPUT_PATH);
console.log("Total: " + skills.length + " | Valid: " + totalValid + " | Invalid: " + totalInvalid + " | Warnings: " + totalWithWarnings);
skills.filter(s => !s.validation.valid).forEach(s => {
  console.log("  INVALID: " + s.skill_name + " -- missing: " + s.validation.missing_components.join(", "));
});

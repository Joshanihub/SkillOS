import fs from "node:fs";

const CANONICAL_MARKERS = {
  6: { name: "Constraint Matrix",        signals: ["prohibit","must not","forbidden","never","cannot","limit","restrict","constraint","boundary","ethical"] },
  7: { name: "Failure Mode Library",     signals: ["failure","error","wrong","remedy","recov","mistak","mitigation","fallback","fail","degrades"] },
  8: { name: "Quality Gates",            signals: ["checklist","verif","gate","quality","criteria","check","standard","review","metric","assess"] },
  9: { name: "Output Templates",         signals: ["template","format","structure","example","output","schema","respond","deliver","present","sample"] },
  10:{ name: "Ethical Constraint Layer", signals: ["ethic","bias","fair","discriminat","harm","privacy","transparent","accountab","equity","inclusive"] },
  11:{ name: "Safety Layer",             signals: ["safe","audit","escalat","human","guardrail","override","sensitive","block","flag","limit"] },
  12:{ name: "Collaboration Contract",   signals: ["handoff","upstream","downstream","input","output","integrat","predecessor","successor","chain","predecessor"] },
  13:{ name: "Validation Record",        signals: ["test","scenario","verif","result","pass","evaluat","benchmark","confirm","scenario","criteria"] },
};

const DRIFTED_SKILLS = [
  { file: "C:/Dev/SkillOS/registry/tier-0/alignment-guardian-v1.0.0.md",         name: "alignment_guardian" },
  { file: "C:/Dev/SkillOS/registry/tier-0/codebase-audit-before-build-v1.0.0.md",name: "codebase_audit_before_build" },
  { file: "C:/Dev/SkillOS/registry/tier-1/education-specialist-v1.0.0.md",        name: "education_specialist" },
  { file: "C:/Dev/SkillOS/registry/tier-1/energy-specialist-v1.0.0.md",           name: "energy_specialist" },
  { file: "C:/Dev/SkillOS/registry/tier-1/finance-specialist-v1.0.0.md",          name: "finance_specialist" },
  { file: "C:/Dev/SkillOS/registry/tier-1/government-specialist-v1.0.0.md",       name: "government_specialist" },
  { file: "C:/Dev/SkillOS/registry/tier-1/hospitality-specialist-v1.0.0.md",      name: "hospitality_specialist" },
  { file: "C:/Dev/SkillOS/registry/tier-1/logistics-specialist-v1.0.0.md",        name: "logistics_specialist" },
  { file: "C:/Dev/SkillOS/registry/tier-1/manufacturing-specialist-v1.0.0.md",    name: "manufacturing_specialist" },
  { file: "C:/Dev/SkillOS/registry/tier-1/media-specialist-v1.0.0.md",            name: "media_specialist" },
  { file: "C:/Dev/SkillOS/registry/tier-1/real-estate-specialist-v1.0.0.md",      name: "real_estate_specialist" },
  { file: "C:/Dev/SkillOS/registry/tier-1/retail-specialist-v1.0.0.md",           name: "retail_specialist" },
  { file: "C:/Dev/SkillOS/registry/tier-1/tourism-specialist-v1.0.0.md",          name: "tourism_specialist" },
];

function extractSection(content, compNum) {
  const pattern = `## Component ${compNum}`;
  const lines = content.split(/\r?\n/);
  let start = -1;
  let headingLine = null;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith(pattern)) { start = i; headingLine = lines[i]; break; }
  }
  if (start === -1) return { heading: null, body: "" };
  let body = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^## Component \d/.test(lines[i])) break;
    body.push(lines[i]);
  }
  return { heading: headingLine, body: body.join("\n").trim() };
}

function hasSignals(body, signals) {
  const lower = body.toLowerCase();
  return [...new Set(signals.filter(s => lower.includes(s)))];
}

const auditResults = [];
for (const { file, name } of DRIFTED_SKILLS) {
  const content = fs.readFileSync(file, "utf-8");
  const skillResult = { skill: name, components: {} };
  for (const [numStr, def] of Object.entries(CANONICAL_MARKERS)) {
    const num = parseInt(numStr);
    const { heading, body } = extractSection(content, num);
    const matched = hasSignals(body, def.signals);
    const satisfies = matched.length >= 2;
    skillResult.components["C" + num] = {
      heading: heading || "(not found)",
      satisfies_canonical: satisfies,
      signals_found: matched,
      verdict: satisfies ? "PASS" : "SEMANTIC_MISMATCH",
      content_sample: body.slice(0, 250).replace(/\n+/g, " ")
    };
  }
  auditResults.push(skillResult);
}

for (const r of auditResults) {
  const mismatches = Object.entries(r.components).filter(([,v]) => !v.satisfies_canonical);
  console.log("\n=== " + r.skill + " [" + (mismatches.length === 0 ? "ALL_PASS" : mismatches.length + "_MISMATCHES") + "] ===");
  for (const [comp, v] of Object.entries(r.components)) {
    const icon = v.satisfies_canonical ? "+" : "X";
    console.log("  " + icon + " " + comp + " heading=[" + v.heading + "]");
    console.log("    signals=[" + v.signals_found.join(",") + "]");
    if (!v.satisfies_canonical) console.log("    sample: " + v.content_sample.slice(0,180));
  }
}

fs.mkdirSync("docs/phase0-evidence", { recursive: true });
fs.writeFileSync("docs/phase0-evidence/drift-content-audit.json", JSON.stringify(auditResults, null, 2) + "\n");
console.log("\nSaved: docs/phase0-evidence/drift-content-audit.json");
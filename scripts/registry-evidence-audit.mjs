import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const registryDir = path.join(rootDir, 'registry');

console.log('=== REGISTRY EVIDENCE AUDIT ===');
console.log('Timestamp: ' + new Date().toISOString() + '\n');

// 1. Audit codebase-audit-before-build-v1.0.0.md
const auditSkillPath = path.join(registryDir, 'tier-0', 'codebase-audit-before-build-v1.0.0.md');
if (fs.existsSync(auditSkillPath)) {
  const content = fs.readFileSync(auditSkillPath, 'utf8');
  console.log('--- 1. codebase-audit-before-build-v1.0.0.md Search ---');
  console.log(`Path: ${auditSkillPath}`);
  
  const ghostMatch = content.includes('Ghost Verification');
  const fm01Match = content.includes('FM-01');
  const appliedMatch = content.includes('45 applied');

  console.log(`- "Ghost Verification" present: ${ghostMatch}`);
  console.log(`- "FM-01" present: ${fm01Match}`);
  console.log(`- "45 applied" present: ${appliedMatch}`);

  // Check Component 7
  const comp7Match = content.match(/## Component 7: Known Failure Modes[\s\S]*?(?=## Component 8|$)/i);
  console.log('\nComponent 7 excerpt:');
  if (comp7Match) {
    console.log(comp7Match[0].slice(0, 400).trim() + '\n...');
  } else {
    console.log('(Component 7 not found)');
  }

  // Check Component 13
  const comp13Match = content.match(/## Component 13: Validation Record[\s\S]*?(?=## Component 14|$)/i);
  console.log('\nComponent 13 excerpt:');
  if (comp13Match) {
    console.log(comp13Match[0].slice(0, 400).trim() + '\n...');
  } else {
    console.log('(Component 13 not found)');
  }
} else {
  console.error(`ERROR: File not found at ${auditSkillPath}`);
}

// 2. Audit all 54 skills
console.log('\n--- 2. All 54 Skills Component 13 & validated_by Audit ---');

const tiers = ['tier-0', 'tier-1', 'tier-2', 'tier-3', 'tier-4'];
const skillFiles = [];

for (const tier of tiers) {
  const dir = path.join(registryDir, tier);
  if (!fs.existsSync(dir)) continue;
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.md') && !f.includes('archive'));
  for (const f of files) {
    skillFiles.push({ tier, file: f, fullPath: path.join(dir, f) });
  }
}

console.log(`Found ${skillFiles.length} active skill markdown files.`);

const validatedByCounts = new Map();
let unverifiedInComp13Count = 0;
let missingValidatedByOrModelCount = 0;

const auditRows = [];

for (const sf of skillFiles) {
  const text = fs.readFileSync(sf.fullPath, 'utf8');
  
  // Extract Component 13
  const comp13Match = text.match(/## Component 13: Validation Record[\s\S]*?(?=## Component 14|$)/i);
  const comp13Text = comp13Match ? comp13Match[0] : '';

  const hasUnverified = comp13Text.toUpperCase().includes('UNVERIFIED');
  if (hasUnverified) {
    unverifiedInComp13Count++;
  }

  // Extract validated_by
  const valByMatch = comp13Text.match(/validated_by:\s*(.+)$/im) || text.match(/validated_by:\s*(.+)$/im);
  let valBy = valByMatch ? valByMatch[1].trim().replace(/^["'](.*)["']$/, '$1') : null;

  // Extract model_tested_on / model_used / model
  const modelMatch = comp13Text.match(/model(?:_tested_on|_tested|_used)?:\s*(.+)$/im) || text.match(/model(?:_tested_on|_tested|_used)?:\s*(.+)$/im);
  let modelVal = modelMatch ? modelMatch[1].trim().replace(/^["'](.*)["']$/, '$1') : null;

  if (!valBy) valBy = '(none)';
  validatedByCounts.set(valBy, (validatedByCounts.get(valBy) || 0) + 1);

  if (valBy === '(none)' || !modelVal) {
    missingValidatedByOrModelCount++;
  }

  auditRows.push({
    file: sf.file,
    tier: sf.tier,
    valBy,
    hasModel: Boolean(modelVal),
    hasUnverified,
  });
}

console.log('\nDistinct `validated_by` values across 54 skills:');
console.log('| validated_by value | Skill count |');
console.log('|---|---|');
const sortedValBy = Array.from(validatedByCounts.entries()).sort((a, b) => b[1] - a[1]);
for (const [val, count] of sortedValBy) {
  console.log(`| \`${val}\` | **${count}** |`);
}

console.log('\nComponent 13 Status Summary:');
console.log(`- Skills whose Component 13 contains "UNVERIFIED": **${unverifiedInComp13Count}**`);
console.log(`- Skills with missing validated_by or missing model_tested_on: **${missingValidatedByOrModelCount}**`);
console.log(`- Total active skills audited: **${skillFiles.length}**`);


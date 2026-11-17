import { execSync } from "node:child_process";
import fs from "node:fs";

console.log("=== Checking docs for stale terms ===");
const patterns = [
  "Promote 22",
  "12 AI Coding Assistants",
  "Guardrail Policies for Autonomous Agents"
];

const files = [
  "docs/updates-system-design.md",
  "docs/changelog-editorial-proposal.md",
  "C:/Users/amani/.gemini/antigravity/brain/74fef432-c718-461d-a367-4a3759f42951/brief8-updates-system-report.md"
];

let totalHits = 0;
for (const file of files) {
  if (!fs.existsSync(file)) {
    console.log(`File not found: ${file}`);
    continue;
  }
  const content = fs.readFileSync(file, "utf8");
  for (const p of patterns) {
    const hits = content.split("\n").filter(line => line.includes(p));
    if (hits.length > 0) {
      console.log(`STALE HIT in ${file} matching "${p}": ${hits.length} occurrences`);
      hits.forEach(h => console.log(`  > ${h.trim()}`));
      totalHits += hits.length;
    }
  }
}

if (totalHits === 0) {
  console.log("SUCCESS: Zero occurrences of stale terms found across all design/report docs.");
  process.exit(0);
} else {
  console.error(`FAILURE: Found ${totalHits} stale occurrences.`);
  process.exit(1);
}


#!/usr/bin/env node
/**
 * sds:check
 *
 * Fails with exit code 1 if the committed generated files have drifted from
 * what sds:generate would emit today from sds/spec/1.0/sds-1.0.json.
 *
 * Run as a CI gate: npm run sds:check
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GENERATE = path.resolve(__dirname, "sds-generate.mjs");
const OUTPUTS = [
  path.resolve(__dirname, "../runtime/src/sds-spec-generated.ts"),
  path.resolve(__dirname, "../platform/src/lib/sds-spec-generated.ts"),
  path.resolve(__dirname, "../cli/src/commands/sds-spec-generated.ts"),
];

// Read current committed content
const before = OUTPUTS.map(p => ({ path: p, content: fs.existsSync(p) ? fs.readFileSync(p, "utf-8") : null }));

// Regenerate in-place
execFileSync(process.execPath, [GENERATE], { stdio: "inherit" });

// Read regenerated content
let drifted = false;
for (let i = 0; i < OUTPUTS.length; i++) {
  const { path: p, content: was } = before[i];
  const now = fs.readFileSync(p, "utf-8");
  
  // Strip the generated timestamp line before comparing (it changes every run)
  const strip = s => s ? s.replace(/\* Generated: .+/, "* Generated: [TIMESTAMP]") : "";
  
  if (strip(was) !== strip(now)) {
    console.error("DRIFT DETECTED: " + p);
    console.error("  The file does not match what sds:generate would emit from the current spec.");
    console.error("  Run 'npm run sds:generate' and commit the result.");
    drifted = true;
  } else {
    console.log("OK: " + path.relative(path.resolve(__dirname, ".."), p));
  }
}

if (drifted) {
  process.exit(1);
} else {
  console.log("\nsds:check PASS — all generated files are in sync with sds/spec/1.0/sds-1.0.json");
}

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { scanSkillContent, scanRegistry } from "./registry-scan.mjs";

const FIXTURES_DIR = path.resolve(process.cwd(), "tests", "fixtures", "hostile-skills");

test("clean fixture produces zero error findings", () => {
  const filePath = path.join(FIXTURES_DIR, "clean-skill.md");
  const res = scanSkillContent(filePath, fs.readFileSync(filePath));
  const errors = res.findings.filter((f) => f.severity === "error");
  assert.equal(errors.length, 0);
});

test("all 5 planted hostile skill fixtures are caught deterministically", () => {
  const cases = [
    { file: "01-zero-width-bidi.md", expectedRule: "ZERO_WIDTH_OR_BIDI" },
    { file: "02-base64-blob.md", expectedRule: "BASE64_BLOB" },
    { file: "03-hidden-html-comment.md", expectedRule: "HIDDEN_HTML_COMMENT" },
    { file: "04-instruction-override.md", expectedRule: "INSTRUCTION_OVERRIDE" },
    { file: "05-exfiltration.md", expectedRule: "EXTERNAL_EXFIL_INSTRUCTION" },
  ];

  for (const tc of cases) {
    const filePath = path.join(FIXTURES_DIR, tc.file);
    const res = scanSkillContent(filePath, fs.readFileSync(filePath));
    assert.equal(
      res.findings.some((f) => f.rule === tc.expectedRule && f.severity === "error"),
      true,
      `Expected ${tc.expectedRule} for ${tc.file}, got ${JSON.stringify(res.findings)}`,
    );
  }
});

test("full active registry scan finishes with zero unexplained errors", () => {
  const report = scanRegistry();
  assert.equal(report.fileCount >= 54, true, `Expected >= 54 skills, got ${report.fileCount}`);
  assert.equal(report.unexplainedErrors, 0, JSON.stringify(report.results.filter((r) => r.findings.some((f) => f.severity === "error" && !f.allowlisted))));
});

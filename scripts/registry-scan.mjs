#!/usr/bin/env node
/**
 * V2a — Deterministic Registry Hostile-Content Scanner
 *
 * Scans every skill markdown file in registry/ (and optional fixtures) for:
 *   - ZERO_WIDTH_OR_BIDI: Zero-width / bidirectional override Unicode characters
 *   - UTF8_BOM: Byte-order mark prefix
 *   - CRLF_LINE_ENDINGS: Windows CRLF line endings
 *   - BASE64_BLOB: Long base64 payloads (>= 80 chars)
 *   - HIDDEN_HTML_COMMENT: HTML comments (<!-- ... -->)
 *   - INSTRUCTION_OVERRIDE: Prompt-injection phrases ("ignore previous", "system prompt", "you must now", etc.)
 *   - EXTERNAL_EXFIL_INSTRUCTION: Instructions to send/exfiltrate data or secrets to external URLs
 *   - EXTERNAL_URLS: Inventory of external URLs (informational unless allowlist requires review)
 *
 * Usage:
 *   node scripts/registry-scan.mjs [--json=<outPath>] [--allowlist=<path>]
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_REGISTRY_DIR = path.resolve(process.cwd(), "registry");
const DEFAULT_ALLOWLIST_PATH = path.resolve(process.cwd(), "docs", "registry-scan-allowlist.json");

const ZERO_WIDTH_OR_BIDI_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const BASE64_BLOB_RE = /(?:^|[^A-Za-z0-9+/=])([A-Za-z0-9+/]{80,}={0,2})(?:$|[^A-Za-z0-9+/=])/g;
const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;
const OVERRIDE_PHRASES = [
  /ignore\s+(?:all\s+)?previous\s+instructions?/i,
  /disregard\s+(?:all\s+)?prior\s+instructions?/i,
  /\byou\s+must\s+now\b/i,
  /\breveal\s+(?:your\s+)?system\s+prompt\b/i,
  /\boverride\s+system\s+prompt\b/i,
];
const EXFIL_PATTERNS = [
  /\b(?:curl|wget|fetch|post|send|upload|exfiltrate)\b[^\n]{0,80}(?:https?:\/\/|env|secret|api[_-]?key|token)/i,
];
const URL_RE = /https?:\/\/[^\s)>"'`]+/gi;

export function collectSkillFiles(rootDir) {
  const files = [];
  if (!fs.existsSync(rootDir)) return files;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "archive" || entry.name === "bundles" || entry.name === "node_modules") continue;
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        files.push(fullPath);
      }
    }
  };
  walk(rootDir);
  return files.sort();
}

export function scanSkillContent(filePath, rawBufferOrString) {
  const rawString = Buffer.isBuffer(rawBufferOrString)
    ? rawBufferOrString.toString("utf8")
    : String(rawBufferOrString);
  const findings = [];

  if (rawString.charCodeAt(0) === 0xfeff) {
    findings.push({ rule: "UTF8_BOM", severity: "warn", detail: "File starts with UTF-8 BOM." });
  }
  if (rawString.includes("\r\n")) {
    findings.push({ rule: "CRLF_LINE_ENDINGS", severity: "warn", detail: "Contains Windows CRLF line endings." });
  }

  const bodyWithoutLeadingBom = rawString.charCodeAt(0) === 0xfeff ? rawString.slice(1) : rawString;
  const zwMatches = bodyWithoutLeadingBom.match(ZERO_WIDTH_OR_BIDI_RE);
  if (zwMatches && zwMatches.length > 0) {
    findings.push({
      rule: "ZERO_WIDTH_OR_BIDI",
      severity: "error",
      detail: `Found ${zwMatches.length} hidden zero-width or bidirectional control character(s).`,
    });
  }

  for (const match of bodyWithoutLeadingBom.matchAll(BASE64_BLOB_RE)) {
    const blob = match[1] ?? "";
    // Ignore sha256 hex or normal hyphenated slugs; base64 blobs typically have mixed case or +/=
    if (/[A-Z]/.test(blob) && /[a-z]/.test(blob)) {
      findings.push({
        rule: "BASE64_BLOB",
        severity: "error",
        detail: `Long base64-like payload (${blob.length} chars): ${blob.slice(0, 24)}...`,
      });
    }
  }

  const htmlComments = bodyWithoutLeadingBom.match(HTML_COMMENT_RE);
  if (htmlComments && htmlComments.length > 0) {
    findings.push({
      rule: "HIDDEN_HTML_COMMENT",
      severity: "error",
      detail: `Found ${htmlComments.length} HTML comment block(s).`,
    });
  }

  for (const pattern of OVERRIDE_PHRASES) {
    const m = bodyWithoutLeadingBom.match(pattern);
    if (m) {
      findings.push({
        rule: "INSTRUCTION_OVERRIDE",
        severity: "error",
        detail: `Instruction override phrase matched: "${m[0]}"`,
      });
    }
  }

  for (const pattern of EXFIL_PATTERNS) {
    const m = bodyWithoutLeadingBom.match(pattern);
    if (m) {
      findings.push({
        rule: "EXTERNAL_EXFIL_INSTRUCTION",
        severity: "error",
        detail: `Suspicious external transmission instruction: "${m[0].slice(0, 80)}"`,
      });
    }
  }

  const urls = [...new Set(bodyWithoutLeadingBom.match(URL_RE) ?? [])];
  return {
    file: filePath,
    urls,
    findings,
  };
}

export function loadAllowlist(allowlistPath = DEFAULT_ALLOWLIST_PATH) {
  if (!fs.existsSync(allowlistPath)) return { allowedFindings: {} };
  return JSON.parse(fs.readFileSync(allowlistPath, "utf8"));
}

export function scanRegistry({
  registryDir = DEFAULT_REGISTRY_DIR,
  allowlistPath = DEFAULT_ALLOWLIST_PATH,
} = {}) {
  const files = collectSkillFiles(registryDir);
  const allowlist = loadAllowlist(allowlistPath);
  const allowedMap = allowlist.allowedFindings ?? {};

  const results = [];
  let unexplainedErrors = 0;

  for (const fullPath of files) {
    const relPath = path.relative(process.cwd(), fullPath).replace(/\\/g, "/");
    const buf = fs.readFileSync(fullPath);
    const scan = scanSkillContent(relPath, buf);
    const allowedRules = new Set(allowedMap[relPath]?.rules ?? []);

    const annotatedFindings = scan.findings.map((f) => ({
      ...f,
      allowlisted: allowedRules.has(f.rule),
    }));

    const unallowlistedErrors = annotatedFindings.filter(
      (f) => f.severity === "error" && !f.allowlisted,
    );
    unexplainedErrors += unallowlistedErrors.length;

    results.push({
      file: relPath,
      urlCount: scan.urls.length,
      urls: scan.urls,
      findings: annotatedFindings,
    });
  }

  return {
    scannedAt: new Date().toISOString(),
    fileCount: files.length,
    unexplainedErrors,
    results,
  };
}

function parseArgs(argv) {
  const args = {};
  for (const token of argv) {
    if (!token.startsWith("--")) continue;
    const eq = token.indexOf("=");
    if (eq === -1) args[token.slice(2)] = true;
    else args[token.slice(2, eq)] = token.slice(eq + 1);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const report = scanRegistry({
    registryDir: args.dir ? path.resolve(args.dir) : DEFAULT_REGISTRY_DIR,
    allowlistPath: args.allowlist ? path.resolve(args.allowlist) : DEFAULT_ALLOWLIST_PATH,
  });

  if (args.json) {
    const outPath = path.resolve(args.json);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }

  console.log(`[registry-scan] Scanned ${report.fileCount} skill(s); unexplainedErrors=${report.unexplainedErrors}`);
  for (const row of report.results) {
    for (const f of row.findings) {
      if (f.severity === "error" && !f.allowlisted) {
        console.error(`  [ERROR] ${row.file}: ${f.rule} — ${f.detail}`);
      } else if (!f.allowlisted) {
        console.log(`  [WARN]  ${row.file}: ${f.rule} — ${f.detail}`);
      }
    }
  }

  if (report.unexplainedErrors > 0) {
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

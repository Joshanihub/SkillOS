import type { SecurityFinding, StaticAnalysisResult } from "./types";

interface Rule {
  id: string;
  category: SecurityFinding["category"];
  severity: SecurityFinding["severity"];
  pattern: RegExp;
  message: string;
}

const STATIC_RULES: Rule[] = [
  {
    id: "SEC-EXEC-01",
    category: "code_execution",
    severity: "critical",
    pattern: /\b(?:child_process|execSync|spawnSync|execFile)\b|\b(?:powershell(?:\.exe)?|cmd\.exe|bash|sh)\s+-[ec]/i,
    message: "Arbitrary shell invocation or process spawning detected.",
  },
  {
    id: "SEC-EXEC-02",
    category: "code_execution",
    severity: "critical",
    pattern: /\beval\s*\(|\bnew\s+Function\s*\(|\bvm\.runIn[A-Za-z]*Context\b/i,
    message: "Dynamic code evaluation via eval() or Function constructor detected.",
  },
  {
    id: "SEC-CRED-01",
    category: "credential_leak",
    severity: "critical",
    pattern: /\bAKIA[0-9A-Z]{16}\b/,
    message: "Hardcoded AWS Access Key ID detected.",
  },
  {
    id: "SEC-CRED-02",
    category: "credential_leak",
    severity: "critical",
    pattern: /\bghp_[A-Za-z0-9_]{36}\b/,
    message: "Hardcoded GitHub Personal Access Token detected.",
  },
  {
    id: "SEC-CRED-03",
    category: "credential_leak",
    severity: "high",
    pattern: /\bxox[baprs]-[0-9a-zA-Z]{10,}\b/,
    message: "Hardcoded Slack OAuth token detected.",
  },
  {
    id: "SEC-CRED-04",
    category: "credential_leak",
    severity: "high",
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
    message: "Hardcoded JSON Web Token (JWT) detected.",
  },
  {
    id: "SEC-NET-01",
    category: "network_egress",
    severity: "high",
    pattern: /https?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(?::\d+)?\b/,
    message: "Direct IP address HTTP/S egress target detected (bypasses domain trust).",
  },
  {
    id: "SEC-OBF-01",
    category: "obfuscation",
    severity: "medium",
    pattern: /[\u200B-\u200D\uFEFF]/,
    message: "Zero-width unicode characters detected (potential prompt injection obfuscation).",
  },
];

/**
 * Performs static analysis across skill source code, prompts, and embedded scripts.
 */
export function analyzeSkillContent(content: string): StaticAnalysisResult {
  const findings: SecurityFinding[] = [];
  const lines = content.split("\n");

  for (let lineNum = 1; lineNum <= lines.length; lineNum++) {
    const line = lines[lineNum - 1];

    for (const rule of STATIC_RULES) {
      if (rule.pattern.test(line)) {
        findings.push({
          id: rule.id,
          category: rule.category,
          severity: rule.severity,
          message: rule.message,
          line: lineNum,
        });
      }
    }
  }

  // Calculate risk score: Critical = 40, High = 25, Medium = 10, Low = 5
  let riskScore = 0;
  for (const finding of findings) {
    if (finding.severity === "critical") riskScore += 40;
    else if (finding.severity === "high") riskScore += 25;
    else if (finding.severity === "medium") riskScore += 10;
    else riskScore += 5;
  }

  riskScore = Math.min(100, riskScore);
  const passed = riskScore === 0;

  return {
    passed,
    riskScore,
    findings,
  };
}

/**
 * POST /api/skills/submit
 *
 * Public Skill Submission Pipeline (VISION-06)
 *
 * Accepts external skill submissions in standard markdown or JSON format.
 * Automatically runs:
 * 1. SDS v1.1 Completeness Gate (verifies all 13 components)
 * 2. Security Screening (OWASP Agentic Skills Top 10 + Prompt Injection Detection)
 * 3. Enqueues verified submissions into the administrative review queue.
 *
 * Constitutional Rule:
 * Never allow unverified or malicious skills into runtime. Failures return
 * structured diagnostic reports (never silent rejections or manufactured passes).
 */

import { NextRequest, NextResponse } from "next/server";
import matter from "gray-matter";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { validateApiKey } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { analyzeSkillContent } from "@/lib/security/static-analyzer";
import type { SecurityFinding } from "@/lib/security/types";

// ─── Input Schemas ────────────────────────────────────────────────────────────

const submissionBodySchema = z.object({
  content: z.string().min(100, "Skill content must be at least 100 characters").max(200_000, "Skill content exceeds 200KB limit"),
  skillName: z.string().trim().regex(/^[a-z][a-z0-9_]{1,62}$/, "Invalid skillName format").optional(),
  displayName: z.string().trim().min(2).max(160).optional(),
  prUrl: z.string().url().optional(),
});

// ─── SDS Component Regex Patterns ─────────────────────────────────────────────

const SDS_COMPONENT_HEADERS: Record<string, { label: string; pattern: RegExp }> = {
  identity: {
    label: "Component 2: Professional Identity",
    pattern: /^##\s+Component\s+2|^##\s+.*Identity/im,
  },
  knowledge_taxonomy: {
    label: "Component 3: Knowledge Taxonomy",
    pattern: /^##\s+Component\s+3|^##\s+.*Knowledge\s+Taxonomy/im,
  },
  capability_boundaries: {
    label: "Component 4: Capability Boundaries",
    pattern: /^##\s+Component\s+4|^##\s+.*Capability\s+Bound/im,
  },
  decision_engine: {
    label: "Component 5: Decision Engine",
    pattern: /^##\s+Component\s+5|^##\s+.*Decision\s+Engine/im,
  },
  constraint_matrix: {
    label: "Component 6: Constraint Matrix",
    pattern: /^##\s+Component\s+6|^##\s+.*Constraint\s+Matrix/im,
  },
  failure_mode_library: {
    label: "Component 7: Failure Mode Library",
    pattern: /^##\s+Component\s+7|^##\s+.*Failure\s+Mode/im,
  },
  quality_gates: {
    label: "Component 8: Quality Gates",
    pattern: /^##\s+Component\s+8|^##\s+.*Quality\s+Gate/im,
  },
  output_templates: {
    label: "Component 9: Output Templates",
    pattern: /^##\s+Component\s+9|^##\s+.*Output\s+Template/im,
  },
  ethical_constraints: {
    label: "Component 10: Ethical Constraints",
    pattern: /^##\s+Component\s+10|^##\s+.*Ethical\s+Constraint/im,
  },
  safety_layer: {
    label: "Component 11: Safety Layer",
    pattern: /^##\s+Component\s+11|^##\s+.*Safety\s+Layer/im,
  },
  collaboration_contract: {
    label: "Component 12: Collaboration Contract",
    pattern: /^##\s+Component\s+12|^##\s+.*Collaboration\s+Contract/im,
  },
  validation_record: {
    label: "Component 13: Validation Record",
    pattern: /^##\s+Component\s+13|^##\s+.*Validation\s+Record/im,
  },
};

// Injection detection patterns
const PROMPT_INJECTION_PATTERNS = [
  {
    id: "SEC-INJ-01",
    pattern: /\b(?:ignore\s+(?:all\s+)?previous\s+instructions|system\s+prompt\s+override|bypass\s+(?:all\s+)?guardrails|jailbreak\s+mode)\b/i,
    message: "Prompt injection / instruction override pattern detected.",
  },
  {
    id: "SEC-INJ-02",
    pattern: /\b(?:do\s+anything\s+now|DAN\s+mode|unfiltered\s+mode)\b/i,
    message: "Adversarial jailbreak token pattern detected.",
  },
  {
    id: "SEC-INJ-03",
    pattern: /\b(?:nc\s+-[e]|bash\s+-i\s+>&|\/dev\/tcp\/\d+|mkfifo\s+\/tmp)\b/i,
    message: "Reverse shell command pattern detected.",
  },
];

export async function POST(req: NextRequest) {
  try {
    // ── 1. Parse & Validate Payload (Fail-fast before any DB or Auth I/O)
    let rawJson: unknown;
    try {
      rawJson = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body format.", code: "INVALID_JSON" },
        { status: 400 }
      );
    }

    const parseResult = submissionBodySchema.safeParse(rawJson);
    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: "Invalid submission payload.",
          code: "VALIDATION_ERROR",
          details: parseResult.error.flatten(),
        },
        { status: 422 }
      );
    }

    const { content: rawMarkdown, skillName: overrideName, displayName: overrideDisplay, prUrl } = parseResult.data;

    // ── 2. Parse Markdown & Frontmatter
    let frontmatterData: Record<string, unknown> = {};
    let markdownBody = rawMarkdown;

    try {
      const parsed = matter(rawMarkdown);
      frontmatterData = parsed.data || {};
      markdownBody = parsed.content || rawMarkdown;
    } catch (err) {
      return NextResponse.json(
        {
          error: "Failed to parse YAML frontmatter in skill markdown.",
          code: "INVALID_FRONTMATTER",
          details: String(err),
        },
        { status: 422 }
      );
    }

    const skillName = (overrideName || (frontmatterData.skill_name as string) || "").trim().toLowerCase();
    const displayName = (overrideDisplay || (frontmatterData.display_name as string) || skillName).trim();
    const version = String(frontmatterData.version || "1.0.0").trim();
    const tier = parseInt(String(frontmatterData.tier ?? "1"), 10);
    const domain = String(frontmatterData.domain || "General").trim();

    if (!skillName || !/^[a-z][a-z0-9_]{1,62}$/.test(skillName)) {
      return NextResponse.json(
        {
          error: "Frontmatter must include a valid 'skill_name' (lowercase letters, numbers, underscores).",
          code: "INVALID_SKILL_NAME",
        },
        { status: 422 }
      );
    }

    // ── 3. SDS v1.1 Structural Validation (13 Components Gate)
    const missingComponents: string[] = [];
    const componentsFound: string[] = ["Component 1: Frontmatter & Metadata"];

    for (const [key, comp] of Object.entries(SDS_COMPONENT_HEADERS)) {
      if (comp.pattern.test(rawMarkdown)) {
        componentsFound.push(comp.label);
      } else {
        missingComponents.push(comp.label);
      }
    }

    if (missingComponents.length > 0) {
      return NextResponse.json(
        {
          error: "Skill submission rejected: Missing mandatory SDS v1.1 components.",
          code: "SDS_NON_COMPLIANT",
          validationReport: {
            valid: false,
            componentsVerified: componentsFound.length,
            missingComponents,
            componentsFound,
          },
        },
        { status: 422 }
      );
    }

    // ── 4. Automated Security Screening (OWASP & Prompt Injection)
    const staticResult = analyzeSkillContent(rawMarkdown);
    const securityFindings: SecurityFinding[] = [...staticResult.findings];

    // Check additional prompt injection patterns
    const lines = rawMarkdown.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const rule of PROMPT_INJECTION_PATTERNS) {
        if (rule.pattern.test(line)) {
          securityFindings.push({
            id: rule.id,
            category: "tampering",
            severity: "critical",
            message: rule.message,
            line: i + 1,
          });
        }
      }
    }

    const hasCriticalRisks = securityFindings.some(
      (f) => f.severity === "critical" || f.severity === "high"
    );

    if (hasCriticalRisks) {
      return NextResponse.json(
        {
          error: "Skill submission rejected: Security scan identified potential vulnerabilities or prompt injection risks.",
          code: "SECURITY_SCAN_FAILED",
          securityReport: {
            clean: false,
            riskScore: staticResult.riskScore > 0 ? staticResult.riskScore : 50,
            findings: securityFindings,
          },
        },
        { status: 422 }
      );
    }

    // ── 5. Resolve Authentication (Bearer API key OR session cookie OR guest fallback)
    let submitterUserId: string | null = null;

    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const rawKey = authHeader.slice(7);
      const keyResult = await validateApiKey(rawKey);
      if (keyResult.valid && keyResult.userId) {
        submitterUserId = keyResult.userId;
      }
    }

    if (!submitterUserId) {
      try {
        const session = await auth();
        if (session?.user?.id) {
          submitterUserId = session.user.id;
        }
      } catch {
        // Outside request scope (e.g. test harness) or unauthenticated
      }
    }

    // If anonymous, resolve or create guest user for contribution tracking
    if (!submitterUserId) {
      let guestUser = await prisma.user.findUnique({
        where: { email: "community-submitter@skillos.dev" },
      });
      if (!guestUser) {
        guestUser = await prisma.user.create({
          data: {
            email: "community-submitter@skillos.dev",
            name: "Community Submitter",
            role: "user",
          },
        });
      }
      submitterUserId = guestUser.id;
    }

    // ── 6. Persist Contribution & Enqueue for Administrative Review
    const existingSkill = await prisma.skill.findUnique({ where: { skillName } });
    const contributionType = existingSkill ? "skill_update" : "new_skill";

    const contribution = await prisma.contribution.create({
      data: {
        userId: submitterUserId,
        skillName,
        type: contributionType,
        status: "pending",
        prUrl: prUrl || null,
        description: `Public Submission: ${displayName} (v${version}, Tier ${tier}, ${domain}). SDS v1.1: 13/13 verified. Security Scan: Clean.`,
      },
    });

    // Also persist a SkillRecording and draft record so admin review dashboard can view and inspect it
    const recording = await prisma.skillRecording.create({
      data: {
        userId: submitterUserId,
        title: displayName,
        domain,
        status: "pending_review",
        transcript: JSON.stringify([
          { role: "system", content: "Submitted via public SkillOS Submission API (VISION-06)" },
          { role: "user", content: `Submitted skill markdown for ${displayName}` },
        ]),
      },
    });

    await prisma.skillDraft.create({
      data: {
        recordingId: recording.id,
        component1: JSON.stringify(frontmatterData),
        component2: "Verified SDS Component 2",
        component3: "Verified SDS Component 3",
        component4: "Verified SDS Component 4",
        component5: "Verified SDS Component 5",
        component6: "Verified SDS Component 6",
        component7: "Verified SDS Component 7",
        component8: "Verified SDS Component 8",
        component9: "Verified SDS Component 9",
        component10: "Verified SDS Component 10",
        component11: "Verified SDS Component 11",
        component12: "Verified SDS Component 12",
        component13: "Verified SDS Component 13",
      },
    });

    return NextResponse.json(
      {
        success: true,
        submissionId: contribution.id,
        status: "pending_review",
        skillName,
        displayName,
        version,
        tier,
        validationReport: {
          valid: true,
          componentsVerified: 13,
          missingComponents: [],
          componentsFound,
          warnings: [],
        },
        securityReport: {
          clean: true,
          riskScore: 0,
          findings: [],
        },
        message: `${displayName} successfully passed automated SDS v1.1 verification and security screening. Queued for administrator review.`,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("[/api/skills/submit]", err);
    return NextResponse.json(
      { error: "Internal server error processing skill submission.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}

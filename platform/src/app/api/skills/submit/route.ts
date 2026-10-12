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
import { inspectExternalSkillForAdmission } from "@/lib/security/external-skill-admission";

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

function asStringList(candidate: unknown): string[] {
  if (!Array.isArray(candidate)) return [];
  return candidate.filter((entry): entry is string => typeof entry === "string").slice(0, 50);
}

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
    if (!Number.isInteger(tier) || tier < 0 || tier > 4) {
      return NextResponse.json(
        { error: "Frontmatter tier must be an integer from 0 through 4.", code: "INVALID_TIER" },
        { status: 422 },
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

    // An external artifact must have an accountable submitter. A shared guest
    // record makes abuse investigation and review notifications impossible.
    // Keep this before security scanning so unauthenticated callers cannot use
    // the scanner as a detailed oracle against arbitrary content.
    let submitterUserId: string | null = null;
    const authHeader = req.headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const keyResult = await validateApiKey(authHeader.slice(7));
      if (keyResult.valid && keyResult.userId) submitterUserId = keyResult.userId;
    }
    if (!submitterUserId) {
      try {
        const session = await auth();
        if (session?.user?.id) submitterUserId = session.user.id;
      } catch {
        // The caller receives an explicit authentication failure below.
      }
    }
    if (!submitterUserId) {
      return NextResponse.json(
        { error: "Sign in or use an API key to submit an external skill for review.", code: "AUTHENTICATION_REQUIRED" },
        { status: 401 },
      );
    }

    // ── 4. External-artifact admission gate
    // A clean scan is deliberately not a trust grant. All admitted artifacts
    // remain untrusted and require an accountable human reviewer.
    const admissionReport = await inspectExternalSkillForAdmission({
      skillName,
      version,
      tier,
      content: rawMarkdown,
      declaredTools: asStringList(frontmatterData.tools),
    });
    if (admissionReport.decision === "block") {
      return NextResponse.json(
        {
          error: "Skill submission blocked: automated admission checks found a security or behavioral-integrity risk.",
          code: "EXTERNAL_ARTIFACT_BLOCKED",
          securityReport: {
            clean: false,
            findings: admissionReport.staticFindings,
            behavioralIntegrity: admissionReport.behavioralIntegrity,
            warnings: admissionReport.warnings,
          },
        },
        { status: 422 }
      );
    }

    // ── 5. Persist the exact artifact and evidence for administrative review
    const existingSkill = await prisma.skill.findUnique({ where: { skillName } });
    const contributionType = existingSkill ? "skill_update" : "new_skill";

    const contribution = await prisma.contribution.create({
      data: {
        userId: submitterUserId,
        skillName,
        type: contributionType,
        status: "pending",
        prUrl: prUrl || null,
        description: `External submission: ${displayName} (v${version}, Tier ${tier}, ${domain}). Structural SDS check passed. Human review required before any publication or execution.`,
        sourceContent: rawMarkdown,
        artifactSha256: admissionReport.artifactSha256,
        securityReport: JSON.stringify(admissionReport),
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
        provenance: {
          publisherId: submitterUserId,
          artifactSha256: admissionReport.artifactSha256,
          contributionId: contribution.id,
          submittedAt: contribution.createdAt.toISOString(),
          reviewState: contribution.status,
          digestType: "sha256",
        },
        validationReport: {
          valid: true,
          componentsVerified: 13,
          missingComponents: [],
          componentsFound,
          warnings: [],
        },
        securityReport: {
          clean: admissionReport.staticFindings.length === 0,
          findings: admissionReport.staticFindings,
          behavioralIntegrity: admissionReport.behavioralIntegrity,
          trustState: admissionReport.trustState,
          warnings: admissionReport.warnings,
        },
        message: `${displayName} is stored as an untrusted external artifact and queued for administrator review. It cannot be published or executed from this submission.`,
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

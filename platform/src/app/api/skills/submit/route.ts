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
import { z } from "zod";
import { auth } from "@/lib/auth";
import { validateApiKey } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { inspectExternalSkillForAdmission } from "@/lib/security/external-skill-admission";
import { validateExternalSdsMarkdown } from "@/lib/sds-submission-validation";

// ─── Input Schemas ────────────────────────────────────────────────────────────

const submissionBodySchema = z.object({
  content: z.string().min(100, "Skill content must be at least 100 characters").max(200_000, "Skill content exceeds 200KB limit"),
  skillName: z.string().trim().regex(/^[a-z][a-z0-9]*(?:[_-][a-z0-9]+)*$/, "Invalid skillName format").optional(),
  displayName: z.string().trim().min(2).max(160).optional(),
  prUrl: z.string().url().optional(),
});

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

    // ── 2. Parse metadata and validate the canonical 13-component structure.
    const sdsValidation = validateExternalSdsMarkdown(rawMarkdown);
    const frontmatterData = sdsValidation.frontmatter;
    const metadata = sdsValidation.metadata;
    if (!metadata || sdsValidation.error) {
      return NextResponse.json({
        error: "Skill frontmatter must parse and include valid skill_name, display_name, version, tier, and domain fields.",
        code: "INVALID_FRONTMATTER",
        validationReport: sdsValidation.report,
      }, { status: 422 });
    }

    const skillName = metadata.skillName;
    const displayName = (overrideDisplay || metadata.displayName).trim();
    const version = metadata.version;
    const tier = metadata.tier;
    const domain = metadata.domain;
    if (overrideName && overrideName.trim() !== skillName) {
      return NextResponse.json({
        error: "skillName must match the skill_name declared in the artifact frontmatter.",
        code: "SKILL_NAME_MISMATCH",
      }, { status: 422 });
    }
    if (overrideDisplay && overrideDisplay.trim() !== metadata.displayName) {
      return NextResponse.json({
        error: "displayName must match the display_name declared in the artifact frontmatter.",
        code: "DISPLAY_NAME_MISMATCH",
      }, { status: 422 });
    }

    if (!sdsValidation.report.valid) {
      return NextResponse.json(
        {
          error: "Skill submission rejected: all 13 SDS components must be present once and contain non-placeholder substance.",
          code: "SDS_NON_COMPLIANT",
          validationReport: sdsValidation.report,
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
        description: `External submission: ${displayName} (v${version}, Tier ${tier}, ${domain}). Required metadata and component presence/substance checks passed; semantic SDS quality and security review remain pending.`,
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
          ...sdsValidation.report,
          validationLevel: "required_metadata_and_non_placeholder_component_presence",
          semanticQualityReviewed: false,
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

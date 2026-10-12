/**
 * GET /api/skills/manifests/[skillName]
 *
 * Returns the dual artifact for a skill: both the prose SDS governance text
 * and the machine-readable Skill Manifest v2 policy contract.
 *
 * Phase C — Evidence Gateway beta:
 * "Convert 5–10 highest-value skills to dual prose + manifest artifacts."
 *
 * Design:
 * - Prose artifact: the full SDS text loaded via skill-reader (unchanged)
 * - Manifest artifact: the machine-readable SkillManifest v2 YAML, parsed and
 *   validated, returned as JSON alongside the prose.
 * - If no explicit manifest file exists, a default manifest is generated from
 *   the skill's SDS metadata and returned with a generated=true flag.
 * - The manifest becomes enforceable policy; the prose remains model context.
 *   Neither silently substitutes for the other.
 *
 * Accept header negotiation:
 *   application/json  → returns { prose, manifest } combined object
 *   text/yaml         → returns raw manifest YAML (manifest only)
 *   text/plain        → returns prose SDS text only
 */

import { NextRequest, NextResponse } from "next/server";
import { loadVerifiedSkillArtifact } from "@/lib/skill-reader";
import {
  loadSkillManifest,
  createManifestTemplate,
  type SkillManifest,
} from "@/lib/agent-passport/skill-manifest";
import path from "path";
import fs from "fs/promises";

export const dynamic = "force-dynamic";

const REGISTRY_ROOT = path.join(process.cwd(), "..", "registry");

async function findManifestPath(skillName: string): Promise<string | null> {
  // Search convention: registry/skills/<skillName>/<skillName>.manifest.yaml
  const candidates = [
    path.join(REGISTRY_ROOT, "skills", skillName, `${skillName}.manifest.yaml`),
    path.join(REGISTRY_ROOT, "skills", skillName, "manifest.yaml"),
    path.join(REGISTRY_ROOT, skillName, `${skillName}.manifest.yaml`),
  ];

  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // Not found at this path, try next
    }
  }
  return null;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ skillName: string }> }
): Promise<NextResponse> {
  const { skillName } = await params;

  // Sanitize skill name — prevent path traversal
  if (!/^[a-z0-9][a-z0-9-_]{0,63}$/.test(skillName)) {
    return NextResponse.json({ error: "Invalid skill name" }, { status: 400 });
  }

  const accept = req.headers.get("accept") ?? "application/json";

  try {
    // ── Load prose SDS ───────────────────────────────────────────────────────
    const proseResult = await loadVerifiedSkillArtifact(skillName).catch(() => null);

    if (!proseResult) {
      return NextResponse.json(
        { error: `Skill '${skillName}' not found` },
        { status: 404 }
      );
    }

    // Return prose-only when text/plain is requested
    if (accept.includes("text/plain")) {
      return new NextResponse(proseResult.rawContent ?? "", {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300",
        },
      });
    }

    // ── Load or generate manifest ────────────────────────────────────────────
    let manifest: SkillManifest | null = null;
    let manifestGenerated = false;

    const manifestPath = await findManifestPath(skillName);

    if (manifestPath) {
      const result = await loadSkillManifest(manifestPath);
      if (result.success) {
        manifest = result.manifest;
      } else {
        console.warn(`[skills/manifests] Manifest parse error for ${skillName}:`, result.error);
        // Fall through to generated manifest
      }
    }

    if (!manifest) {
      // Generate a default manifest from SDS metadata
      const skillVersion = proseResult.skill?.version ?? "1.0.0";
      const displayName = proseResult.skill?.displayName ?? skillName;
      const yamlStr = createManifestTemplate(skillName, skillVersion, displayName);

      // Parse the generated YAML back to object form
      const { default: yaml } = await import("yaml");
      manifest = yaml.parse(yamlStr) as SkillManifest;
      manifestGenerated = true;
    }

    // Return YAML manifest-only when text/yaml is requested
    if (accept.includes("text/yaml") || accept.includes("application/yaml")) {
      const { default: yaml } = await import("yaml");
      return new NextResponse(yaml.stringify(manifest, { indent: 2 }), {
        headers: {
          "Content-Type": "text/yaml; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          "X-Manifest-Generated": String(manifestGenerated),
        },
      });
    }

    // Default: return combined JSON artifact
    return NextResponse.json(
      {
        skillName,
        prose: {
          content: proseResult.rawContent,
          version: proseResult.skill?.version,
          title: proseResult.skill?.displayName,
          tier: proseResult.skill?.tier,
          domain: proseResult.skill?.domain,
        },
        manifest,
        manifestGenerated,
        /** Neither artifact silently substitutes for the other */
        notice:
          "The prose artifact provides model context. The manifest is the enforceable policy contract. Both must be respected.",
      },
      {
        headers: {
          "Cache-Control": "public, max-age=300",
          "X-Manifest-Generated": String(manifestGenerated),
        },
      }
    );
  } catch (error) {
    console.error(`[skills/manifests/${skillName}] error:`, error);
    return NextResponse.json({ error: "Failed to load skill artifact" }, { status: 500 });
  }
}

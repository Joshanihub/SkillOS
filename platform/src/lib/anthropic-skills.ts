import { parseMarkdownFrontmatter, stringifyMarkdownFrontmatter } from "./markdown-frontmatter";

const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/skills";
const ANTHROPIC_VERSION = "2023-06-01";
const ANTHROPIC_SKILLS_BETA = "skills-2025-10-02";

export type AnthropicSkillSyncStatus = "synced" | "disabled" | "unconfigured" | "failed";

export interface AnthropicSkillSource {
  id: string;
  skillName: string;
  displayName: string;
  domain: string;
  content: string;
}

export interface AnthropicSkillSyncResult {
  status: AnthropicSkillSyncStatus;
  reason: string;
  anthropicSkillId?: string;
}

type FetchLike = typeof fetch;

function anthropicSkillName(skillName: string): string {
  const normalized = skillName.toLowerCase().replaceAll("_", "-").replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(normalized) || normalized === "anthropic" || normalized === "claude") {
    throw new Error("Skill name cannot be converted to a valid Anthropic custom-Skill name.");
  }
  return normalized;
}

/** Converts the persisted SDS markdown into Anthropic's required top-level SKILL.md package file. */
export function buildAnthropicSkillFile(skill: AnthropicSkillSource): { filename: string; content: string } {
  const parsed = parseMarkdownFrontmatter(skill.content);
  const name = anthropicSkillName(skill.skillName);
  const sourceDescription = typeof parsed.data.description === "string" ? parsed.data.description.trim() : "";
  const description = sourceDescription || `SkillOS Labs Inc guidance for ${skill.displayName}. Use for ${skill.domain} tasks when its documented constraints apply.`;
  const content = stringifyMarkdownFrontmatter(parsed.content, { ...parsed.data, name, description });
  return { filename: `${name}/SKILL.md`, content };
}

function readAnthropicError(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const error = (payload as { error?: { message?: unknown } }).error;
  return typeof error?.message === "string" && error.message.trim() ? error.message.trim().slice(0, 500) : fallback;
}

/**
 * Uploads one custom Skill package through Anthropic's beta Skills API.
 * Failure mode: disabled, missing configuration, and upstream failure return a
 * structured result; none changes SkillOS Labs Inc publication state.
 */
export async function syncSkillToAnthropic(skill: AnthropicSkillSource, fetcher: FetchLike = fetch): Promise<AnthropicSkillSyncResult> {
  if (process.env.ANTHROPIC_SKILLS_SYNC_ENABLED !== "true") {
    return { status: "disabled", reason: "Anthropic Skill sync is disabled in this environment." };
  }
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    return { status: "unconfigured", reason: "ANTHROPIC_API_KEY is required before Anthropic Skill sync can run." };
  }

  let skillFile: { filename: string; content: string };
  try { skillFile = buildAnthropicSkillFile(skill); }
  catch (error) { return { status: "failed", reason: error instanceof Error ? error.message : "Skill package could not be prepared." }; }

  const form = new FormData();
  form.append("files[]", new Blob([skillFile.content], { type: "text/markdown" }), skillFile.filename);
  form.set("display_name", skill.displayName.slice(0, 255));
  const workspaceId = process.env.ANTHROPIC_SKILLS_WORKSPACE_ID?.trim();
  const headers: Record<string, string> = { "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION, "anthropic-beta": ANTHROPIC_SKILLS_BETA };
  if (workspaceId) headers["anthropic-workspace-id"] = workspaceId;

  try {
    const response = await fetcher(ANTHROPIC_API_URL, { method: "POST", headers, body: form, signal: AbortSignal.timeout(60_000) });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) return { status: "failed", reason: `Anthropic Skills API rejected upload (${response.status}): ${readAnthropicError(payload, response.statusText)}` };
    const skillId = payload && typeof payload === "object" ? (payload as { id?: unknown }).id : undefined;
    if (typeof skillId !== "string" || !skillId.startsWith("skill_")) return { status: "failed", reason: "Anthropic Skills API returned no recognizable Skill ID." };
    return { status: "synced", reason: "Anthropic custom Skill uploaded.", anthropicSkillId: skillId };
  } catch (error) {
    return { status: "failed", reason: `Anthropic Skills API request failed: ${error instanceof Error ? error.name : "unknown"}` };
  }
}

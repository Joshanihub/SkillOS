import { getAllSkills, type SkillMeta } from "./skill-reader";
import { getSupportChannels, type SupportChannel } from "./support-channels";
import { checkDatabaseHealth } from "./db-optimizer";
import { MCP_PROTOCOL_VERSION } from "./mcp-protocol";
import { SDS_COMPONENT_COUNT, SDS_VERSION } from "./sds-spec-generated";

const PLATFORM_HEALTH_CACHE_TTL_MS = 30_000;

let platformHealthCache: { cachedAt: number; result: PlatformHealthResult } | null = null;
let platformHealthInFlight: Promise<PlatformHealthResult> | null = null;

export interface SkillSummaryResult {
  skillName: string;
  displayName: string;
  tier: number;
  domain: string;
  accessLevel: SkillMeta["accessLevel"];
  description: string;
  url: string;
}

export interface PlatformHealthResult {
  observedAt: string;
  database: "connected" | "unavailable";
  skillRegistry: "available" | "empty_or_unavailable" | "unavailable";
  skillsAvailable: number | null;
  skillsByAccess: Record<SkillMeta["accessLevel"], number> | null;
  registryVersion: string;
  mcpProtocolVersion: string;
}

export interface PlatformHealthDependencies {
  checkDatabase: () => Promise<{ healthy: boolean }>;
  loadSkills: () => Promise<SkillMeta[]>;
  now: () => Date;
}

export interface HelpTopicResult {
  title: string;
  summary: string;
  url: string;
  steps?: string[];
}

const OFFICIAL_HELP_TOPICS: HelpTopicResult[] = [
  {
    title: "Quick Start Guide (Zero Setup)",
    summary: "How to use any SkillOS specialist immediately with ChatGPT, Claude, or any AI tool without creating an API key.",
    url: "/start",
    steps: [
      "Open the Quick Start page at /start",
      "Pick your task (Write, Research, Analyze, Organize, Review, or Specialist)",
      "Click 'Copy Blueprint' to copy the expert instructions",
      "Paste into your AI tool (ChatGPT, Claude, or Cursor) and ask your question",
    ],
  },
  {
    title: "Answer Studio (Source Search)",
    summary: "Search for provider-ranked source excerpts and links. Citations do not establish that a claim is true.",
    url: "/answers",
    steps: [
      "Open Answer Studio at /answers",
      "Enter your business, technical, or compliance query",
      "Select your industry if applicable",
      "Review retrieved excerpts and open sources to verify applicability",
    ],
  },
  {
    title: "Connect IDE & Developer MCP Integration",
    summary: "Connect SkillOS tools directly into Cursor, Claude Desktop, Windsurf, or terminal via the Model Context Protocol.",
    url: "/connect-ide",
    steps: [
      "Visit /connect-ide or open Settings → API Keys",
      "Copy your MCP server configuration JSON",
      "Paste into your IDE's mcp.json settings file",
      "Restart your IDE to register the tools exposed by the current SkillOS server and your authorization",
    ],
  },
  {
    title: `Skill Definition Standard (SDS ${SDS_VERSION})`,
    summary: `The model-agnostic standard requiring ${SDS_COMPONENT_COUNT} components (identity, boundaries, failure modes, quality gates).`,
    url: "/docs",
    steps: [
      "Browse the current canonical skill registry in /skills",
      `Inspect the ${SDS_COMPONENT_COUNT} required SDS components`,
      "Author or submit custom skills via /contribute",
    ],
  },
];

/** Safe read-only skill lookup across the currently loaded canonical registry. */
export async function findMatchingSkills(
  query: string,
  limit: number = 4
): Promise<SkillSummaryResult[]> {
  const normalized = query.toLowerCase().trim();
  const allSkills = await getAllSkills();

  const matches = allSkills
    .filter((s) => s.status !== "deprecated" && !s.skillName.startsWith("__"))
    .map((s) => {
      let score = 0;
      const name = s.skillName.toLowerCase();
      const display = s.displayName.toLowerCase();
      const domain = (s.domain || "").toLowerCase();
      const desc = (s.description || "").toLowerCase();
      const tags = (s.tags || []).join(" ").toLowerCase();

      if (name.includes(normalized) || display.includes(normalized)) score += 10;
      if (domain.includes(normalized)) score += 5;
      if (tags.includes(normalized)) score += 4;
      if (desc.includes(normalized)) score += 2;

      // Word-level matching for natural sentences
      const words = normalized.split(/\s+/).filter((w) => w.length > 3);
      for (const w of words) {
        if (name.includes(w) || display.includes(w)) score += 3;
        if (domain.includes(w)) score += 2;
        if (desc.includes(w)) score += 1;
      }

      return { skill: s, score };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((m) => ({
      skillName: m.skill.skillName,
      displayName: m.skill.displayName,
      tier: m.skill.tier,
      domain: m.skill.domain,
      accessLevel: m.skill.accessLevel,
      description: m.skill.description.slice(0, 180) + "…",
      url: `/skills/${m.skill.skillName.replace(/_/g, "-")}`,
    }));

  return matches;
}

/** Get specific skill details for guidance */
export async function getSkillOverview(
  skillIdentifier: string
): Promise<SkillMeta | null> {
  const allSkills = await getAllSkills();
  const target = skillIdentifier.toLowerCase().replace(/[-_]/g, "");

  const found = allSkills.find((s) => {
    const sName = s.skillName.toLowerCase().replace(/[-_]/g, "");
    const sSlug = s.slug.toLowerCase().replace(/[-_]/g, "");
    return sName === target || sSlug === target;
  });

  return found ?? null;
}

/** Collect narrowly scoped, live database and loaded-registry signals. */
export async function collectPlatformHealthOverview(
  dependencies: PlatformHealthDependencies,
): Promise<PlatformHealthResult> {
  const [databaseResult, skillsResult] = await Promise.allSettled([
    dependencies.checkDatabase(),
    dependencies.loadSkills(),
  ]);
  const skills = skillsResult.status === "fulfilled"
    ? skillsResult.value.filter((skill) => skill.status !== "deprecated")
    : null;

  const skillsByAccess = skills === null ? null : {
    ordinary: skills.filter((skill) => skill.accessLevel === "ordinary").length,
    premium: skills.filter((skill) => skill.accessLevel === "premium").length,
    enterprise_only: skills.filter((skill) => skill.accessLevel === "enterprise_only").length,
  };

  return {
    observedAt: dependencies.now().toISOString(),
    database: databaseResult.status === "fulfilled" && databaseResult.value.healthy
      ? "connected"
      : "unavailable",
    skillRegistry: skills === null
      ? "unavailable"
      : skills.length === 0
        ? "empty_or_unavailable"
        : "available",
    skillsAvailable: skills?.length ?? null,
    skillsByAccess,
    registryVersion: `SDS ${SDS_VERSION}`,
    mcpProtocolVersion: MCP_PROTOCOL_VERSION,
  };
}

/**
 * Return a short-lived cached observation to avoid adding one DB health query
 * per assistant message. The scope is deliberately not a full platform check.
 */
export async function getPlatformHealthOverview(): Promise<PlatformHealthResult> {
  const now = Date.now();
  if (platformHealthCache && now - platformHealthCache.cachedAt < PLATFORM_HEALTH_CACHE_TTL_MS) {
    return platformHealthCache.result;
  }
  if (platformHealthInFlight) return platformHealthInFlight;

  const pending = collectPlatformHealthOverview({
    checkDatabase: async () => checkDatabaseHealth(),
    loadSkills: getAllSkills,
    now: () => new Date(),
  });
  platformHealthInFlight = pending;

  try {
    const result = await pending;
    platformHealthCache = { cachedAt: Date.now(), result };
    return result;
  } finally {
    if (platformHealthInFlight === pending) platformHealthInFlight = null;
  }
}

/** Format only observed signals; do not imply overall uptime or end-to-end readiness. */
export function formatPlatformHealthObservation(health: PlatformHealthResult): string {
  const registryLabel = health.skillRegistry === "available"
    ? `${health.skillsAvailable} skills loaded`
    : health.skillRegistry === "empty_or_unavailable"
      ? "no skills returned; empty data and loader failure cannot currently be distinguished"
      : "unavailable";
  const accessCounts = health.skillsByAccess
    ? `ordinary=${health.skillsByAccess.ordinary}, premium=${health.skillsByAccess.premium}, enterprise_only=${health.skillsByAccess.enterprise_only}`
    : "unavailable";

  return [
    "<observed_platform_signals>",
    `Observed at: ${health.observedAt}`,
    `Database connectivity: ${health.database}`,
    `Skill registry: ${registryLabel}`,
    `Loaded skill access categories: ${accessCounts} (these categories do not define subscription plan names)`,
    `SDS version: ${health.registryVersion}`,
    `MCP protocol version advertised by route configuration: ${health.mcpProtocolVersion} (not a live client handshake)`,
    "Scope: database connectivity and locally loaded skill registry only; this does not verify authenticated MCP execution, workflows, billing providers, Redis/CAS health, or production deployment.",
    "</observed_platform_signals>",
  ].join("\n");
}

/** Search official help topics */
export function searchHelpTopics(query: string): HelpTopicResult[] {
  const q = query.toLowerCase().trim();
  return OFFICIAL_HELP_TOPICS.filter((topic) => {
    return (
      topic.title.toLowerCase().includes(q) ||
      topic.summary.toLowerCase().includes(q)
    );
  });
}

/** Get active support channels */
export function getActiveSupportChannels(): SupportChannel[] {
  return getSupportChannels().filter((c) => c.isAvailable);
}

import { getAllSkills, type SkillMeta } from "./skill-reader";
import { getSupportChannels, type SupportChannel } from "./support-channels";

export interface SkillSummaryResult {
  skillName: string;
  displayName: string;
  tier: number;
  domain: string;
  description: string;
  url: string;
}

export interface PlatformHealthResult {
  status: "healthy" | "degraded";
  skillsAvailable: number;
  registryVersion: string;
  mcpProtocolVersion: string;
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
      "Restart your IDE to register all 45+ deterministic tools",
    ],
  },
  {
    title: "Skill Definition Standard (SDS 1.0)",
    summary: "The model-agnostic standard requiring 13 components (identity, boundaries, failure modes, quality gates).",
    url: "/docs",
    steps: [
      "Browse the 54 canonical skills in /skills",
      "Inspect the 13 required SDS components",
      "Author or submit custom skills via /contribute",
    ],
  },
];

/** Safe read-only skill lookup across 54 canonical skills */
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

/** Check platform health safely */
export async function getPlatformHealthOverview(): Promise<PlatformHealthResult> {
  const skills = await getAllSkills();
  return {
    status: "healthy",
    skillsAvailable: skills.filter((s) => s.status !== "deprecated").length,
    registryVersion: "SDS 1.0",
    mcpProtocolVersion: "2024-11-05",
  };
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

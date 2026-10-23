import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { getMarketplaceUpdateHref, type MarketplaceUpdateSource } from "@/lib/marketplace-update-links";
import { getAllSkills, type SkillMeta } from "@/lib/skill-reader";

const MARKETPLACE_UPDATE_EVENT_SECTIONS = ["marketplace", "skills", "connectors", "workflows"] as const;

export interface SectionUpdate {
  id: string;
  itemType?: string | null;
  title: string;
  description: string;
  createdAt: Date;
  link?: string;
  readAt?: Date | null;
  itemRef?: string | null;
}

export interface MarketplaceUpdateSnapshot {
  count: number;
  counts: { skills: number; connectors: number; workflows: number };
  entries: SectionUpdate[];
}

export interface MarketplaceUpdateRow extends Omit<SectionUpdate, "link"> {
  source: MarketplaceUpdateSource;
  routeRef: string;
  totalCount: number;
  skillCount: number;
  connectorCount: number;
  workflowCount: number;
}

export interface MarketplaceSkillUpdateCandidate {
  id: string;
  skillName: string;
  displayName: string;
  domain: string;
  createdAt: Date;
}

/**
 * Skill routes accept underscore and hyphen aliases. Use the same stable key
 * while matching a database announcement to the executable public catalog.
 */
export function normalizeMarketplaceSkillIdentifier(value: string): string {
  return value.trim().toLowerCase().replace(/[-_]/g, "_");
}

/**
 * Drops database records that are not present in the catalog returned by the
 * public skill reader. This prevents an unreviewed DB-only record from being
 * announced before its canonical artifact is available at its detail route.
 */
export function selectPublicMarketplaceSkillUpdates(
  candidates: readonly MarketplaceSkillUpdateCandidate[],
  publicCatalog: readonly Pick<SkillMeta, "skillName" | "slug" | "displayName" | "domain" | "status">[],
): MarketplaceSkillUpdateCandidate[] {
  const catalogByIdentifier = new Map<string, Pick<SkillMeta, "skillName" | "slug" | "displayName" | "domain" | "status">>();

  for (const skill of publicCatalog) {
    if (skill.status === "deprecated") continue;
    for (const identifier of [skill.skillName, skill.slug]) {
      catalogByIdentifier.set(normalizeMarketplaceSkillIdentifier(identifier), skill);
    }
  }

  return candidates.flatMap((candidate) => {
    const publicSkill = catalogByIdentifier.get(normalizeMarketplaceSkillIdentifier(candidate.skillName));
    if (!publicSkill) return [];

    return [{
      ...candidate,
      skillName: publicSkill.skillName,
      displayName: publicSkill.displayName,
      domain: publicSkill.domain,
    }];
  });
}

/**
 * Lists only database records that resolve through the public, executable
 * catalog. The catalog lookup is cached by the reader, while the database
 * query remains scoped to the catalog's known aliases and the caller's window.
 */
export async function listPublicMarketplaceSkillUpdates(
  createdAfter?: Date | null,
): Promise<MarketplaceSkillUpdateCandidate[]> {
  const publicCatalog = (await getAllSkills()).filter((skill) => skill.status !== "deprecated");
  const catalogIdentifiers = [...new Set(publicCatalog.flatMap((skill) => [
    skill.skillName,
    skill.slug,
    skill.skillName.replace(/_/g, "-"),
    skill.skillName.replace(/-/g, "_"),
  ]))];

  if (catalogIdentifiers.length === 0) return [];

  const candidates = await prisma.skill.findMany({
    where: {
      featureFlag: true,
      status: { not: "deprecated" },
      skillName: { in: catalogIdentifiers },
      ...(createdAfter ? { createdAt: { gt: createdAfter } } : {}),
    },
    select: {
      id: true,
      skillName: true,
      displayName: true,
      domain: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return selectPublicMarketplaceSkillUpdates(candidates, publicCatalog);
}

/** Counts one active announcement once even when it was published to several sections. */
export async function countMarketplaceUpdateEvents(
  at: Date,
  unreadForUserId?: string,
): Promise<number> {
  const unreadFilter = unreadForUserId
    ? Prisma.sql`AND NOT EXISTS (
        SELECT 1
        FROM user_update_states AS state
        WHERE state."eventId" = event.id
          AND state."userId" = ${unreadForUserId}
          AND state."readAt" IS NOT NULL
      )`
    : Prisma.empty;

  const rows = await prisma.$queryRaw<{ count: number }[]>(Prisma.sql`
    SELECT COUNT(DISTINCT COALESCE(event."itemType", '') || ':' || COALESCE(event."itemRef", event.id))::int AS count
    FROM update_events AS event
    WHERE event."audience" = 'USER'::"UpdateAudience"
      AND event.section IN (${Prisma.join(MARKETPLACE_UPDATE_EVENT_SECTIONS)})
      AND event."publishedAt" IS NOT NULL
      AND event."publishedAt" <= ${at}
      AND (event."expiresAt" IS NULL OR event."expiresAt" > ${at})
      ${unreadFilter}
  `);

  return rows[0]?.count ?? 0;
}

export function toMarketplaceUpdateSnapshot(rows: MarketplaceUpdateRow[]): MarketplaceUpdateSnapshot {
  const first = rows[0];
  return {
    count: first?.totalCount ?? 0,
    counts: {
      skills: first?.skillCount ?? 0,
      connectors: first?.connectorCount ?? 0,
      workflows: first?.workflowCount ?? 0,
    },
    entries: rows.map(({ source, routeRef, totalCount: _total, skillCount: _skills, connectorCount: _connectors, workflowCount: _workflows, ...entry }) => ({
      ...entry,
      link: getMarketplaceUpdateHref(source, routeRef),
    })),
  };
}

/**
 * Loads the marketplace badge count and modal feed from the same item set.
 * Each subsection uses its own read timestamp, falling back to the aggregate
 * marketplace timestamp for users with legacy view records.
 */
export async function getMarketplaceUpdateSnapshot(
  userId: string,
  limit: number,
): Promise<MarketplaceUpdateSnapshot> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
    throw new RangeError("Marketplace update limit must be an integer from 1 to 10.");
  }

  const sectionViews = await prisma.userSectionView.findMany({
    where: { userId, section: { in: [...MARKETPLACE_UPDATE_EVENT_SECTIONS] } },
    select: { section: true, lastViewedAt: true },
  });
  const viewsBySection = new Map(sectionViews.map((view) => [view.section, view.lastViewedAt]));
  const legacyMarketplaceView = viewsBySection.get("marketplace") ?? new Date(0);
  const skillsLastViewedAt = viewsBySection.get("skills") ?? legacyMarketplaceView;
  const connectorsLastViewedAt = viewsBySection.get("connectors") ?? legacyMarketplaceView;
  const workflowsLastViewedAt = viewsBySection.get("workflows") ?? legacyMarketplaceView;

  const [skills, connectors, workflows] = await Promise.all([
    listPublicMarketplaceSkillUpdates(skillsLastViewedAt),
    prisma.connector.findMany({
      where: { status: "active", createdAt: { gt: connectorsLastViewedAt } },
      select: { id: true, name: true, description: true, slug: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.workflowTemplate.findMany({
      where: { archived: false, createdAt: { gt: workflowsLastViewedAt } },
      select: { id: true, name: true, description: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const counts = {
    skills: skills.length,
    connectors: connectors.length,
    workflows: workflows.length,
  };
  const totalCount = counts.skills + counts.connectors + counts.workflows;
  const rows: MarketplaceUpdateRow[] = [
    ...skills.map((skill) => ({
      id: `skill:${skill.id}`,
      title: `New Skill: ${skill.displayName}`,
      description: `A new ${skill.domain} skill has been added to the marketplace.`,
      createdAt: skill.createdAt,
      routeRef: skill.skillName,
      source: "skill" as const,
      totalCount,
      skillCount: counts.skills,
      connectorCount: counts.connectors,
      workflowCount: counts.workflows,
    })),
    ...connectors.map((connector) => ({
      id: `connector:${connector.id}`,
      title: `New Connector: ${connector.name}`,
      description: connector.description || "A new connector has been added to the marketplace.",
      createdAt: connector.createdAt,
      routeRef: connector.slug,
      source: "connector" as const,
      totalCount,
      skillCount: counts.skills,
      connectorCount: counts.connectors,
      workflowCount: counts.workflows,
    })),
    ...workflows.map((workflow) => ({
      id: `workflow:${workflow.id}`,
      title: `New Workflow: ${workflow.name}`,
      description: workflow.description || "A new workflow template has been added.",
      createdAt: workflow.createdAt,
      routeRef: workflow.id,
      source: "workflow" as const,
      totalCount,
      skillCount: counts.skills,
      connectorCount: counts.connectors,
      workflowCount: counts.workflows,
    })),
  ]
    .sort((first, second) => second.createdAt.getTime() - first.createdAt.getTime())
    .slice(0, limit);

  return toMarketplaceUpdateSnapshot(rows);
}

/** Combines marketplace update sources into one newest-first bounded feed. */
export function mergeMarketplaceUpdates(
  sources: readonly (readonly SectionUpdate[])[],
  limit: number,
): SectionUpdate[] {
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
    throw new RangeError("Marketplace update limit must be an integer from 1 to 10.");
  }

  return sources.flat().sort((first, second) =>
    second.createdAt.getTime() - first.createdAt.getTime()
  ).slice(0, limit);
}

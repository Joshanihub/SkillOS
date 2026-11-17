import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { getMarketplaceUpdateHref, type MarketplaceUpdateSource } from "@/lib/marketplace-update-links";
import { getAllSkills, type SkillMeta } from "@/lib/skill-reader";
import { isUpdatesV2Enabled } from "@/lib/updates-v2";
import { CATALOG_NEW_WINDOW_MS } from "@/lib/new-badge-pure";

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

interface PublicMarketplaceSkill {
  skillName: string;
  slug: string;
  displayName: string;
  domain: string;
  status: SkillMeta["status"];
}

interface PublicMarketplaceSkillDirectory {
  byIdentifier: Map<string, PublicMarketplaceSkill | null>;
  databaseNames: string[];
}

export interface PublicMarketplaceSkillUpdateFeed {
  count: number;
  entries: MarketplaceSkillUpdateCandidate[];
}

const MAX_MARKETPLACE_UPDATES_PER_REQUEST = 10;
const SKILL_UPDATE_DATABASE_SELECTION = {
  id: true,
  skillName: true,
  displayName: true,
  domain: true,
  createdAt: true,
} as const;

/**
 * Skill routes accept underscore and hyphen aliases. Use the same stable key
 * while matching a database announcement to the executable public catalog.
 */
export function normalizeMarketplaceSkillIdentifier(value: string): string {
  return value.trim().toLowerCase().replace(/[-_]/g, "_");
}

function marketplaceSkillAliases(skill: PublicMarketplaceSkill): string[] {
  return [...new Set([
    skill.skillName,
    skill.slug,
    skill.skillName.replace(/_/g, "-"),
    skill.skillName.replace(/-/g, "_"),
  ])];
}

function createPublicMarketplaceSkillDirectory(
  publicCatalog: readonly PublicMarketplaceSkill[],
): PublicMarketplaceSkillDirectory {
  const byIdentifier = new Map<string, PublicMarketplaceSkill | null>();

  for (const skill of publicCatalog) {
    if (skill.status === "deprecated") continue;
    const aliases = marketplaceSkillAliases(skill);
    for (const alias of aliases) {
      const identifier = normalizeMarketplaceSkillIdentifier(alias);
      const current = byIdentifier.get(identifier);
      if (current && current.skillName !== skill.skillName) {
        byIdentifier.set(identifier, null);
      } else if (!byIdentifier.has(identifier)) {
        byIdentifier.set(identifier, skill);
      }
    }
  }

  // Query canonical stored names only. Public routes accept aliases, but
  // counting those aliases could count duplicate DB rows as separate skills.
  const databaseNames = [...new Set([...byIdentifier.values()]
    .flatMap((skill) => skill ? [skill.skillName] : []))];

  return { byIdentifier, databaseNames: [...new Set(databaseNames)] };
}

/**
 * Drops database records that are not present in the catalog returned by the
 * public skill reader. This prevents an unreviewed DB-only record from being
 * announced before its canonical artifact is available at its detail route.
 */
export function selectPublicMarketplaceSkillUpdates(
  candidates: readonly MarketplaceSkillUpdateCandidate[],
  publicCatalog: readonly PublicMarketplaceSkill[],
): MarketplaceSkillUpdateCandidate[] {
  const { byIdentifier } = createPublicMarketplaceSkillDirectory(publicCatalog);

  return candidates.flatMap((candidate) => {
    const publicSkill = byIdentifier.get(normalizeMarketplaceSkillIdentifier(candidate.skillName));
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
 * Loads a bounded feed only for database records that resolve through the
 * public catalog, while returning an exact count from the same filtered set.
 */
export async function getPublicMarketplaceSkillUpdateFeed(
  createdAfter?: Date | null,
  limit = MAX_MARKETPLACE_UPDATES_PER_REQUEST,
): Promise<PublicMarketplaceSkillUpdateFeed> {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_MARKETPLACE_UPDATES_PER_REQUEST) {
    throw new RangeError(`Marketplace skill update limit must be an integer from 1 to ${MAX_MARKETPLACE_UPDATES_PER_REQUEST}.`);
  }

  const publicCatalog = (await getAllSkills()).filter((skill) => skill.status !== "deprecated") as PublicMarketplaceSkill[];
  const { databaseNames } = createPublicMarketplaceSkillDirectory(publicCatalog);

  if (databaseNames.length === 0) return { count: 0, entries: [] };

  const dateFilter = isUpdatesV2Enabled()
    ? (createdAfter ? { firstPublishedAt: { gt: createdAfter } } : {})
    : (createdAfter ? { createdAt: { gt: createdAfter } } : {});

  const where = {
    featureFlag: true,
    status: { not: "deprecated" },
    skillName: { in: databaseNames },
    ...dateFilter,
  };
  const [candidateRows, count] = await Promise.all([
    prisma.skill.findMany({
      where,
      select: SKILL_UPDATE_DATABASE_SELECTION,
      orderBy: isUpdatesV2Enabled() ? { firstPublishedAt: "desc" } : { createdAt: "desc" },
      take: limit,
    }),
    prisma.skill.count({ where }),
  ]);

  return {
    count,
    entries: selectPublicMarketplaceSkillUpdates(candidateRows, publicCatalog),
  };
}

export async function listPublicMarketplaceSkillUpdates(
  createdAfter?: Date | null,
  limit = MAX_MARKETPLACE_UPDATES_PER_REQUEST,
): Promise<MarketplaceSkillUpdateCandidate[]> {
  return (await getPublicMarketplaceSkillUpdateFeed(createdAfter, limit)).entries;
}

export async function countPublicMarketplaceSkillUpdates(createdAfter?: Date | null): Promise<number> {
  const publicCatalog = (await getAllSkills()).filter((skill) => skill.status !== "deprecated") as PublicMarketplaceSkill[];
  const { databaseNames } = createPublicMarketplaceSkillDirectory(publicCatalog);
  if (databaseNames.length === 0) return 0;

  const dateFilter = isUpdatesV2Enabled()
    ? (createdAfter ? { firstPublishedAt: { gt: createdAfter } } : {})
    : (createdAfter ? { createdAt: { gt: createdAfter } } : {});

  return prisma.skill.count({
    where: {
      featureFlag: true,
      status: { not: "deprecated" },
      skillName: { in: databaseNames },
      ...dateFilter,
    },
  });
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
  baselineFloor?: Date,
): Promise<MarketplaceUpdateSnapshot> {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_MARKETPLACE_UPDATES_PER_REQUEST) {
    throw new RangeError(`Marketplace update limit must be an integer from 1 to ${MAX_MARKETPLACE_UPDATES_PER_REQUEST}.`);
  }

  const sectionViews = await prisma.userSectionView.findMany({
    where: { userId, section: { in: [...MARKETPLACE_UPDATE_EVENT_SECTIONS] } },
    select: { section: true, lastViewedAt: true },
  });
  const viewsBySection = new Map(sectionViews.map((view) => [view.section, view.lastViewedAt]));

  // V1 bug: fallback was new Date(0), which counted all 20 connectors, 8 workflows, 23 skills
  // as "new" whenever a user had no recorded view (Problem 2 in Brief 8).
  // V2: default floor is max(baselineFloor, now - 14d) so catalog items older than 14d
  // or published before user's baseline are never counted as new.
  const defaultFallback = baselineFloor ?? (isUpdatesV2Enabled() ? new Date(Date.now() - CATALOG_NEW_WINDOW_MS) : new Date(0));
  const legacyMarketplaceView = viewsBySection.get("marketplace") ?? defaultFallback;
  const rawSkillsView = viewsBySection.get("skills") ?? legacyMarketplaceView;
  const rawConnectorsView = viewsBySection.get("connectors") ?? legacyMarketplaceView;
  const rawWorkflowsView = viewsBySection.get("workflows") ?? legacyMarketplaceView;

  const skillsLastViewedAt = isUpdatesV2Enabled() && rawSkillsView < defaultFallback ? defaultFallback : rawSkillsView;
  const connectorsLastViewedAt = isUpdatesV2Enabled() && rawConnectorsView < defaultFallback ? defaultFallback : rawConnectorsView;
  const workflowsLastViewedAt = isUpdatesV2Enabled() && rawWorkflowsView < defaultFallback ? defaultFallback : rawWorkflowsView;

  const connectorWhere = { status: "active", createdAt: { gt: connectorsLastViewedAt } };
  const workflowWhere = { archived: false, createdAt: { gt: workflowsLastViewedAt } };
  const [skillFeed, connectors, connectorCount, workflows, workflowCount] = await Promise.all([
    getPublicMarketplaceSkillUpdateFeed(skillsLastViewedAt, limit),
    prisma.connector.findMany({
      where: connectorWhere,
      select: { id: true, name: true, description: true, slug: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    prisma.connector.count({ where: connectorWhere }),
    prisma.workflowTemplate.findMany({
      where: workflowWhere,
      select: { id: true, name: true, description: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    prisma.workflowTemplate.count({ where: workflowWhere }),
  ]);

  const counts = {
    skills: skillFeed.count,
    connectors: connectorCount,
    workflows: workflowCount,
  };
  const totalCount = counts.skills + counts.connectors + counts.workflows;
  const rows: MarketplaceUpdateRow[] = [
    ...skillFeed.entries.map((skill) => ({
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

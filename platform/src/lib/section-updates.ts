import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { getMarketplaceUpdateHref, type MarketplaceUpdateSource } from "@/lib/marketplace-update-links";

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

  const rows = await prisma.$queryRaw<MarketplaceUpdateRow[]>`
    WITH marketplace_updates AS (
      SELECT
        'skill:' || id::text AS id,
        'New Skill: ' || "displayName" AS title,
        'A new ' || "domain" || ' skill has been added to the marketplace.' AS description,
        "createdAt" AS "createdAt",
        "skillName" AS "routeRef",
        'skill'::text AS source
      FROM "Skill"
      WHERE "featureFlag" = true AND "createdAt" > ${skillsLastViewedAt}

      UNION ALL

      SELECT
        'connector:' || id::text AS id,
        'New Connector: ' || name AS title,
        COALESCE(description, 'A new connector has been added to the marketplace.') AS description,
        "createdAt" AS "createdAt",
        slug AS "routeRef",
        'connector'::text AS source
      FROM "Connector"
      WHERE status = 'active' AND "createdAt" > ${connectorsLastViewedAt}

      UNION ALL

      SELECT
        'workflow:' || id::text AS id,
        'New Workflow: ' || name AS title,
        COALESCE(description, 'A new workflow template has been added.') AS description,
        "createdAt" AS "createdAt",
        id::text AS "routeRef",
        'workflow'::text AS source
      FROM "WorkflowTemplate"
      WHERE archived = false AND "createdAt" > ${workflowsLastViewedAt}
    ), counted_updates AS (
      SELECT
        *,
        COUNT(*) OVER ()::int AS "totalCount",
        COUNT(*) FILTER (WHERE source = 'skill') OVER ()::int AS "skillCount",
        COUNT(*) FILTER (WHERE source = 'connector') OVER ()::int AS "connectorCount",
        COUNT(*) FILTER (WHERE source = 'workflow') OVER ()::int AS "workflowCount"
      FROM marketplace_updates
    )
    SELECT id, title, description, "createdAt", "routeRef", source,
      "totalCount", "skillCount", "connectorCount", "workflowCount"
    FROM counted_updates
    ORDER BY "createdAt" DESC
    LIMIT ${limit}
  `;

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

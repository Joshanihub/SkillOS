import { prisma } from "@/lib/prisma";

export interface SectionUpdate {
  id: string;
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

export interface MarketplaceUpdateRow extends SectionUpdate {
  source: "skill" | "connector" | "workflow";
  totalCount: number;
  skillCount: number;
  connectorCount: number;
  workflowCount: number;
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
    entries: rows.map(({ source: _source, totalCount: _total, skillCount: _skills, connectorCount: _connectors, workflowCount: _workflows, ...entry }) => entry),
  };
}

/**
 * Loads the marketplace badge count and modal feed from the same item set and
 * the same `marketplace` read timestamp. The single SQL statement keeps those
 * two surfaces consistent without fetching every matching record.
 */
export async function getMarketplaceUpdateSnapshot(
  userId: string,
  limit: number,
): Promise<MarketplaceUpdateSnapshot> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
    throw new RangeError("Marketplace update limit must be an integer from 1 to 10.");
  }

  const sectionView = await prisma.userSectionView.findUnique({
    where: { userId_section: { userId, section: "marketplace" } },
    select: { lastViewedAt: true },
  });
  const lastViewedAt = sectionView?.lastViewedAt ?? new Date(0);

  const rows = await prisma.$queryRaw<MarketplaceUpdateRow[]>`
    WITH marketplace_updates AS (
      SELECT
        'skill:' || id::text AS id,
        'New Skill: ' || "displayName" AS title,
        'A new ' || "domain" || ' skill has been added to the marketplace.' AS description,
        "createdAt" AS "createdAt",
        '/marketplace/skills/' || id::text AS link,
        'skill'::text AS source
      FROM "Skill"
      WHERE "featureFlag" = true AND "createdAt" > ${lastViewedAt}

      UNION ALL

      SELECT
        'connector:' || id::text AS id,
        'New Connector: ' || name AS title,
        COALESCE(description, 'A new connector has been added to the marketplace.') AS description,
        "createdAt" AS "createdAt",
        '/marketplace/connectors/' || id::text AS link,
        'connector'::text AS source
      FROM "Connector"
      WHERE status = 'active' AND "createdAt" > ${lastViewedAt}

      UNION ALL

      SELECT
        'workflow:' || id::text AS id,
        'New Workflow: ' || name AS title,
        COALESCE(description, 'A new workflow template has been added.') AS description,
        "createdAt" AS "createdAt",
        '/marketplace/workflows/' || id::text AS link,
        'workflow'::text AS source
      FROM "WorkflowTemplate"
      WHERE archived = false AND "createdAt" > ${lastViewedAt}
    ), counted_updates AS (
      SELECT
        *,
        COUNT(*) OVER ()::int AS "totalCount",
        COUNT(*) FILTER (WHERE source = 'skill') OVER ()::int AS "skillCount",
        COUNT(*) FILTER (WHERE source = 'connector') OVER ()::int AS "connectorCount",
        COUNT(*) FILTER (WHERE source = 'workflow') OVER ()::int AS "workflowCount"
      FROM marketplace_updates
    )
    SELECT id, title, description, "createdAt", link, source,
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

import type { Prisma } from "@prisma/client";
import { getChangelogEntryHref } from "@/lib/changelog-links";

type PublicChangelogEntry = {
  id: string;
  version: string;
  type: string;
  title: string;
  description: string;
  affectedSections: string[];
  visibility: "PUBLIC" | "INTERNAL";
};

type UpdateEventCreateManyClient = Pick<Prisma.TransactionClient, "updateEvent">;

const UPDATE_KIND_BY_CHANGE_TYPE: Record<string, "NEW" | "IMPROVED" | "FIXED" | "NOTICE"> = {
  FEATURE: "NEW",
  FIX: "FIXED",
  IMPROVEMENT: "IMPROVED",
  DOCS: "IMPROVED",
  SECURITY: "NOTICE",
  BREAKING: "NOTICE",
  GOVERNANCE: "NOTICE",
};

const MAX_UPDATE_TITLE_LENGTH = 120;
const MAX_UPDATE_SUMMARY_LENGTH = 500;

/**
 * Builds idempotent user-facing events for a public changelog entry.
 * Internal entries intentionally produce no events.
 */
export function buildChangelogUpdateEvents(
  entry: PublicChangelogEntry,
  source: "MANUAL" | "AUTO_SYNC",
  createdById?: string,
) {
  if (entry.visibility !== "PUBLIC") return [];

  const sections = [...new Set([
    "changelog",
    ...entry.affectedSections.map((section) => section.trim()).filter(Boolean),
  ])];
  const publishedAt = new Date();

  return sections.map((section) => ({
    audience: "USER" as const,
    section,
    kind: UPDATE_KIND_BY_CHANGE_TYPE[entry.type] ?? "NOTICE",
    title: entry.title.slice(0, MAX_UPDATE_TITLE_LENGTH),
    summary: entry.description.slice(0, MAX_UPDATE_SUMMARY_LENGTH),
    itemType: "changelog",
    itemRef: entry.id,
    href: getChangelogEntryHref(entry.id),
    sourceType: source === "MANUAL" ? "MANUAL" as const : "CHANGELOG_SYNC" as const,
    sourceId: entry.id,
    releaseId: entry.version,
    publishedAt,
    ...(createdById ? { createdById } : {}),
  }));
}

/**
 * Persists events with duplicate protection from the schema's source/section key.
 * Call inside the transaction that creates the changelog entry.
 */
export async function publishChangelogUpdateEvents(
  client: UpdateEventCreateManyClient,
  entry: PublicChangelogEntry,
  source: "MANUAL" | "AUTO_SYNC",
  createdById?: string,
): Promise<number> {
  const events = buildChangelogUpdateEvents(entry, source, createdById);
  if (events.length === 0) return 0;

  const result = await client.updateEvent.createMany({ data: events, skipDuplicates: true });
  return result.count;
}

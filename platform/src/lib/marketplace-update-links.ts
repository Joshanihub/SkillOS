import { getChangelogEntryHref } from "./changelog-links";

export type MarketplaceUpdateSource = "skill" | "connector" | "workflow";

export interface UpdateEventLinkInput {
  itemType?: string | null;
  itemRef?: string | null;
  href?: string | null;
}

/** Links update cards to routes that exist in the current application router. */
export function getMarketplaceUpdateHref(
  source: MarketplaceUpdateSource,
  routeRef: string,
): string {
  const encodedRef = encodeURIComponent(routeRef);

  switch (source) {
    case "skill":
      return `/skills/${encodedRef}`;
    case "connector":
      return `/connectors#connector-${encodedRef}`;
    case "workflow":
      return `/marketplace/templates#template-${encodedRef}`;
  }
}

/** Safe collection fallback for links to marketplace records that were removed. */
export function getMarketplaceCollectionHref(source: MarketplaceUpdateSource): string {
  switch (source) {
    case "skill":
      return "/skills";
    case "connector":
      return "/connectors";
    case "workflow":
      return "/marketplace/templates";
  }
}

/**
 * Resolve persisted update events through current application routes.
 * Event references are authoritative for known item types because legacy hrefs
 * may point to routes that were renamed. Unknown event types retain their href.
 */
export function getUpdateEventHref(event: UpdateEventLinkInput): string | undefined {
  const itemType = event.itemType?.trim().toLowerCase();
  const itemRef = event.itemRef?.trim();

  if (!itemRef) return event.href ?? undefined;

  switch (itemType) {
    case "changelog":
      return getChangelogEntryHref(itemRef);
    case "skill":
    case "marketplace-skill":
      // The compatibility route resolves both historical Skill IDs and names.
      return `/marketplace/skills/${encodeURIComponent(itemRef)}`;
    case "connector":
      return getMarketplaceUpdateHref("connector", itemRef);
    case "workflow":
      return getMarketplaceUpdateHref("workflow", itemRef);
    default:
      return event.href ?? undefined;
  }
}

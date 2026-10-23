export type MarketplaceUpdateSource = "skill" | "connector" | "workflow";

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
